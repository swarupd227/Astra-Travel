import {
  REHEARSALS_REQUIRED,
  type MigrationCheck,
  type ProgrammeMigration,
} from '@astra/contracts';
import type { Tx } from '@astra/platform';

/** The state of a programme's migration, as the migration screens and go-live read it (E21-F06-S01). */

export interface TargetRow {
  id: string;
  account_id: string;
  code: string;
  status: string;
  master_policy_id: string;
  rehearses_programme_id: string | null;
}

export const TARGET_SELECT = `SELECT p.id, p.account_id, p.code, p.status, p.master_policy_id, p.rehearses_programme_id FROM card.programmes p`;

interface CheckRow {
  id: string;
  number: string;
  kind: MigrationCheck['kind'];
  programme_id: string;
  programme_code: string;
  last_applied_sequence: number;
  file_name: string;
  sha256: string;
  sample_size: number;
  cardholders: number;
  matched: number;
  mismatched: number;
  mismatches: MigrationCheck['mismatches'];
  run_by: string;
  run_at: Date;
}

const toCheck = (r: CheckRow): MigrationCheck => ({
  id: r.id,
  number: Number(r.number),
  kind: r.kind,
  programmeId: r.programme_id,
  programmeCode: r.programme_code,
  lastAppliedSequence: r.last_applied_sequence,
  fileName: r.file_name,
  sha256: r.sha256,
  sampleSize: r.sample_size,
  cardholders: r.cardholders,
  matched: r.matched,
  mismatched: r.mismatched,
  passed: r.mismatched === 0,
  mismatches: r.mismatches,
  runBy: r.run_by,
  runAt: r.run_at.toISOString(),
});

/**
 * Whether a programme being moved may go live: its scope agreed, and at least the required number of rehearsal loads
 * whose latest comparison found no difference. `checks` are oldest first.
 */
export function readiness(
  scopeAgreed: boolean,
  checks: Pick<MigrationCheck, 'kind' | 'programmeId' | 'passed'>[],
): ProgrammeMigration['readiness'] {
  const latest = new Map<string, boolean>();
  for (const c of checks) if (c.kind === 'rehearsal') latest.set(c.programmeId, c.passed);
  const passedRehearsals = [...latest.values()].filter(Boolean).length;
  return {
    scopeAgreed,
    passedRehearsals,
    rehearsalsRequired: REHEARSALS_REQUIRED,
    readyForGoLive: scopeAgreed && passedRehearsals >= REHEARSALS_REQUIRED,
  };
}

export async function migrationOf(tx: Tx, programmeId: string): Promise<ProgrammeMigration> {
  const m = (
    await tx.query<{
      id: string;
      source_system: string;
      scope: string;
      declared_by: string;
      declared_at: Date;
      agreed_with: string | null;
      agreed_note: string | null;
      agreed_by: string | null;
      agreed_at: Date | null;
    }>(`SELECT * FROM card.migrations WHERE programme_id = $1`, [programmeId])
  ).rows[0];
  const rehearsals = (
    await tx.query<{
      id: string;
      code: string;
      last_applied_sequence: number;
      accounts_on_file: number;
    }>(
      `SELECT id, code, last_applied_sequence, accounts_on_file FROM card.programmes WHERE rehearses_programme_id = $1 ORDER BY created_at, code`,
      [programmeId],
    )
  ).rows;
  const checks = m
    ? (
        await tx.query<CheckRow>(
          `SELECT * FROM card.migration_checks WHERE migration_id = $1 ORDER BY number`,
          [m.id],
        )
      ).rows.map(toCheck)
    : [];
  return {
    migration: m
      ? {
          sourceSystem: m.source_system,
          scope: m.scope,
          declaredBy: m.declared_by,
          declaredAt: m.declared_at.toISOString(),
          agreedWith: m.agreed_with,
          agreedNote: m.agreed_note,
          agreedBy: m.agreed_by,
          agreedAt: m.agreed_at ? m.agreed_at.toISOString() : null,
        }
      : null,
    rehearsalProgrammes: rehearsals.map((r) => ({
      id: r.id,
      code: r.code,
      lastAppliedSequence: r.last_applied_sequence,
      accountsOnFile: r.accounts_on_file,
    })),
    checks,
    readiness: readiness(Boolean(m?.agreed_at), checks),
  };
}
