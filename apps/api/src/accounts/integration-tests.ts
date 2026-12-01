import {
  INTEGRATION_TEST_STEPS,
  INTEGRATION_TESTS,
  type IntegrationTest,
  type IntegrationTestReport,
} from '@astra/contracts';
import type { Tx } from '@astra/platform';

/**
 * Integration testing in the sandbox (E14-F03-S06). A test passes only on evidence the platform recorded itself: a
 * call made with the sandbox account's own credentials (a partner principal on that account), or an event its webhook
 * endpoint accepted. Staff doing the same thing in the workbench does not count. Design: docs/adr/0027.
 */

/** The audit record each test is judged from, with the condition that makes it a pass. */
const EVIDENCE: Record<Exclude<IntegrationTest, 'webhook'>, { action: string; and?: string }> = {
  quote: { action: 'quote.created' },
  bind: { action: 'policy.bound' },
  change: { action: 'policy.changed' },
  cancel: { action: 'policy.cancelled' },
  document: { action: 'document.downloaded' },
  booking_file: { action: 'booking_file.processed', and: `(a.data->>'accepted')::int > 0` },
  eligibility_feed: { action: 'eligibility_feed.received' },
};

/** What an account must pass, from the kind of account and how it says it integrates. */
export function requiredTests(
  kind: string,
  method: IntegrationTestReport['integrationMethod'],
  hasWebhook: boolean,
): IntegrationTest[] {
  if (!method) return [];
  const base: IntegrationTest[] =
    kind === 'card_issuer' || kind === 'bank'
      ? ['eligibility_feed']
      : method === 'files'
        ? ['booking_file']
        : method === 'widget'
          ? ['quote', 'bind']
          : ['quote', 'bind', 'change', 'cancel', 'document'];
  return hasWebhook ? [...base, 'webhook'] : base;
}

/** The report for a live account, from what its sandbox twin's system has done. */
export async function integrationTests(tx: Tx, accountId: string): Promise<IntegrationTestReport> {
  const a = (
    await tx.query<{ kind: string; twin: string | null; method: string | null }>(
      `SELECT a.kind, (SELECT t.id FROM platform.accounts t WHERE t.sandbox_of = a.id) AS twin,
              (SELECT p.integration_method FROM onboarding.profiles p WHERE p.account_id = a.id) AS method
         FROM platform.accounts a WHERE a.id = $1`,
      [accountId],
    )
  ).rows[0]!;
  const method = a.method as IntegrationTestReport['integrationMethod'];
  const hasWebhook = (
    await tx.query(
      `SELECT 1 FROM integration.webhook_subscriptions WHERE account_id = ANY ($1::uuid[]) LIMIT 1`,
      [[accountId, ...(a.twin ? [a.twin] : [])]],
    )
  ).rowCount;
  const required = requiredTests(a.kind, method, Boolean(hasWebhook));
  const tests: IntegrationTestReport['tests'] = [];
  for (const test of INTEGRATION_TESTS.filter((t) => required.includes(t))) {
    let found: { at: Date; correlation_id: string | null } | undefined;
    if (a.twin && test === 'webhook')
      found = (
        await tx.query<{ at: Date; correlation_id: string | null }>(
          `SELECT d.delivered_at AS at, o.correlation_id FROM platform.event_deliveries d
             LEFT JOIN platform.outbox o ON o.id = d.event_id
            WHERE d.account_id = $1 AND d.status = 'delivered' AND d.subscriber LIKE 'webhook:%'
            ORDER BY d.delivered_at LIMIT 1`,
          [a.twin],
        )
      ).rows[0];
    else if (a.twin) {
      const e = EVIDENCE[test as keyof typeof EVIDENCE];
      found = (
        await tx.query<{ at: Date; correlation_id: string }>(
          `SELECT a.occurred_at AS at, a.correlation_id FROM audit.audit_log a
            WHERE a.account_id = $1 AND a.actor_type = 'partner' AND a.action = $2${e.and ? ` AND ${e.and}` : ''}
            ORDER BY a.seq LIMIT 1`,
          [a.twin, e.action],
        )
      ).rows[0];
    }
    tests.push({
      test,
      ...INTEGRATION_TEST_STEPS[test],
      passed: Boolean(found),
      passedAt: found ? found.at.toISOString() : null,
      correlationId: found?.correlation_id ?? null,
    });
  }
  return {
    accountId,
    sandboxAccountId: a.twin,
    integrationMethod: method,
    tests,
    passed: Boolean(a.twin) && tests.length > 0 && tests.every((t) => t.passed),
  };
}
