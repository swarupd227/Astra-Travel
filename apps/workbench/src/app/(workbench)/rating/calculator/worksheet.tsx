'use client';

import clsx from 'clsx';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import type { RatingResult, WorksheetStep } from '@astra/contracts';
import { Badge, Card } from '@/components/ui/primitives';
import { Table, TD, TH, THead, TR } from '@/components/ui/table';

/** How a factor moves the price against 1, as a person would say it. */
function effect(value: string) {
  const change = (Number(value) - 1) * 100;
  if (!Number.isFinite(change)) return null;
  if (Math.abs(change) < 0.005) return { change: 0, text: 'No change' };
  return { change, text: `${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(1)}%` };
}

const FORMULA: [string, string][] = [
  ['formula.baseLossCost', 'Base loss cost'],
  ['formula.tripCostFactor', 'Exposure factor'],
  ['formula.variables', 'Rating variables'],
  ['formula.lossCost', 'Loss cost'],
];

export function Worksheet({
  result,
  changed,
}: {
  result: RatingResult & { preview: boolean };
  changed: boolean;
}) {
  const step = (id: string) => result.steps.find((s) => s.step === id);
  const factors: WorksheetStep[] = result.steps.filter((s) => s.step.startsWith('table.'));
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <p className="text-sm text-muted">
          {result.manual.code} v{result.manual.version} · {result.manual.state}{' '}
          {result.manual.benefit}
        </p>
        <p className="mt-1 text-4xl font-semibold tracking-tight text-fg tabular-nums">
          ${result.amount}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge tone={result.kind === 'premium' ? 'success' : 'warning'}>
            {result.kind === 'premium' ? 'Premium' : 'Loss cost (no multiplier filed)'}
          </Badge>
          {result.preview ? <Badge tone="primary">Preview of an unpublished version</Badge> : null}
          {result.illustrative ? (
            <Badge tone="danger">Illustrative: not a filed price</Badge>
          ) : null}
        </div>
        {changed ? (
          <p className="mt-2 text-xs font-medium text-warning">
            For the earlier inputs. Rate again to update it.
          </p>
        ) : null}
        <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-4 sm:grid-cols-4">
          {FORMULA.map(([id, label]) => {
            const s = step(id);
            return s ? (
              <div key={id} className="min-w-0 rounded-lg bg-surface-muted px-3 py-2">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="truncate font-mono text-sm text-fg" title={s.value}>
                  {Number.isFinite(Number(s.value))
                    ? Number(s.value).toLocaleString('en-US', { maximumFractionDigits: 4 })
                    : s.value}
                </dd>
              </div>
            ) : null;
          })}
        </dl>
      </Card>

      {factors.length ? (
        <Card className="p-5">
          <h2 className="text-[15px] font-semibold text-fg">What moves the price</h2>
          <ul className="mt-2 divide-y divide-border">
            {factors.map((s, i) => {
              const e = effect(s.value);
              const Icon = !e || e.change === 0 ? Minus : e.change > 0 ? ArrowUp : ArrowDown;
              return (
                <li key={`${s.step}-${i}`} className="flex items-center gap-3 py-2">
                  <Icon
                    aria-hidden
                    className={clsx(
                      'size-4 shrink-0',
                      !e || e.change === 0
                        ? 'text-muted'
                        : e.change > 0
                          ? 'text-warning'
                          : 'text-success',
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-fg">{s.label}</span>
                    <span className="block text-xs text-muted">
                      {s.note ?? (s.band ? `Band ${s.band}` : `Table ${s.table}`)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-sm text-fg">× {s.value}</span>
                    {e ? <span className="block text-xs text-muted">{e.text}</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <h2 className="border-b border-border px-5 py-4 text-[15px] font-semibold text-fg">
          Full worksheet
        </h2>
        <Table caption="Rating worksheet">
          <THead>
            <tr>
              <TH>Step</TH>
              <TH className="text-right">Value</TH>
              <TH>Table and band</TH>
              <TH>Page</TH>
            </tr>
          </THead>
          <tbody>
            {result.steps.map((s, i) => (
              <TR key={i}>
                <TD>
                  {s.label}
                  {s.note ? <div className="text-xs text-muted">{s.note}</div> : null}
                </TD>
                <TD className="text-right font-mono text-xs tabular-nums">{s.value}</TD>
                <TD className="text-xs text-muted">
                  {s.table ? `${s.table}${s.band ? ` · ${s.band}` : ''}` : '—'}
                </TD>
                <TD className="text-xs text-muted">{s.page ?? '—'}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
        <p className="border-t border-border px-5 py-3 font-mono text-[11px] break-all text-muted">
          Inputs hash {result.inputsHash}
        </p>
      </Card>
    </div>
  );
}
