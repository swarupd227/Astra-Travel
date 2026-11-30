'use client';

import { useState } from 'react';
import { RATING_INPUT_LABELS, type RatingTable } from '@astra/contracts';
import { Input } from '@/components/ui/form';
import { Card } from '@/components/ui/primitives';
import { Table, TD, TH, THead, TR } from '@/components/ui/table';

const ROWS = 200;
const OPEN_UP_TO = 150;

const KEY_LABELS: Record<string, string> = {
  ...RATING_INPUT_LABELS,
  peril: 'Covered reason',
  coverageLevel: 'Who is covered',
  exclusion: 'Exclusion',
};
const inputLabel = (input: string) => KEY_LABELS[input] ?? input;
const shown = (value: unknown) =>
  value === true ? 'Yes' : value === false ? 'No' : value === '*' ? 'Any' : String(value);
const keyText = (table: RatingTable, i: number, value: unknown) =>
  table.keys[i]!.match === 'band' ? `from ${shown(value)}` : shown(value);

/** One table of the manual, as the filed page lays it out: two keys make a grid. */
function Factors({ table }: { table: RatingTable }) {
  const caption = `Table ${table.id}: ${table.name}`;
  if (table.keys.length === 2) {
    const across = [...new Set(table.rows.map((r) => String(r.keys[1])))];
    const down = [...new Set(table.rows.map((r) => String(r.keys[0])))];
    if (across.length <= 12) {
      return (
        <>
          <Table caption={caption}>
            <THead>
              <tr>
                <TH>
                  {inputLabel(table.keys[0]!.input)} by {inputLabel(table.keys[1]!.input)}
                </TH>
                {across.map((a) => (
                  <TH key={a} className="text-right">
                    {keyText(table, 1, a)}
                  </TH>
                ))}
              </tr>
            </THead>
            <tbody>
              {down.slice(0, ROWS).map((d) => (
                <TR key={d}>
                  <TD className="font-medium">{keyText(table, 0, d)}</TD>
                  {across.map((a) => (
                    <TD key={a} className="text-right font-mono text-xs tabular-nums">
                      {table.rows.find((r) => String(r.keys[0]) === d && String(r.keys[1]) === a)
                        ?.factor ?? '—'}
                    </TD>
                  ))}
                </TR>
              ))}
            </tbody>
          </Table>
          {down.length > ROWS ? (
            <p className="px-5 py-2 text-xs text-muted">And {down.length - ROWS} more rows.</p>
          ) : null}
        </>
      );
    }
  }
  return (
    <>
      <Table caption={caption}>
        <THead>
          <tr>
            {table.keys.map((k) => (
              <TH key={k.input}>{inputLabel(k.input)}</TH>
            ))}
            <TH className="text-right">Factor</TH>
          </tr>
        </THead>
        <tbody>
          {table.rows.slice(0, ROWS).map((r, i) => (
            <TR key={i}>
              {r.keys.map((value, k) => (
                <TD key={k}>{keyText(table, k, value)}</TD>
              ))}
              <TD className="text-right font-mono text-xs tabular-nums">{r.factor}</TD>
            </TR>
          ))}
        </tbody>
      </Table>
      {table.rows.length > ROWS ? (
        <p className="px-5 py-2 text-xs text-muted">And {table.rows.length - ROWS} more rows.</p>
      ) : null}
    </>
  );
}

export function ManualTables({ tables }: { tables: RatingTable[] }) {
  const [find, setFind] = useState('');
  const wanted = find.trim().toLowerCase();
  const matching = wanted
    ? tables.filter((t) =>
        `${t.id} ${t.name} ${t.keys.map((k) => inputLabel(k.input)).join(' ')}`
          .toLowerCase()
          .includes(wanted),
      )
    : tables;
  const open = tables.reduce((n, t) => n + t.rows.length, 0) <= OPEN_UP_TO;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <h2 className="text-[15px] font-semibold text-fg">Tables ({tables.length})</h2>
        {tables.length > 3 ? (
          <Input
            type="search"
            aria-label="Find a table"
            placeholder="Find a table by number or name"
            className="max-w-xs"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
        ) : null}
      </div>
      {matching.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-muted">No table matches.</p>
      ) : null}
      <div className="divide-y divide-border">
        {matching.map((t) => (
          <details key={t.id} open={open || !!wanted} className="group">
            <summary
              id={`table-${t.id}`}
              className="flex cursor-pointer scroll-mt-24 flex-wrap items-baseline gap-x-3 px-5 py-3 hover:bg-surface-muted"
            >
              <span className="font-mono text-xs text-muted">{t.id}</span>
              <span className="text-sm font-semibold text-fg">{t.name}</span>
              <span className="text-xs text-muted">
                page {t.page} · by {t.keys.map((k) => inputLabel(k.input)).join(' and ')} ·{' '}
                {t.rows.length} row{t.rows.length === 1 ? '' : 's'}
                {t.unused ? ` · not collected ${t.unused}` : ''}
                {t.unknown ? ` · unknown ${t.unknown}` : ''}
              </span>
            </summary>
            <Factors table={t} />
          </details>
        ))}
      </div>
    </Card>
  );
}
