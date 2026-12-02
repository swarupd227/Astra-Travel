/**
 * Writes a SYNTHETIC "current system" extract for rehearsing a card programme migration (E21-F06-S01): the history of
 * a programme as eligibility feeds, and that system's own answers for a sample of cardholders. It stands for the
 * system a programme moves from, so it keeps its own record of who was eligible and answers from that, never from the
 * platform. The real extract replaces these files; nothing in the platform changes.
 *
 *   npx tsx scripts/synthetic-card-extract.ts <PROGRAMME-CODE> <product-code> <output folder> [cardholders] [sample]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { syntheticCardExtract } from '../apps/api/src/demo/card-extract';

const [programme, product, folder, holdersArg = '5000', sampleArg = '500'] = process.argv.slice(2);
if (!programme || !product || !folder) {
  console.error(
    'usage: synthetic-card-extract.ts <PROGRAMME-CODE> <product-code> <folder> [cardholders] [sample]',
  );
  process.exit(1);
}
const holders = Number(holdersArg);
const sampleSize = Number(sampleArg);
if (!Number.isInteger(holders) || holders < 10 || !Number.isInteger(sampleSize) || sampleSize < 1)
  throw new Error('Give at least 10 cardholders and a sample of at least 1.');

const extract = syntheticCardExtract(programme, product, holders, sampleSize);
const out = resolve(folder);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, `${programme}-history-1-full.txt`), extract.full);
writeFileSync(join(out, `${programme}-history-2-change.txt`), extract.changes);
writeFileSync(join(out, `${programme}-sample-answers.csv`), extract.answers);
console.log(
  `SYNTHETIC extract in ${out}: ${extract.holders} cardholders, ${extract.closed} closed, ${extract.answered} sample answers.`,
);
