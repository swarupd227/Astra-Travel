/**
 * E21-F06-S01: moving a card programme and its eligibility from the current system. History is loaded through the
 * ordinary feed API into rehearsal programmes, compared with the current system's answers, and gates go-live. The
 * "current system" here is SYNTHETIC: its answers are written by hand below, not taken from the platform.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FeedProcessor } from '@astra/card';
import { createLogger } from '@astra/platform';
import {
  bearer,
  createTestApp,
  insertAccount,
  requireEnv,
  resetDatabase,
  type TestContext,
} from './helpers';

let t: TestContext;
let processor: FeedProcessor;
let manager: string;
let admin: string;
let issuer: string;
let other: string;
let target: string;
let twinToken: string;
let n = 0;

const send = (method: 'GET' | 'POST' | 'PUT', url: string, token: string, payload?: unknown) =>
  t.app.inject({
    method,
    url,
    headers: { ...bearer(token), 'idempotency-key': `mig-${Date.now()}-${n++}` },
    ...(payload === undefined ? {} : { payload: payload as object }),
  });

/** The current system's history of the programme, as two feeds: who was eligible, then one account closing. */
const history = [
  [
    'H|ASTRA-ELIG|1|SWAN-TRAVEL|1|FULL|2025-06-01',
    'D|tok_a1|PLAT|A|2025-01-01|',
    'D|tok_a2|GOLD|A|2025-02-01|',
    'T|2|2|0|0',
    '',
  ].join('\n'),
  [
    'H|ASTRA-ELIG|1|SWAN-TRAVEL|2|CHANGE|2026-01-15',
    'D|tok_a2|GOLD|D|2025-02-01|2026-01-14',
    'T|1|0|0|1',
    '',
  ].join('\n'),
];

/** The current system's own answers: tok_a2 closed after 14 January 2026; tok_zz was never a cardholder. */
const ANSWERS = [
  'account_ref,date,eligible,product_code',
  'tok_a1,2025-03-01,Y,PLAT',
  'tok_a1,2026-02-01,Y,PLAT',
  'tok_a2,2025-01-15,N,',
  'tok_a2,2026-01-14,Y,GOLD',
  'tok_a2,2026-01-15,N,',
  'tok_zz,2026-02-01,N,',
].join('\n');

async function load(programmeId: string, token: string, files = history) {
  for (const body of files) {
    const res = await t.app.inject({
      method: 'POST',
      url: `/v1/card-programmes/${programmeId}/feeds?mode=live&fileName=history.txt`,
      headers: { ...bearer(token), 'content-type': 'application/octet-stream' },
      payload: Buffer.from(body, 'utf8'),
    });
    expect(res.statusCode, res.body).toBe(202);
    for (let id = await processor.claimNext(); id; id = await processor.claimNext())
      await processor.process(id);
  }
}

const migration = async (token = manager) => {
  const res = await send('GET', `/v1/card-programmes/${target}/migration`, token);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};
const check = (programmeId: string, answers = ANSWERS) =>
  send('POST', `/v1/card-programmes/${target}/migration/checks`, manager, {
    programmeId,
    fileName: 'current-system-sample.csv',
    answers,
  });
const goLive = () =>
  send('POST', `/v1/card-programmes/${target}/go-live`, manager, {
    reason: 'Moving the programme.',
  });

beforeAll(async () => {
  t = await createTestApp();
  await resetDatabase();
  processor = new FeedProcessor(t.pool, t.files, createLogger('migration-test', 'fatal'));
  manager = await t.idp.token({ roles: ['card_programme_manager'], sub: 'cpm-1' });
  admin = await t.idp.token({ roles: ['platform_admin'], sub: 'admin-1' });
  const issuerAccount = await insertAccount(t.pool, 'SWANBANK', 'card_issuer');
  issuer = await t.idp.token({
    roles: ['partner_developer'],
    accountId: issuerAccount,
    sub: 'svc-swan',
  });
  other = await t.idp.token({
    roles: ['partner_developer'],
    accountId: await insertAccount(t.pool, 'OTHERBANK', 'card_issuer'),
    sub: 'svc-other',
  });
  const mp = await send('POST', '/v1/master-policies', manager, {
    accountId: issuerAccount,
    policyNumber: 'MP-SWAN-001',
    underwriter: 'VSC',
    states: ['NY'],
    effectiveFrom: '2025-01-01',
  });
  expect(mp.statusCode, mp.body).toBe(201);
  const made = await send('POST', '/v1/card-programmes', manager, {
    masterPolicyId: mp.json().id,
    code: 'SWAN-TRAVEL',
    name: 'Swan Bank travel cover (synthetic)',
    cardProduct: 'Platinum',
    states: ['NY'],
    effectiveFrom: '2025-01-01',
    paymentCondition: { rule: 'none' },
    eligibilityRule: 'purchase_date',
  });
  expect(made.statusCode, made.body).toBe(201);
  target = made.json().id;
  const sandbox = await send('POST', `/v1/accounts/${issuerAccount}/sandbox`, admin, {});
  expect(sandbox.statusCode, sandbox.body).toBe(201);
  twinToken = await t.idp.token({
    roles: ['partner_developer'],
    accountId: sandbox.json().accountId,
    sub: 'svc-swan-sandbox',
  });
  // The ordinary condition for go-live: a test feed from the issuer has passed.
  const test = await t.app.inject({
    method: 'POST',
    url: `/v1/card-programmes/${target}/feeds?mode=test&fileName=test.txt`,
    headers: { ...bearer(issuer), 'content-type': 'application/octet-stream' },
    payload: Buffer.from(history[0]!, 'utf8'),
  });
  expect(test.statusCode, test.body).toBe(202);
  for (let id = await processor.claimNext(); id; id = await processor.claimNext())
    await processor.process(id);
}, 300_000);
afterAll(async () => t.close());

describe('moving a card programme from the current system (E21-F06-S01)', () => {
  const rehearsals: { id: string; code: string }[] = [];

  it('holds go-live until the scope is agreed', async () => {
    const early = await send(
      'POST',
      `/v1/card-programmes/${target}/migration/rehearsal-programmes`,
      manager,
    );
    expect(early.statusCode).toBe(412);
    const declared = await send('PUT', `/v1/card-programmes/${target}/migration`, manager, {
      sourceSystem: 'Current card system (synthetic)',
      scope: 'All open accounts and their eligibility history from January 2025.',
    });
    expect(declared.statusCode, declared.body).toBe(200);
    expect(declared.json().readiness).toMatchObject({ scopeAgreed: false, readyForGoLive: false });
    const refused = await goLive();
    expect(refused.statusCode, refused.body).toBe(412);
    expect(refused.json().detail).toContain('scope is agreed (not yet)');
    const agreed = await send(
      'POST',
      `/v1/card-programmes/${target}/migration/agreement`,
      manager,
      { agreedWith: 'Synthetic issuer programme lead', note: 'Agreed in the discovery session.' },
    );
    expect(agreed.statusCode, agreed.body).toBe(200);
    expect(agreed.json().readiness.scopeAgreed).toBe(true);
    expect(
      (
        await send('POST', `/v1/card-programmes/${target}/migration/agreement`, issuer, {
          agreedWith: 'Someone',
          note: 'Not allowed.',
        })
      ).statusCode,
    ).toBe(403);
  });

  it('rehearses in the sandbox and counts every difference from the current system', async () => {
    for (let i = 0; i < 2; i++) {
      const res = await send(
        'POST',
        `/v1/card-programmes/${target}/migration/rehearsal-programmes`,
        manager,
      );
      expect(res.statusCode, res.body).toBe(201);
      rehearsals.push(res.json());
    }
    expect(rehearsals.map((r) => r.code)).toEqual(['SWAN-TRAVEL-R1', 'SWAN-TRAVEL-R2']);
    const first = rehearsals[0]!;
    const second = rehearsals[1]!;
    expect((await check(first.id)).statusCode).toBe(412);

    // The first rehearsal misses the second file: the closed account still looks eligible.
    await load(first.id, twinToken, history.slice(0, 1));
    const wrong = await check(first.id);
    expect(wrong.statusCode, wrong.body).toBe(201);
    expect(wrong.json()).toMatchObject({
      kind: 'rehearsal',
      sampleSize: 6,
      cardholders: 3,
      matched: 5,
      mismatched: 1,
      passed: false,
    });
    expect(wrong.json().mismatches).toEqual([
      {
        line: 6,
        accountRef: 'tok_a2',
        date: '2026-01-15',
        expected: { eligible: false, productCode: null },
        actual: { eligible: true, productCode: 'GOLD' },
      },
    ]);

    await load(first.id, twinToken, history.slice(1));
    expect((await check(first.id)).json()).toMatchObject({ passed: true, mismatched: 0 });
    expect((await migration()).readiness).toMatchObject({
      passedRehearsals: 1,
      readyForGoLive: false,
    });
    // The same load checked again is still one rehearsal.
    await check(first.id);
    expect((await goLive()).statusCode).toBe(412);

    await load(second.id, twinToken);
    expect((await check(second.id)).json().passed).toBe(true);
    expect((await migration()).readiness).toMatchObject({
      passedRehearsals: 2,
      readyForGoLive: true,
    });
  });

  it('goes live after two matching rehearsals, then checks the real ledger at cut-over', async () => {
    const live = await goLive();
    expect(live.statusCode, live.body).toBe(200);
    expect(live.json().status).toBe('live');
    await load(target, issuer);
    const cut = await check(target);
    expect(cut.json()).toMatchObject({
      kind: 'cutover',
      passed: true,
      programmeCode: 'SWAN-TRAVEL',
    });
    const seen = await migration(issuer);
    expect(seen.checks.map((c: { kind: string }) => c.kind)).toEqual([
      'rehearsal',
      'rehearsal',
      'rehearsal',
      'rehearsal',
      'cutover',
    ]);
    expect((await send('GET', `/v1/card-programmes/${target}/migration`, other)).statusCode).toBe(
      404,
    );
    // Rehearsal cover is sandbox data: it is not billed, and nothing of it reaches the claims application.
    const finance = await t.idp.token({ roles: ['finance_analyst'], sub: 'fin-1' });
    const billed = await send('POST', '/v1/programme-premium', finance, {
      programmeId: rehearsals[0]!.id,
      month: '2026-02',
    });
    expect(billed.statusCode, billed.body).toBe(409);
    const claims = await t.idp.token({ roles: ['cover_verifier'], sub: 'svc-claims' });
    const feed = (await send('GET', '/v1/claims-feed', claims)).json();
    expect(
      new Set(feed.certificates.map((c: { programmeCode: string }) => c.programmeCode)),
    ).toEqual(new Set(['SWAN-TRAVEL']));
  });

  it('matches the synthetic extract’s own answers, which the platform had no part in', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'astra-extract-'));
    try {
      execFileSync(
        process.execPath,
        [
          '--import',
          'tsx',
          'scripts/synthetic-card-extract.ts',
          'SWAN-TRAVEL',
          'PLAT',
          folder,
          '3000',
          '600',
        ],
        { stdio: 'pipe' },
      );
      const read = (name: string) => readFileSync(join(folder, `SWAN-TRAVEL-${name}`), 'utf8');
      const made = await send(
        'POST',
        `/v1/card-programmes/${target}/migration/rehearsal-programmes`,
        manager,
      );
      expect(made.statusCode, made.body).toBe(201);
      await load(made.json().id, twinToken, [
        read('history-1-full.txt'),
        read('history-2-change.txt'),
      ]);
      const res = await check(made.json().id, read('sample-answers.csv'));
      expect(res.statusCode, res.body).toBe(201);
      expect(res.json().mismatches).toEqual([]);
      expect(res.json()).toMatchObject({ passed: true, sampleSize: 600 });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 240_000);

  it('refuses a card number without repeating it, and keeps results unchangeable', async () => {
    const bad = await check(
      target,
      'account_ref,date,eligible,product_code\n4111111111111111,2026-02-01,Y,PLAT',
    );
    expect(bad.statusCode).toBe(400);
    expect(bad.body).not.toContain('4111111111111111');
    const owner = new pg.Client({ connectionString: requireEnv('TEST_DATABASE_OWNER_URL') });
    await owner.connect();
    try {
      await owner.query(`SELECT set_config('app.account_ids', '*', false)`);
      await expect(
        owner.query(`UPDATE card.migration_checks SET mismatched = 0`),
      ).rejects.toThrow();
    } finally {
      await owner.end();
    }
  });
});
