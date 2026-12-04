import { MAX_SAMPLE_ANSWERS, SAMPLE_COLUMNS } from '@astra/contracts';
import { isRealDate, looksLikeCardNumber } from '@astra/card';

/** The current system's answers for a sample of cardholders, read from CSV (E21-F06-S01). */

export interface Answer {
  line: number;
  accountRef: string;
  date: string;
  eligible: boolean;
  productCode: string | null;
}

const REF = /^[A-Za-z0-9._-]{4,64}$/;
const PRODUCT = /^[A-Za-z0-9._-]{1,32}$/;
const MAX_PROBLEMS = 20;

export function parseAnswers(text: string): { answers: Answer[]; problems: string[] } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  while (lines.length && lines.at(-1)!.trim() === '') lines.pop();
  const header = SAMPLE_COLUMNS.join(',');
  if (lines[0]?.trim() !== header)
    return { answers: [], problems: [`The first line must be: ${header}`] };
  const rows = lines.slice(1);
  if (!rows.length) return { answers: [], problems: ['The file has no answers.'] };
  if (rows.length > MAX_SAMPLE_ANSWERS)
    return {
      answers: [],
      problems: [`A sample holds at most ${MAX_SAMPLE_ANSWERS} answers.`],
    };
  const answers: Answer[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    if (problems.length >= MAX_PROBLEMS) return;
    const line = i + 2;
    const [accountRef = '', date = '', eligible = '', productCode = '', ...extra] = row
      .split(',')
      .map((v) => v.trim());
    // A card number is refused before anything else, and never repeated back.
    if (looksLikeCardNumber(accountRef))
      problems.push(`Line ${line}: this looks like a card number. Send issuer references only.`);
    else if (extra.length) problems.push(`Line ${line}: there are more than four values.`);
    else if (!REF.test(accountRef))
      problems.push(`Line ${line}: the account reference is not valid.`);
    else if (!isRealDate(date))
      problems.push(`Line ${line}: the date must be a real YYYY-MM-DD date.`);
    else if (eligible !== 'Y' && eligible !== 'N')
      problems.push(`Line ${line}: eligible must be Y or N.`);
    else if (productCode && !PRODUCT.test(productCode))
      problems.push(`Line ${line}: the product code is not valid.`);
    else if (seen.has(`${accountRef}|${date}`))
      problems.push(`Line ${line}: the same cardholder and date appear twice.`);
    else {
      seen.add(`${accountRef}|${date}`);
      answers.push({
        line,
        accountRef,
        date,
        eligible: eligible === 'Y',
        productCode: productCode || null,
      });
    }
  });
  return { answers, problems };
}
