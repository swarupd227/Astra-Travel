/**
 * A SYNTHETIC "current system" extract for rehearsing a card programme migration (E21-F06-S01): the history of a
 * programme as eligibility feeds, and that system's own answers for a sample of cardholders. It stands for the system
 * a programme moves from, so it keeps its own record of who was eligible and answers from that, never from the
 * platform. The real extract replaces these files; nothing in the platform changes.
 */
export interface CardExtract {
  full: string;
  changes: string;
  answers: string;
  holders: number;
  closed: number;
  answered: number;
}

const day = (from: string, plus: number) =>
  new Date(Date.parse(`${from}T00:00:00Z`) + plus * 86_400_000).toISOString().slice(0, 10);

const START = '2025-01-01';
const FIRST_LOAD = '2025-07-01';
const CLOSINGS = '2026-03-01';

export function syntheticCardExtract(
  programme: string,
  product: string,
  holders: number,
  sampleSize: number,
): CardExtract {
  // A fixed sequence, so that the same arguments always give the same files.
  let state = 20_261_201;
  const next = (below: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
  /** The current system's record: when each cardholder joined, and the last day of eligibility if closed. */
  const record = Array.from({ length: holders }, (_, i) => ({
    ref: `syn_${String(i + 1).padStart(8, '0')}`,
    from: day(START, next(180)),
    // About one in eight closed their account between the first load and the later one.
    lastDay: next(8) === 0 ? day(FIRST_LOAD, 1 + next(230)) : null,
  }));

  const full = [
    `H|ASTRA-ELIG|1|${programme}|1|FULL|${FIRST_LOAD}`,
    ...record.map((r) => `D|${r.ref}|${product}|A|${r.from}|`),
    `T|${record.length}|${record.length}|0|0`,
    '',
  ];
  const closed = record.filter((r) => r.lastDay);
  const changes = [
    `H|ASTRA-ELIG|1|${programme}|2|CHANGE|${CLOSINGS}`,
    ...closed.map((r) => `D|${r.ref}|${product}|D|${r.from}|${r.lastDay}`),
    `T|${closed.length}|0|0|${closed.length}`,
    '',
  ];

  const answers = ['account_ref,date,eligible,product_code'];
  const asked = new Set<string>();
  for (let tries = 0; asked.size < sampleSize && tries < sampleSize * 20; tries++) {
    // One in twenty asks about someone who was never a cardholder.
    const known = next(20) !== 0;
    const r = known ? record[next(record.length)]! : null;
    const ref = r ? r.ref : `syn_never_${next(100_000)}`;
    // Half of the questions about a closed account fall either side of its last day.
    const date = r?.lastDay && next(2) === 0 ? day(r.lastDay, next(2)) : day(START, next(600));
    if (asked.has(`${ref}|${date}`)) continue;
    asked.add(`${ref}|${date}`);
    const eligible = Boolean(r && date >= r.from && (!r.lastDay || date <= r.lastDay));
    answers.push(`${ref},${date},${eligible ? 'Y' : 'N'},${eligible ? product : ''}`);
  }
  return {
    full: full.join('\n'),
    changes: changes.join('\n'),
    answers: answers.join('\n') + '\n',
    holders: record.length,
    closed: closed.length,
    answered: answers.length - 1,
  };
}
