import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  AgreeScopeSchema,
  CardProgrammeRegistered,
  DeclareMigrationSchema,
  MigrationCheckRequestSchema,
  MigrationCheckSchema,
  ProgrammeMigrationSchema,
  type MigrationCheck,
} from '@astra/contracts';
import { eligibilityOn, loadProgrammeById } from '@astra/card';
import {
  AppError,
  conflict,
  notFound,
  preconditionFailed,
  publishEvent,
  withTx,
  writeAudit,
  type Tx,
} from '@astra/platform';
import type { AppDeps } from '../app';
import { migrationOf, TARGET_SELECT, type TargetRow } from '../card/migration';
import { parseAnswers } from '../card/migration-answers';
import { commonErrors } from './shared';

/**
 * Moving a card programme from the current system (E21-F06-S01): the scope and who agreed it, rehearsal loads in the
 * issuer's sandbox, and comparisons of the ledger with the current system's answers. Design: docs/adr/0028.
 */

const params = z.object({ programmeId: z.uuid() });
const MISMATCHES_KEPT = 100;

export const cardMigrationRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  /** The programme being moved, locked for the length of the change. */
  async function target(tx: Tx, id: string, lock = false): Promise<TargetRow> {
    const p = (
      await tx.query<TargetRow>(
        `${TARGET_SELECT} WHERE p.id = $1${lock ? ' FOR UPDATE OF p' : ''}`,
        [id],
      )
    ).rows[0];
    if (!p) throw notFound('The card programme');
    if (p.rehearses_programme_id)
      throw conflict('This is a rehearsal programme: open the programme it rehearses.');
    return p;
  }

  app.get(
    '/v1/card-programmes/:programmeId/migration',
    {
      config: { tenancy: 'account', permission: 'card:read' },
      schema: {
        tags: ['Card-linked cover'],
        summary:
          'A programme’s migration: scope, rehearsals, comparisons and readiness (E21-F06-S01)',
        params,
        response: { 200: ProgrammeMigrationSchema, ...commonErrors },
      },
    },
    async (request) =>
      withTx(deps.pool, request.ctx, async (tx) => {
        await target(tx, request.params.programmeId);
        return migrationOf(tx, request.params.programmeId);
      }),
  );

  app.put(
    '/v1/card-programmes/:programmeId/migration',
    {
      config: { tenancy: 'platform', permission: 'card:manage' },
      schema: {
        tags: ['Card-linked cover'],
        summary: 'Declare, or restate, what moves from the current system',
        description:
          'Only before the programme goes live. A changed scope must be agreed again. A programme with a migration goes live only after its scope is agreed and two rehearsals have matched.',
        params,
        body: DeclareMigrationSchema,
        response: { 200: ProgrammeMigrationSchema, ...commonErrors },
      },
    },
    async (request) =>
      withTx(deps.pool, request.ctx, async (tx) => {
        const p = await target(tx, request.params.programmeId, true);
        if (p.status !== 'draft')
          throw conflict('A migration is declared before the programme goes live.');
        const b = request.body;
        await tx.query(
          `INSERT INTO card.migrations AS m (programme_id, account_id, source_system, scope, declared_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (programme_id) DO UPDATE SET source_system = $3, scope = $4, declared_by = $5, declared_at = now(),
             agreed_with = CASE WHEN m.scope = $4 AND m.source_system = $3 THEN m.agreed_with END,
             agreed_note = CASE WHEN m.scope = $4 AND m.source_system = $3 THEN m.agreed_note END,
             agreed_by = CASE WHEN m.scope = $4 AND m.source_system = $3 THEN m.agreed_by END,
             agreed_at = CASE WHEN m.scope = $4 AND m.source_system = $3 THEN m.agreed_at END`,
          [p.id, p.account_id, b.sourceSystem, b.scope, request.ctx.principal.subject],
        );
        await writeAudit(tx, request.ctx, {
          action: 'card_migration.declared',
          resourceType: 'card_programme',
          resourceId: p.id,
          accountId: p.account_id,
          data: { sourceSystem: b.sourceSystem, scope: b.scope },
        });
        return migrationOf(tx, p.id);
      }),
  );

  app.post(
    '/v1/card-programmes/:programmeId/migration/agreement',
    {
      config: { tenancy: 'platform', permission: 'card:manage' },
      schema: {
        tags: ['Card-linked cover'],
        summary: 'Record who agreed the migration scope',
        params,
        body: AgreeScopeSchema,
        response: { 200: ProgrammeMigrationSchema, ...commonErrors, 412: z.any() },
      },
    },
    async (request) =>
      withTx(deps.pool, request.ctx, async (tx) => {
        const p = await target(tx, request.params.programmeId, true);
        if (request.ctx.principal.kind !== 'user')
          throw new AppError('forbidden', 'A person records who agreed the scope.');
        const done = await tx.query(
          `UPDATE card.migrations SET agreed_with = $2, agreed_note = $3, agreed_by = $4, agreed_at = now() WHERE programme_id = $1`,
          [p.id, request.body.agreedWith, request.body.note, request.ctx.principal.subject],
        );
        if (!done.rowCount) throw preconditionFailed('Declare the migration and its scope first.');
        await writeAudit(tx, request.ctx, {
          action: 'card_migration.scope_agreed',
          resourceType: 'card_programme',
          resourceId: p.id,
          accountId: p.account_id,
          reason: request.body.note,
          data: { agreedWith: request.body.agreedWith },
        });
        return migrationOf(tx, p.id);
      }),
  );

  app.post(
    '/v1/card-programmes/:programmeId/migration/rehearsal-programmes',
    {
      config: { tenancy: 'platform', permission: 'card:manage' },
      schema: {
        tags: ['Card-linked cover'],
        summary:
          'Open an empty rehearsal programme in the issuer’s sandbox to load the history into',
        description:
          'Creates a programme with the same terms under the issuer’s sandbox account. Send it the history as live feeds headed with the real programme’s code; sandbox data reaches no claims feed, bill or data load.',
        params,
        response: {
          201: z.object({ id: z.uuid(), code: z.string() }),
          ...commonErrors,
          412: z.any(),
        },
      },
    },
    async (request, reply) => {
      const out = await withTx(deps.pool, request.ctx, async (tx) => {
        const p = await target(tx, request.params.programmeId, true);
        if (
          !(await tx.query(`SELECT 1 FROM card.migrations WHERE programme_id = $1`, [p.id]))
            .rowCount
        )
          throw preconditionFailed('Declare the migration and its scope first.');
        const twin = (
          await tx.query<{ id: string }>(`SELECT id FROM platform.accounts WHERE sandbox_of = $1`, [
            p.account_id,
          ])
        ).rows[0];
        if (!twin)
          throw preconditionFailed(
            'Create the issuer’s sandbox account first: rehearsals are loaded there.',
          );
        const n =
          Number(
            (
              await tx.query<{ n: string }>(
                `SELECT count(*) AS n FROM card.programmes WHERE rehearses_programme_id = $1`,
                [p.id],
              )
            ).rows[0]!.n,
          ) + 1;
        const code = `${p.code.slice(0, 28)}-R${n}`;
        const master = (
          await tx.query<{ id: string }>(
            `INSERT INTO card.master_policies (account_id, policy_number, underwriter, states, effective_from, effective_to, created_by)
             SELECT $2, m.policy_number || '-REH-' || $3::int || '-' || left($4, 8), m.underwriter, m.states, m.effective_from, m.effective_to, $5
               FROM card.master_policies m WHERE m.id = $1 RETURNING id`,
            [p.master_policy_id, twin.id, n, p.id, request.ctx.principal.subject],
          )
        ).rows[0]!;
        const made = (
          await tx.query<{ id: string }>(
            `INSERT INTO card.programmes (account_id, master_policy_id, code, name, card_product, states, effective_from, effective_to,
                                          payment_condition, eligibility_rule, max_reject_percent, status, status_reason, created_by, rehearses_programme_id)
             SELECT $2, $3, $4, left(p.name, 180) || ' (rehearsal ' || $5::int || ')', p.card_product, p.states, p.effective_from, p.effective_to,
                    p.payment_condition, p.eligibility_rule, p.max_reject_percent, 'live', 'Migration rehearsal', $6, p.id
               FROM card.programmes p WHERE p.id = $1 RETURNING id`,
            [p.id, twin.id, master.id, code, n, request.ctx.principal.subject],
          )
        ).rows[0]!;
        await publishEvent(
          tx,
          request.ctx,
          CardProgrammeRegistered,
          { programmeId: made.id, code, masterPolicyId: master.id },
          { accountId: twin.id },
        );
        await writeAudit(tx, request.ctx, {
          action: 'card_migration.rehearsal_opened',
          resourceType: 'card_programme',
          resourceId: p.id,
          accountId: p.account_id,
          data: { rehearsalProgrammeId: made.id, code },
        });
        return { id: made.id, code };
      });
      return reply.code(201).send(out);
    },
  );

  app.post(
    '/v1/card-programmes/:programmeId/migration/checks',
    {
      config: { tenancy: 'platform', permission: 'card:manage' },
      bodyLimit: 3 * 1024 * 1024,
      schema: {
        tags: ['Card-linked cover'],
        summary: 'Compare the ledger with the current system’s answers for a sample of cardholders',
        description:
          'Give a rehearsal programme (a rehearsal) or the programme itself (the check at cut-over), and the current system’s answers as CSV: account_ref,date,eligible,product_code. Every difference is counted; the result is kept and cannot be changed.',
        params,
        body: MigrationCheckRequestSchema,
        response: { 201: MigrationCheckSchema, ...commonErrors, 412: z.any() },
      },
    },
    async (request, reply) => {
      const b = request.body;
      const parsed = parseAnswers(b.answers);
      if (parsed.problems.length)
        throw new AppError(
          'validation_failed',
          'The answers cannot be read.',
          parsed.problems.map((message) => ({ field: 'answers', code: 'invalid', message })),
        );
      const out = await withTx(deps.pool, request.ctx, async (tx): Promise<MigrationCheck> => {
        const p = await target(tx, request.params.programmeId, true);
        const migration = (
          await tx.query<{ id: string }>(`SELECT id FROM card.migrations WHERE programme_id = $1`, [
            p.id,
          ])
        ).rows[0];
        if (!migration) throw preconditionFailed('Declare the migration and its scope first.');
        const compared = await loadProgrammeById(tx, b.programmeId);
        const loaded = (
          await tx.query<{ rehearses_programme_id: string | null; last_applied_sequence: number }>(
            `SELECT rehearses_programme_id, last_applied_sequence FROM card.programmes WHERE id = $1`,
            [b.programmeId],
          )
        ).rows[0]!;
        const kind = b.programmeId === p.id ? 'cutover' : 'rehearsal';
        if (kind === 'rehearsal' && loaded.rehearses_programme_id !== p.id)
          throw new AppError(
            'validation_failed',
            'That is not a rehearsal programme of this migration.',
            [{ field: 'programmeId', code: 'invalid', message: 'Choose a rehearsal programme' }],
          );
        if (loaded.last_applied_sequence < 1)
          throw preconditionFailed('No history has been applied to that programme yet.');
        const mismatches: MigrationCheck['mismatches'] = [];
        let matched = 0;
        for (const a of parsed.answers) {
          const e = await eligibilityOn(tx, compared, a.accountRef, a.date);
          const actual = { eligible: e.eligible, productCode: e.productCode };
          const same =
            actual.eligible === a.eligible &&
            (!a.eligible || a.productCode === null || a.productCode === actual.productCode);
          if (same) matched += 1;
          else if (mismatches.length < MISMATCHES_KEPT)
            mismatches.push({
              line: a.line,
              accountRef: a.accountRef,
              date: a.date,
              expected: { eligible: a.eligible, productCode: a.productCode },
              actual,
            });
        }
        const sha256 = createHash('sha256').update(b.answers).digest('hex');
        const cardholders = new Set(parsed.answers.map((a) => a.accountRef)).size;
        const row = (
          await tx.query<{ id: string; number: string; run_at: Date }>(
            `INSERT INTO card.migration_checks (migration_id, account_id, programme_id, programme_code, kind, last_applied_sequence,
                                                file_name, sha256, sample_size, cardholders, matched, mismatched, mismatches, run_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id, number, run_at`,
            [
              migration.id,
              p.account_id,
              b.programmeId,
              compared.code,
              kind,
              loaded.last_applied_sequence,
              b.fileName,
              sha256,
              parsed.answers.length,
              cardholders,
              matched,
              parsed.answers.length - matched,
              JSON.stringify(mismatches),
              request.ctx.principal.subject,
            ],
          )
        ).rows[0]!;
        await writeAudit(tx, request.ctx, {
          action: 'card_migration.checked',
          resourceType: 'card_programme',
          resourceId: p.id,
          accountId: p.account_id,
          data: {
            kind,
            programme: compared.code,
            sampleSize: parsed.answers.length,
            mismatched: parsed.answers.length - matched,
            sha256,
          },
        });
        return {
          id: row.id,
          number: Number(row.number),
          kind,
          programmeId: b.programmeId,
          programmeCode: compared.code,
          lastAppliedSequence: loaded.last_applied_sequence,
          fileName: b.fileName,
          sha256,
          sampleSize: parsed.answers.length,
          cardholders,
          matched,
          mismatched: parsed.answers.length - matched,
          passed: matched === parsed.answers.length,
          mismatches,
          runBy: request.ctx.principal.subject,
          runAt: row.run_at.toISOString(),
        };
      });
      return reply.code(201).send(out);
    },
  );
};
