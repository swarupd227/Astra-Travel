import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  ExtensionRequestSchema,
  PolicyChanged,
  PolicyExtensionsSchema,
  PolicySchema,
  type PlanDocument,
  type PolicyExtensions,
} from '@astra/contracts';
import {
  availableExtensions,
  CoverageError,
  extendCover,
  extensionTerms,
  type ExtensionTerms,
} from '@astra/policies';
import {
  AppError,
  forbidden,
  notFound,
  preconditionFailed,
  publishEvent,
  withIdempotency,
  withTx,
  writeAudit,
  type Tx,
} from '@astra/platform';
import type { AppDeps } from '../app';
import { commonErrors, idempotencyHeaders, idempotencyKey } from './shared';
import { policyView } from './policies';

/** Applying the filed extensions of cover when their trigger happens (E05-F03-S02). Design: docs/adr/0030. */

const params = z.object({ policyId: z.uuid() });

/** What the plan version the policy was bought with files. */
async function termsOf(tx: Tx, policyId: string) {
  const row = (
    await tx.query<{ account_id: string; status: string; document: PlanDocument }>(
      `SELECT p.account_id, p.status, v.document FROM policies.policies p
         JOIN plans.plan_versions v ON v.id = p.plan_version_id WHERE p.id = $1`,
      [policyId],
    )
  ).rows[0];
  if (!row) throw notFound('The policy');
  return { ...row, terms: extensionTerms(row.document.settings) };
}

const limitDays = (t: ExtensionTerms, kind: PolicyExtensions['available'][number]['kind']) =>
  kind === 'early_departure'
    ? t.earlyDepartureDays
    : kind === 'late_return'
      ? t.lateReturnDays
      : kind === 'hospitalisation'
        ? t.hospitalisationDays
        : null;

export const extensionRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  app.get(
    '/v1/policies/:policyId/extensions',
    {
      config: { tenancy: 'platform', permission: 'policies:read' },
      schema: {
        tags: ['Policies'],
        summary: 'The filed extensions of cover this policy’s plan has, with their limits',
        params,
        response: { 200: PolicyExtensionsSchema, ...commonErrors },
      },
    },
    async (request) =>
      withTx(deps.pool, request.ctx, async (tx) => {
        const { terms } = await termsOf(tx, request.params.policyId);
        return {
          available: availableExtensions(terms).map((kind) => ({
            kind,
            limitDays: limitDays(terms, kind),
          })),
        };
      }),
  );

  app.post(
    '/v1/policies/:policyId/extensions',
    {
      config: { tenancy: 'platform', permission: 'servicing:execute' },
      schema: {
        tags: ['Policies'],
        summary: 'Apply a filed extension of cover because its trigger has happened (E05-F03-S02)',
        description:
          'Moves the cover dates of the benefits the extension names, within the plan’s filed limit. No premium changes. A person does this; agents may not.',
        params,
        headers: idempotencyHeaders,
        body: ExtensionRequestSchema,
        response: { 200: PolicySchema, ...commonErrors },
      },
    },
    async (request) => {
      const { principal } = request.ctx;
      if (principal.subject.startsWith('agent:'))
        throw forbidden('A person applies an extension of cover.');
      const { policyId } = request.params;
      return withTx(deps.pool, request.ctx, async (tx) => {
        const policy = await termsOf(tx, policyId);
        const done = await withIdempotency(
          tx,
          request.ctx,
          {
            key: idempotencyKey(request),
            method: 'POST',
            path: `/v1/policies/${policyId}/extensions`,
            body: request.body,
            accountId: policy.account_id,
          },
          async () => {
            // One change at a time: the dates are read and moved under the same lock.
            await tx.query(`SELECT 1 FROM policies.policies WHERE id = $1 FOR UPDATE`, [policyId]);
            if (policy.status !== 'active')
              throw preconditionFailed(`The policy is ${policy.status}; cover cannot be extended.`);
            const { record, number } = await policyView(tx, policyId);
            let changed;
            try {
              changed = extendCover(
                policy.terms,
                record.trip as { departureDate: string; returnDate: string },
                record.benefits,
                request.body.trigger,
              );
            } catch (err) {
              if (err instanceof CoverageError)
                throw new AppError('validation_failed', err.message, [
                  { code: 'extension', field: err.field ?? 'trigger', message: err.message },
                ]);
              throw err;
            }
            const term = {
              start: [record.term.start, ...changed.map((c) => c.to.start)].sort()[0]!,
              end: [record.term.end, ...changed.map((c) => c.to.end)].sort().at(-1)!,
            };
            await tx.query(
              `INSERT INTO policies.policy_events (policy_id, account_id, type, actor, actor_name, reason, data)
               VALUES ($1, $2, 'cover_extended', $3, $4, $5, $6)`,
              [
                policyId,
                policy.account_id,
                principal.subject,
                principal.name,
                request.body.reason,
                JSON.stringify({ trigger: request.body.trigger, benefits: changed, term }),
              ],
            );
            await tx.query(
              `UPDATE policies.policies SET term_start = $2, term_end = $3 WHERE id = $1`,
              [policyId, term.start, term.end],
            );
            for (const c of changed)
              await tx.query(
                `UPDATE policies.policy_benefits SET coverage_start = $3, coverage_end = $4 WHERE policy_id = $1 AND code = $2`,
                [policyId, c.code, c.to.start, c.to.end],
              );
            await publishEvent(
              tx,
              request.ctx,
              PolicyChanged,
              {
                policyId,
                number,
                transaction: 'cover_extended',
                premiumTotal: record.premium.total,
                charge: '0.00',
                refund: '0.00',
              },
              { accountId: policy.account_id },
            );
            await writeAudit(tx, request.ctx, {
              action: 'policy.cover_extended',
              resourceType: 'policy',
              resourceId: policyId,
              accountId: policy.account_id,
              data: { number, kind: request.body.trigger.kind, benefits: changed },
            });
            return { status: 200, body: await policyView(tx, policyId) };
          },
        );
        return done.body;
      });
    },
  );
};
