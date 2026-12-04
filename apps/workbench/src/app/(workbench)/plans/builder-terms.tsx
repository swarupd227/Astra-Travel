'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  BENEFIT_GROUP_LABELS,
  PLAN_SETTINGS,
  PLAN_SETTING_LABELS,
  TIMING_END_LABELS,
  TIMING_START_LABELS,
  type PlanDocument,
} from '@astra/contracts';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import type { BuilderContext } from './builder-shared';
import { ProblemText, ValueInput, filedRange, valueText } from './builder-value';

/** Plan conditions, each filed as a form variable so its filed range applies (E01-F03-S02). */
export function ConditionsSection({ ctx }: { ctx: BuilderContext }) {
  const { doc, kind, variables, vars, problems, update } = ctx;
  const editable = ctx.editable && kind !== 'account';
  const [adding, setAdding] = useState('');
  const unused = PLAN_SETTINGS.filter((s) => !doc.settings.some((x) => x.setting === s));
  const setRow = (i: number, patch: Partial<PlanDocument['settings'][number]>) =>
    update({ settings: doc.settings.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Review period, lookback, cancel-for-any-reason and extension settings. Each is tied to a
        form variable, so its filed range applies; rules and documents read the same values.
      </p>
      {doc.settings.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
          No conditions set yet.
        </p>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {doc.settings.map((s, i) => {
          const ref = `${s.variable.source}:${s.variable.key}`;
          const v = vars.get(ref);
          const label = PLAN_SETTING_LABELS[s.setting];
          return (
            <div
              key={s.setting}
              data-path={`settings.${s.setting}`}
              className="space-y-2 rounded-xl border border-border-strong bg-surface p-4 shadow-card"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-fg">{label}</h3>
                  <p className="text-xs text-muted">
                    {v ? filedRange(v) : 'Choose the form variable it is filed as'}
                  </p>
                </div>
                {editable ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${label}`}
                    onClick={() => update({ settings: doc.settings.filter((_, j) => j !== i) })}
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                  </Button>
                ) : null}
              </div>
              {editable ? (
                <>
                  <label className="block space-y-1 text-xs font-medium text-muted">
                    Filed as
                    <Select
                      aria-label={`${label}: form variable`}
                      value={ref}
                      onChange={(e) => {
                        const [source, key] = e.target.value.split(':') as [
                          'schedule' | 'policy',
                          string,
                        ];
                        setRow(i, { variable: { source, key }, value: null });
                      }}
                    >
                      <option value="schedule:not_chosen">Form variable…</option>
                      {variables.map((x) => (
                        <option key={x.ref} value={x.ref}>
                          {x.label}
                        </option>
                      ))}
                    </Select>
                  </label>
                  {v ? (
                    <ValueInput
                      v={v}
                      label={label}
                      value={s.value}
                      disabled={false}
                      onChange={(value) => setRow(i, { value })}
                    />
                  ) : null}
                </>
              ) : (
                <>
                  <p className="text-lg font-semibold text-fg">{valueText(v, s.value)}</p>
                  <p className="text-xs text-muted">Filed as {v?.label ?? ref}</p>
                </>
              )}
              <ProblemText problems={problems} path={`settings.${s.setting}`} />
            </div>
          );
        })}
      </div>
      {editable && unused.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Add a condition"
            className="max-w-sm"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
          >
            <option value="">Add a condition…</option>
            {unused.map((s) => (
              <option key={s} value={s}>
                {PLAN_SETTING_LABELS[s]}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            size="sm"
            disabled={!adding}
            onClick={() => {
              // The form variable is chosen next; nothing is guessed.
              update({
                settings: [
                  ...doc.settings,
                  {
                    setting: adding as (typeof PLAN_SETTINGS)[number],
                    variable: { source: 'schedule', key: 'not_chosen' },
                    value: null,
                  },
                ],
              });
              setAdding('');
            }}
          >
            <Plus aria-hidden className="size-3.5" /> Add condition
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const START_KINDS = ['day_after_premium_received', 'purchase_date', 'departure'] as const;
const END_KINDS = ['return_date', 'departure', 'hours_before_departure'] as const;

/**
 * The version's effective date, and when cover starts and ends for each benefit group the plan includes, with
 * optional overrides per benefit (E05-F03-S01).
 */
export function DatesSection({
  ctx,
  from,
  onFrom,
}: {
  ctx: BuilderContext;
  from: string;
  onFrom: (value: string) => void;
}) {
  const { doc, kind, catalogue, problems, structureLocked, update } = ctx;
  const editable = ctx.editable && kind !== 'account';
  const [extra, setExtra] = useState('');
  const included = doc.benefits
    .map((b) => catalogue.benefits.find((x) => x.code === b.code))
    .filter((b): b is NonNullable<typeof b> => !!b);
  const groupKeys: string[] = [...new Set(included.map((b) => b.group as string))];
  const overrideKeys = Object.keys(doc.timing).filter((k) => !groupKeys.includes(k));
  const keys = [...groupKeys, ...overrideKeys];
  const label = (k: string) =>
    BENEFIT_GROUP_LABELS[k as keyof typeof BENEFIT_GROUP_LABELS]
      ? `${BENEFIT_GROUP_LABELS[k as keyof typeof BENEFIT_GROUP_LABELS]} benefits`
      : (catalogue.benefits.find((b) => b.code === k)?.name ?? k);
  const set = (k: string, t: PlanDocument['timing'][string] | null) => {
    const { [k]: _drop, ...rest } = doc.timing;
    update({ timing: t ? { ...rest, [k]: t } : rest });
  };
  const initial = {
    start: { kind: 'day_after_premium_received' as const },
    end: { kind: 'return_date' as const },
  };
  return (
    <div className="space-y-6">
      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm font-medium text-fg">
          Version effective from
          <Input
            type="date"
            value={from}
            disabled={!ctx.editable}
            onChange={(e) => onFrom(e.target.value)}
          />
        </label>
        <label className="space-y-1.5 text-sm font-medium text-fg">
          Product type (rating)
          <Input
            value={doc.productType ?? ''}
            disabled={!ctx.editable || structureLocked}
            placeholder="Only if the manual rates by it"
            onChange={(e) => update({ productType: e.target.value || null })}
          />
        </label>
      </div>
      <div className="space-y-3">
        <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
          When cover starts and ends
        </h3>
        <p className="text-sm text-muted">
          As the filed forms state it. A benefit can have its own timing, as cancel-for-any-reason
          does. A quote cannot be made for a benefit with no timing.
        </p>
        {keys.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
            Include benefits to set their cover dates.
          </p>
        ) : null}
        <div className="grid gap-3 lg:grid-cols-2">
          {keys.map((k) => {
            const t = doc.timing[k];
            return (
              <div
                key={k}
                data-path={`timing.${k}`}
                className="space-y-3 rounded-xl border border-border-strong bg-surface p-4 shadow-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-sm font-semibold text-fg">{label(k)}</h4>
                  {editable && t ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Clear the cover dates of ${label(k)}`}
                      onClick={() => set(k, null)}
                    >
                      <Trash2 aria-hidden className="size-3.5" />
                    </Button>
                  ) : null}
                </div>
                {!t ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-muted">No cover dates set.</p>
                    {editable ? (
                      <Button variant="secondary" size="sm" onClick={() => set(k, initial)}>
                        Set cover dates
                      </Button>
                    ) : null}
                  </div>
                ) : !editable ? (
                  <dl className="space-y-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted">Cover starts</dt>
                      <dd className="text-fg">{TIMING_START_LABELS[t.start.kind]}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Cover ends</dt>
                      <dd className="text-fg">
                        {t.end.kind === 'hours_before_departure'
                          ? `${t.end.hours} hours before the start of the departure date`
                          : TIMING_END_LABELS[t.end.kind]}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <>
                    <label className="block space-y-1 text-xs font-medium text-muted">
                      Cover starts
                      <Select
                        aria-label={`${label(k)}: cover starts`}
                        value={t.start.kind}
                        onChange={(e) =>
                          set(k, {
                            ...t,
                            start: { kind: e.target.value as (typeof START_KINDS)[number] },
                          })
                        }
                      >
                        {START_KINDS.map((s) => (
                          <option key={s} value={s}>
                            {TIMING_START_LABELS[s]}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="min-w-0 flex-1 space-y-1 text-xs font-medium text-muted">
                        Cover ends
                        <Select
                          aria-label={`${label(k)}: cover ends`}
                          value={t.end.kind}
                          onChange={(e) =>
                            set(k, {
                              ...t,
                              end:
                                e.target.value === 'hours_before_departure'
                                  ? { kind: 'hours_before_departure', hours: 48 }
                                  : { kind: e.target.value as 'return_date' | 'departure' },
                            })
                          }
                        >
                          {END_KINDS.map((s) => (
                            <option key={s} value={s}>
                              {TIMING_END_LABELS[s]}
                            </option>
                          ))}
                        </Select>
                      </label>
                      {t.end.kind === 'hours_before_departure' ? (
                        <Input
                          type="number"
                          aria-label={`${label(k)}: hours before departure`}
                          className="w-24"
                          min={1}
                          value={t.end.hours}
                          onChange={(e) =>
                            set(k, {
                              ...t,
                              end: {
                                kind: 'hours_before_departure',
                                hours: Number(e.target.value),
                              },
                            })
                          }
                        />
                      ) : null}
                    </div>
                  </>
                )}
                <ProblemText problems={problems} path={`timing.${k}`} />
              </div>
            );
          })}
        </div>
        {editable && included.some((b) => !(b.code in doc.timing)) ? (
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Set cover dates for one benefit"
              className="max-w-sm"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
            >
              <option value="">A benefit with its own timing…</option>
              {included
                .filter((b) => !(b.code in doc.timing))
                .map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
            </Select>
            <Button
              variant="secondary"
              size="sm"
              disabled={!extra}
              onClick={() => {
                set(extra, initial);
                setExtra('');
              }}
            >
              <Plus aria-hidden className="size-3.5" /> Add
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
