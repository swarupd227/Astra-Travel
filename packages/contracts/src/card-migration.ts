import { z } from 'zod';

/** Moving a card programme and its eligibility from the current system (E21-F06-S01). Design: docs/adr/0028. */

/** The story asks for at least two rehearsals before programmes move. */
export const REHEARSALS_REQUIRED = 2;
export const MAX_SAMPLE_ANSWERS = 20_000;
/** The columns of the current system's answers, one row for a cardholder on a date. */
export const SAMPLE_COLUMNS = ['account_ref', 'date', 'eligible', 'product_code'] as const;

export const DeclareMigrationSchema = z.object({
  /** The system the programme is moving from. */
  sourceSystem: z.string().trim().min(2).max(200),
  /** What moves and what does not, as discussed in discovery. */
  scope: z.string().trim().min(10).max(4000),
});

export const AgreeScopeSchema = z.object({
  /** The people who agreed the scope. */
  agreedWith: z.string().trim().min(2).max(500),
  note: z.string().trim().min(5).max(1000),
});

export const MigrationCheckRequestSchema = z.object({
  /** The rehearsal programme to compare, or the programme itself at cut-over. */
  programmeId: z.uuid(),
  fileName: z.string().trim().min(1).max(200),
  /** CSV with the header `account_ref,date,eligible,product_code`; eligible is Y or N. */
  answers: z.string().min(1).max(2_000_000),
});

export const MigrationMismatchSchema = z.object({
  line: z.number().int(),
  accountRef: z.string(),
  date: z.iso.date(),
  expected: z.object({ eligible: z.boolean(), productCode: z.string().nullable() }),
  actual: z.object({ eligible: z.boolean(), productCode: z.string().nullable() }),
});

export const MigrationCheckSchema = z.object({
  id: z.uuid(),
  number: z.number().int(),
  kind: z.enum(['rehearsal', 'cutover']),
  programmeId: z.uuid(),
  programmeCode: z.string(),
  lastAppliedSequence: z.number().int(),
  fileName: z.string(),
  sha256: z.string(),
  sampleSize: z.number().int(),
  cardholders: z.number().int(),
  matched: z.number().int(),
  mismatched: z.number().int(),
  passed: z.boolean(),
  /** The first differences found. */
  mismatches: z.array(MigrationMismatchSchema),
  runBy: z.string(),
  runAt: z.iso.datetime({ offset: true }),
});
export type MigrationCheck = z.infer<typeof MigrationCheckSchema>;

export const ProgrammeMigrationSchema = z.object({
  migration: z
    .object({
      sourceSystem: z.string(),
      scope: z.string(),
      declaredBy: z.string(),
      declaredAt: z.iso.datetime({ offset: true }),
      agreedWith: z.string().nullable(),
      agreedNote: z.string().nullable(),
      agreedBy: z.string().nullable(),
      agreedAt: z.iso.datetime({ offset: true }).nullable(),
    })
    .nullable(),
  rehearsalProgrammes: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      lastAppliedSequence: z.number().int(),
      accountsOnFile: z.number().int(),
    }),
  ),
  checks: z.array(MigrationCheckSchema),
  readiness: z.object({
    scopeAgreed: z.boolean(),
    /** Rehearsal loads whose latest comparison found no difference. */
    passedRehearsals: z.number().int(),
    rehearsalsRequired: z.number().int(),
    readyForGoLive: z.boolean(),
  }),
});
export type ProgrammeMigration = z.infer<typeof ProgrammeMigrationSchema>;
