'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { Plus, Trash2 } from 'lucide-react';
import {
  ARRANGEMENTS,
  ARRANGEMENT_LABELS,
  BENEFIT_GROUP_LABELS,
  PACKAGING,
  PACKAGING_LABELS,
  type Benefit,
  type PlanDocument,
  type PlanValue,
} from '@astra/contracts';
import { refKey } from '@astra/plans/required';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import { Badge } from '@/components/ui/primitives';
import type { BuilderContext } from './builder-shared';
import {
  BoundEditor,
  ProblemText,
  ValueInput,
  filedRange,
  isEmpty,
  outsideRange,
  valueText,
} from './builder-value';

interface Slot {
  ref: string;
  /** What the amount is, in the catalogue's words. */
  role: string;
}

/** The amounts one benefit needs, in the order the schedule gives them (mirrors requiredValues). */
function slotsOf(b: Benefit, doc: PlanDocument): Slot[] {
  const slots: Slot[] = [];
  const add = (role: string, a: Benefit['perDay']) => {
    if (!a) return;
    slots.push({ ref: refKey(a.variable), role });
    if (a.basis.kind === 'variable')
      slots.push({ ref: refKey(a.basis.variable), role: `${role}: basis` });
  };
  add('Maximum', b.maximum);
  add('Per day', b.perDay);
  add('Deductible', b.deductible);
  for (const s of b.subLimits) {
    if (s.optional) {
      slots.push({ ref: refKey(s.optional), role: `Offer ${s.name}` });
      if (doc.values[refKey(s.optional)] === false) continue;
    }
    add(s.name, s.amount);
  }
  for (const e of b.eventAmounts) slots.push({ ref: refKey(e.amount), role: e.event });
  return slots;
}

function ValueField({
  ctx,
  slot,
  context,
  onRemove,
}: {
  ctx: BuilderContext;
  slot: Slot;
  context: string;
  onRemove?: () => void;
}) {
  const { doc, kind, vars, editable, parentBounds, required, update, problems } = ctx;
  const { ref, role } = slot;
  const v = vars.get(ref);
  const value = doc.values[ref];
  const bound = parentBounds[ref];
  const fixed = kind === 'account' && !bound;
  const missing = required.includes(ref) && isEmpty(value);
  const heading = role || v?.label || ref;
  const name = v && v.label !== heading ? v.label : null;
  const label = `${context}: ${heading}${name ? ` (${name})` : ''}`;
  return (
    <div
      data-path={`values.${ref}`}
      className={clsx(
        'min-w-0 space-y-1.5 rounded-lg border p-3',
        editable && missing ? 'border-warning/50 bg-warning-soft' : 'border-border bg-surface',
      )}
    >
      <div>
        <p className="text-sm font-medium break-words text-fg">
          {heading}
          {name ? <span className="ml-1.5 text-xs font-normal text-muted">{name}</span> : null}
        </p>
        <p className="text-xs text-muted">
          {v ? filedRange(v) : 'Not in the approved variable maps'}
          {kind === 'account'
            ? fixed
              ? ' · fixed by the base plan'
              : ` · account plans: ${bound!.options ? bound!.options.join(', ') : `${bound!.min ?? '—'} to ${bound!.max ?? '—'}`}`
            : ''}
        </p>
      </div>
      {!editable || fixed ? (
        <p className={clsx('text-lg font-semibold', isEmpty(value) ? 'text-muted' : 'text-fg')}>
          {valueText(v, value)}
        </p>
      ) : v ? (
        <ValueInput
          v={v}
          label={label}
          value={value}
          disabled={false}
          onChange={(x: PlanValue) => update({ values: { ...doc.values, [ref]: x } })}
        />
      ) : null}
      {editable && v && outsideRange(v, value) ? (
        <p className="text-xs font-medium text-danger">
          Outside the filed range, so it cannot be saved.
        </p>
      ) : null}
      {editable && missing ? (
        <p className="text-xs font-medium text-warning">Needs a value</p>
      ) : null}
      {kind === 'base' && v && ['numeric_range', 'time_period', 'limit_basis'].includes(v.type) ? (
        editable ? (
          <BoundEditor
            v={v}
            bound={doc.bounds[ref]}
            disabled={false}
            onChange={(b) => {
              const { [ref]: _drop, ...rest } = doc.bounds;
              update({ bounds: b ? { ...rest, [ref]: b } : rest });
            }}
          />
        ) : doc.bounds[ref] ? (
          <p className="text-xs text-muted">
            Account plans may choose{' '}
            {doc.bounds[ref]!.options
              ? doc.bounds[ref]!.options!.join(', ')
              : `${doc.bounds[ref]!.min ?? '—'} to ${doc.bounds[ref]!.max ?? '—'}`}
          </p>
        ) : null
      ) : null}
      <ProblemText problems={problems} path={`values.${ref}`} />
      <ProblemText problems={problems} path={`bounds.${ref}`} />
      {onRemove ? (
        <Button variant="ghost" size="sm" onClick={onRemove}>
          <Trash2 aria-hidden className="size-3.5" /> Remove value
        </Button>
      ) : null}
    </div>
  );
}

/** A benefit or upgrade: ticked to include it, with its settings and amounts underneath. */
function Item({
  ctx,
  path,
  name,
  included,
  onToggle,
  summary,
  children,
}: {
  ctx: BuilderContext;
  path: string;
  name: string;
  included: boolean;
  onToggle: (on: boolean) => void;
  summary?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={name}
      data-path={path}
      className={clsx(
        'rounded-xl border',
        included ? 'border-border-strong bg-surface shadow-card' : 'border-border',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4">
        {ctx.editable && !ctx.structureLocked ? (
          <label className="flex min-h-12 flex-1 cursor-pointer items-center gap-3 text-sm font-semibold text-fg">
            <input
              type="checkbox"
              className="size-4"
              checked={included}
              onChange={(e) => onToggle(e.target.checked)}
            />
            {name}
          </label>
        ) : (
          <h4 className="flex min-h-12 flex-1 items-center text-sm font-semibold text-fg">
            {name}
          </h4>
        )}
        {summary}
      </div>
      {included ? <div className="space-y-4 border-t border-border p-4">{children}</div> : null}
      <div className="px-4 empty:hidden">
        <ProblemText problems={ctx.problems} path={path} />
      </div>
    </div>
  );
}

function Fact({ term, value }: { term: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{term}</dt>
      <dd className="text-sm font-medium break-words text-fg">{value}</dd>
    </div>
  );
}

export function BenefitsSection({ ctx }: { ctx: BuilderContext }) {
  const { doc, catalogue, vars, variables, editable, structureLocked, kind, update } = ctx;
  const [extra, setExtra] = useState('');
  const editStructure = editable && !structureLocked;
  const settingRefs = new Set(doc.settings.map((s) => `${s.variable.source}:${s.variable.key}`));

  // Each value is entered once, beside the first benefit or upgrade that uses it.
  const claimed = new Map<string, string>();
  const claim = (owner: string, slots: Slot[]) =>
    slots.map((slot) => {
      const first = claimed.get(slot.ref);
      if (first === undefined) claimed.set(slot.ref, owner);
      return { slot, sharedWith: first };
    });

  const amounts = (owner: string, slots: Slot[]) => {
    const rows = claim(owner, slots);
    if (!rows.length) return null;
    return (
      <div>
        <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Amounts</p>
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {rows.map(({ slot, sharedWith }) =>
            settingRefs.has(slot.ref) || sharedWith !== undefined ? (
              <div
                key={`${slot.ref}-${slot.role}`}
                className="rounded-lg border border-dashed border-border p-3"
              >
                <p className="text-sm font-medium text-fg">{slot.role}</p>
                <p className="text-xs text-muted">
                  {sharedWith === undefined
                    ? 'Set under Conditions.'
                    : sharedWith === owner
                      ? 'Same value as above.'
                      : `Same value as under ${sharedWith}.`}
                </p>
              </div>
            ) : (
              <ValueField key={slot.ref} ctx={ctx} slot={slot} context={owner} />
            ),
          )}
        </div>
      </div>
    );
  };

  const setBenefit = (code: string, patch: Partial<PlanDocument['benefits'][number]>) =>
    update({ benefits: doc.benefits.map((x) => (x.code === code ? { ...x, ...patch } : x)) });

  const groups = [...new Set(catalogue.benefits.map((b) => b.group))];
  const benefitGroups = groups.map((g) => {
    const all = catalogue.benefits.filter((b) => b.group === g);
    const shown = editStructure
      ? all
      : all.filter((b) => doc.benefits.some((x) => x.code === b.code));
    if (!shown.length) return null;
    return (
      <section key={g} aria-label={BENEFIT_GROUP_LABELS[g] ?? g} className="space-y-3">
        <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
          {BENEFIT_GROUP_LABELS[g] ?? g}
        </h3>
        {shown.map((b) => {
          const pb = doc.benefits.find((x) => x.code === b.code);
          return (
            <Item
              key={b.code}
              ctx={ctx}
              path={`benefits.${b.code}`}
              name={b.name}
              included={!!pb}
              onToggle={(on) =>
                update({
                  benefits: on
                    ? [
                        ...doc.benefits,
                        {
                          code: b.code,
                          packaging: 'packaged',
                          ratingBenefit: null,
                          underwriter: null,
                        },
                      ]
                    : doc.benefits.filter((x) => x.code !== b.code),
                })
              }
              summary={pb ? <Badge tone="primary">{PACKAGING_LABELS[pb.packaging]}</Badge> : null}
            >
              {pb ? (
                <>
                  {editStructure ? (
                    <div className="grid gap-3 md:grid-cols-3">
                      <label className="space-y-1 text-xs font-medium text-muted">
                        Sold as
                        <Select
                          aria-label={`${b.name}: how it is sold`}
                          value={pb.packaging}
                          onChange={(e) =>
                            setBenefit(b.code, {
                              packaging: e.target.value as (typeof PACKAGING)[number],
                            })
                          }
                        >
                          {PACKAGING.map((p) => (
                            <option key={p} value={p}>
                              {PACKAGING_LABELS[p]}
                            </option>
                          ))}
                        </Select>
                      </label>
                      <label className="space-y-1 text-xs font-medium text-muted">
                        Rate manual code
                        <Input
                          aria-label={`${b.name}: rate manual benefit`}
                          placeholder="e.g. TCAN"
                          className="font-mono uppercase placeholder:normal-case"
                          value={pb.ratingBenefit ?? ''}
                          onChange={(e) =>
                            setBenefit(b.code, {
                              ratingBenefit: e.target.value.toUpperCase() || null,
                            })
                          }
                        />
                      </label>
                      <label className="space-y-1 text-xs font-medium text-muted">
                        Underwritten by
                        <Select
                          aria-label={`${b.name}: underwriting arrangement`}
                          value={pb.underwriter ?? ''}
                          onChange={(e) =>
                            setBenefit(b.code, {
                              underwriter: (e.target.value || null) as
                                (typeof ARRANGEMENTS)[number] | null,
                            })
                          }
                        >
                          <option value="">Not chosen</option>
                          {ARRANGEMENTS.map((a) => (
                            <option key={a} value={a}>
                              {ARRANGEMENT_LABELS[a]}
                            </option>
                          ))}
                        </Select>
                      </label>
                    </div>
                  ) : (
                    <dl className="grid gap-3 sm:grid-cols-3">
                      <Fact term="Sold as" value={PACKAGING_LABELS[pb.packaging]} />
                      <Fact term="Rate manual code" value={pb.ratingBenefit ?? 'Not rated alone'} />
                      <Fact
                        term="Underwritten by"
                        value={pb.underwriter ? ARRANGEMENT_LABELS[pb.underwriter] : 'Not chosen'}
                      />
                    </dl>
                  )}
                  {pb.ratingBenefit ? (
                    <Extras
                      name={b.name}
                      benefit={pb}
                      editable={editStructure}
                      onChange={(patch) => setBenefit(b.code, patch)}
                    />
                  ) : null}
                  {amounts(b.name, slotsOf(b, doc))}
                  {b.notes ? <p className="text-xs text-muted">{b.notes}</p> : null}
                </>
              ) : null}
            </Item>
          );
        })}
      </section>
    );
  });

  const upgrades = editStructure
    ? catalogue.upgrades
    : catalogue.upgrades.filter((u) => doc.upgrades.some((x) => x.code === u.code));
  const upgradeItems = upgrades.map((u) => {
    const pu = doc.upgrades.find((x) => x.code === u.code);
    const slots = u.replacements.flatMap((r) => {
      const benefit = catalogue.benefits.find((b) => b.code === r.target.benefit)?.name;
      const role = `Replaces a limit of ${benefit ?? r.target.benefit}`;
      return [
        { ref: refKey(r.amount.variable), role },
        ...(r.amount.basis.kind === 'variable'
          ? [{ ref: refKey(r.amount.basis.variable), role: `${role}: basis` }]
          : []),
      ];
    });
    return (
      <Item
        key={u.code}
        ctx={ctx}
        path={`upgrades.${u.code}`}
        name={u.name}
        included={!!pu}
        onToggle={(on) =>
          update({
            upgrades: on
              ? [...doc.upgrades, { code: u.code, packaging: 'optional_upgrade' }]
              : doc.upgrades.filter((x) => x.code !== u.code),
          })
        }
        summary={pu ? <Badge tone="primary">{PACKAGING_LABELS[pu.packaging]}</Badge> : null}
      >
        {pu ? (
          <>
            {editStructure ? (
              <label className="block max-w-xs space-y-1 text-xs font-medium text-muted">
                Sold as
                <Select
                  aria-label={`${u.name}: how it is sold`}
                  value={pu.packaging}
                  onChange={(e) =>
                    update({
                      upgrades: doc.upgrades.map((x) =>
                        x.code === u.code
                          ? { ...x, packaging: e.target.value as (typeof PACKAGING)[number] }
                          : x,
                      ),
                    })
                  }
                >
                  {PACKAGING.map((p) => (
                    <option key={p} value={p}>
                      {PACKAGING_LABELS[p]}
                    </option>
                  ))}
                </Select>
              </label>
            ) : null}
            {amounts(u.name, slots)}
          </>
        ) : null}
      </Item>
    );
  });

  // Values no included benefit or upgrade shows above.
  const others = [...new Set([...ctx.required, ...Object.keys(doc.values)])].filter(
    (ref) => !claimed.has(ref) && !settingRefs.has(ref),
  );
  const canAdd = editable && kind !== 'account';
  const left = editStructure
    ? []
    : catalogue.benefits.filter((b) => !doc.benefits.some((x) => x.code === b.code));

  return (
    <div className="space-y-6">
      {!editStructure && !doc.benefits.length ? (
        <p className="text-sm text-muted">This version includes no benefits.</p>
      ) : null}
      {benefitGroups}
      {upgradeItems.length ? (
        <section aria-label="Upgrades" className="space-y-3">
          <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">Upgrades</h3>
          {upgradeItems}
        </section>
      ) : null}
      {left.length ? (
        <p className="text-sm text-muted">Not included: {left.map((b) => b.name).join(', ')}.</p>
      ) : null}
      {others.length || canAdd ? (
        <section aria-label="Other values" className="space-y-3">
          <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">Other values</h3>
          {others.length ? (
            <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {others.map((ref) => (
                <ValueField
                  key={ref}
                  ctx={ctx}
                  slot={{ ref, role: vars.get(ref)?.label ?? ref }}
                  context="Other values"
                  onRemove={
                    canAdd && !ctx.required.includes(ref)
                      ? () => {
                          const { [ref]: _drop, ...rest } = doc.values;
                          update({ values: rest });
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          ) : null}
          {canAdd ? (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Add a value for another variable"
                className="max-w-sm"
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
              >
                <option value="">Another form variable…</option>
                {variables
                  .filter(
                    (v) =>
                      !claimed.has(v.ref) && !others.includes(v.ref) && !settingRefs.has(v.ref),
                  )
                  .map((v) => (
                    <option key={v.ref} value={v.ref}>
                      {v.label}
                    </option>
                  ))}
              </Select>
              <Button
                variant="secondary"
                size="sm"
                disabled={!extra}
                onClick={() => {
                  update({ values: { ...doc.values, [extra]: null } });
                  setExtra('');
                }}
              >
                <Plus aria-hidden className="size-3.5" /> Add value
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

type Extra = Pick<PlanDocument['benefits'][number], 'waivedExclusions' | 'supplemental'>;

const codes = (text: string) =>
  text
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
const supplements = (text: string) =>
  codes(text).map((v) => {
    const [code = '', amount = ''] = v.split(':').map((x) => x.trim());
    return { code, amount };
  });
const written = (list: Extra['supplemental']) =>
  (list ?? []).map((s) => `${s.code}:${s.amount}`).join(', ');

/** What the benefit removes or adds beyond the filed cover; the rate manual prices each by its code. */
function Extras({
  name,
  benefit,
  editable,
  onChange,
}: {
  name: string;
  benefit: Extra;
  editable: boolean;
  onChange: (patch: Extra) => void;
}) {
  const removed = (benefit.waivedExclusions ?? []).join(', ');
  const added = written(benefit.supplemental);
  if (!editable)
    return removed || added ? (
      <dl className="grid gap-3 sm:grid-cols-2">
        <Fact term="Exclusions removed" value={removed || 'None'} />
        <Fact term="Supplemental benefits" value={added || 'None'} />
      </dl>
    ) : null;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <label className="space-y-1 text-xs font-medium text-muted">
        Exclusions removed (manual codes, comma separated)
        <Input
          aria-label={`${name}: exclusions removed`}
          className="font-mono"
          defaultValue={removed}
          onBlur={(e) => {
            const list = codes(e.target.value);
            onChange({ waivedExclusions: list.length ? list : undefined });
          }}
        />
      </label>
      <label className="space-y-1 text-xs font-medium text-muted">
        Supplemental benefits (code:amount, comma separated)
        <Input
          aria-label={`${name}: supplemental benefits`}
          className="font-mono"
          defaultValue={added}
          onBlur={(e) => {
            const list = supplements(e.target.value);
            onChange({ supplemental: list.length ? list : undefined });
          }}
        />
      </label>
    </div>
  );
}
