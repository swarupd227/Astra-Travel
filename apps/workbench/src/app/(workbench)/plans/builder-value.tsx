'use client';

import { AlertTriangle } from 'lucide-react';
import type { PlanDocument, PlanProblem, PlanValue } from '@astra/contracts';
import { Input, Select } from '@/components/ui/form';

export interface BuilderVariable {
  ref: string;
  label: string;
  type: string;
  constraints: Record<string, unknown>;
}

export type Bounds = PlanDocument['bounds'];

/** An amount with its unit, as the filed form would write it. */
function amount(n: unknown, unit: unknown) {
  if (unit === 'usd') return `$${Number(n).toLocaleString('en-US')}`;
  return unit ? `${String(n)} ${String(unit)}` : String(n);
}

/** The filed range or options of a variable, in words. */
export function filedRange(v: BuilderVariable): string {
  const c = v.constraints;
  const unit = c.unit === 'usd' ? '' : c.unit ? ` ${String(c.unit)}` : '';
  const money = (n: unknown) =>
    c.unit === 'usd' ? `$${Number(n).toLocaleString('en-US')}` : String(n);
  switch (v.type) {
    case 'numeric_range':
    case 'time_period':
      return `Filed range ${money(c.min)} to ${money(c.max)}${unit}`;
    case 'percentage_range':
      return `Filed range ${String(c.min)}% to ${String(c.max)}%`;
    case 'limit_basis':
    case 'wording_choice':
      return `Filed options: ${((c.options as string[]) ?? []).join(' · ')}`;
    case 'optional_benefit':
      return 'Included or not';
    default:
      return c.source === 'dataset' ? 'Filled from reference data' : 'Free text as filed';
  }
}

export const isEmpty = (value: PlanValue | undefined) =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);

/** A value as a person reads it, for versions that cannot change. */
export function valueText(v: BuilderVariable | undefined, value: PlanValue | undefined): string {
  if (isEmpty(value)) return 'Not set';
  if (typeof value === 'boolean') return value ? 'Included' : 'Not included';
  if (typeof value === 'number') return amount(value, v?.constraints.unit);
  if (Array.isArray(value)) return value.join(' · ');
  if (typeof value === 'object' && value)
    return `${value.percent}%${value.basis ? ` ${value.basis}` : ''}`;
  return String(value);
}

/** True when a number is outside the filed range, so the person hears about it while typing. */
export function outsideRange(v: BuilderVariable, value: PlanValue | undefined): boolean {
  const n =
    typeof value === 'number'
      ? value
      : value && typeof value === 'object' && !Array.isArray(value)
        ? value.percent
        : null;
  if (n === null) return false;
  const { min, max } = v.constraints as { min?: number; max?: number };
  return (min !== undefined && n < min) || (max !== undefined && n > max);
}

export function ValueInput({
  v,
  value,
  onChange,
  disabled,
  label,
}: {
  v: BuilderVariable;
  value: PlanValue | undefined;
  onChange: (value: PlanValue) => void;
  disabled: boolean;
  label: string;
}) {
  const c = v.constraints;
  const options = (c.options as string[]) ?? [];
  switch (v.type) {
    case 'numeric_range':
    case 'time_period':
      return (
        <div className="flex items-center gap-2">
          {c.unit === 'usd' ? (
            <span aria-hidden className="text-sm text-muted">
              $
            </span>
          ) : null}
          <Input
            type="number"
            aria-label={label}
            disabled={disabled}
            value={typeof value === 'number' ? value : ''}
            min={c.min as number}
            max={c.max as number}
            onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          />
          {c.unit && c.unit !== 'usd' ? (
            <span aria-hidden className="text-sm text-muted">
              {String(c.unit)}
            </span>
          ) : null}
        </div>
      );
    case 'percentage_range': {
      const pv = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
      const bases = (c.bases as string[]) ?? [];
      return (
        <div className="flex gap-2">
          <Input
            type="number"
            aria-label={`${label} (%)`}
            disabled={disabled}
            value={pv ? pv.percent : ''}
            onChange={(e) =>
              onChange(
                e.target.value === ''
                  ? null
                  : { percent: Number(e.target.value), ...(pv?.basis ? { basis: pv.basis } : {}) },
              )
            }
          />
          {bases.length ? (
            <Select
              aria-label={`${label} basis`}
              disabled={disabled}
              value={pv?.basis ?? ''}
              onChange={(e) => onChange({ percent: pv?.percent ?? 0, basis: e.target.value })}
            >
              <option value="">Basis…</option>
              {bases.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </Select>
          ) : null}
        </div>
      );
    }
    case 'limit_basis':
      return (
        <Select
          aria-label={label}
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">Choose…</option>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </Select>
      );
    case 'wording_choice': {
      const chosen = Array.isArray(value) ? value : [];
      if (!c.multiple) {
        return (
          <Select
            aria-label={label}
            disabled={disabled}
            value={chosen[0] ?? ''}
            onChange={(e) => onChange(e.target.value ? [e.target.value] : null)}
          >
            <option value="">Choose the filed wording…</option>
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        );
      }
      return (
        <fieldset className="space-y-1" aria-label={label}>
          {options.map((o) => (
            <label key={o} className="flex items-start gap-2 py-0.5 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                disabled={disabled}
                checked={chosen.includes(o)}
                onChange={(e) =>
                  onChange(e.target.checked ? [...chosen, o] : chosen.filter((x) => x !== o))
                }
              />
              {o}
            </label>
          ))}
        </fieldset>
      );
    }
    case 'optional_benefit':
      return (
        <Select
          aria-label={label}
          disabled={disabled}
          value={value === true ? 'yes' : value === false ? 'no' : ''}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value === 'yes')}
        >
          <option value="">Choose…</option>
          <option value="yes">Included</option>
          <option value="no">Not included</option>
        </Select>
      );
    default:
      return c.source === 'dataset' ? (
        <p className="text-sm text-muted">
          Filled from reference data when documents are produced.
        </p>
      ) : (
        <Input
          aria-label={label}
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
        />
      );
  }
}

export function ProblemText({ problems, path }: { problems: PlanProblem[]; path: string }) {
  const mine = problems.filter((p) => p.path === path || p.path.startsWith(`${path}.`));
  if (!mine.length) return null;
  return (
    <ul className="mt-1 space-y-0.5">
      {mine.map((p, i) => (
        <li key={i} className="flex gap-1 text-xs font-medium text-danger">
          <AlertTriangle aria-hidden className="mt-0.5 size-3 shrink-0" />
          {p.message}
        </li>
      ))}
    </ul>
  );
}

/** On a base plan: whether account plans may change a value, and within what. */
export function BoundEditor({
  v,
  bound,
  disabled,
  onChange,
}: {
  v: BuilderVariable;
  bound: Bounds[string] | undefined;
  disabled: boolean;
  onChange: (b: Bounds[string] | null) => void;
}) {
  const options = (v.constraints.options as string[]) ?? [];
  return (
    <div>
      <label className="flex items-center gap-2 py-1 text-xs text-muted">
        <input
          type="checkbox"
          disabled={disabled}
          checked={!!bound}
          onChange={(e) =>
            onChange(
              e.target.checked
                ? v.type === 'limit_basis'
                  ? { options }
                  : { min: v.constraints.min as number, max: v.constraints.max as number }
                : null,
            )
          }
        />
        Account plans may change this
      </label>
      {bound && v.type !== 'limit_basis' ? (
        <div className="mt-1 flex items-center gap-2">
          <Input
            type="number"
            aria-label={`${v.label}: lowest for account plans`}
            className="h-8 text-xs"
            disabled={disabled}
            value={bound.min ?? ''}
            onChange={(e) =>
              onChange({
                ...bound,
                min: e.target.value === '' ? undefined : Number(e.target.value),
              })
            }
          />
          <span className="text-xs text-muted">to</span>
          <Input
            type="number"
            aria-label={`${v.label}: highest for account plans`}
            className="h-8 text-xs"
            disabled={disabled}
            value={bound.max ?? ''}
            onChange={(e) =>
              onChange({
                ...bound,
                max: e.target.value === '' ? undefined : Number(e.target.value),
              })
            }
          />
        </div>
      ) : null}
      {bound && v.type === 'limit_basis' ? (
        <div className="mt-1 flex flex-wrap gap-3">
          {options.map((o) => (
            <label key={o} className="flex items-center gap-1.5 py-0.5 text-xs">
              <input
                type="checkbox"
                disabled={disabled}
                checked={bound.options?.includes(o) ?? false}
                onChange={(e) =>
                  onChange({
                    ...bound,
                    options: e.target.checked
                      ? [...(bound.options ?? []), o]
                      : (bound.options ?? []).filter((x) => x !== o),
                  })
                }
              />
              {o}
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}
