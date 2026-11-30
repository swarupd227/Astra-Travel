'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import { Calculator, Loader2 } from 'lucide-react';
import { COVERAGE_LEVEL_LABELS, RATING_INPUT_LABELS, type RatingInput } from '@astra/contracts';
import { Button } from '@/components/ui/button';
import { Field, FormMessage, Input, Select } from '@/components/ui/form';
import { Card } from '@/components/ui/primitives';
import { idle } from '@/lib/actions';
import { rateTrip, type RateState } from '../actions';
import type { ManualNeeds } from '../manual-needs';
import { Worksheet } from './worksheet';

export interface ManualChoice {
  id: string;
  label: string;
}

const levelLabel = (level: string) =>
  (COVERAGE_LEVEL_LABELS as Record<string, string>)[level] ?? level.replace(/_/g, ' ');
const bandHint = (bands: string[] | undefined) =>
  bands?.length
    ? `The manual’s bands start at ${bands.slice(0, 6).join(', ')}${bands.length > 6 ? ' …' : ''}.`
    : undefined;

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold text-fg">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/** A text field, offering the manual's own values when it lists them. */
function Text({
  name,
  label,
  hint,
  options,
  inputMode,
  required,
}: {
  name: string;
  label: string;
  hint?: string | undefined;
  options?: string[] | undefined;
  inputMode?: 'numeric' | 'decimal';
  required?: boolean;
}) {
  return (
    <Field label={label} hint={hint} required={required ?? false}>
      {(f) => (
        <>
          <Input
            id={f.id}
            name={name}
            inputMode={inputMode}
            required={required}
            aria-describedby={f.describedBy}
            list={options?.length ? `${f.id}-values` : undefined}
          />
          {options?.length ? (
            <datalist id={`${f.id}-values`}>
              {options.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          ) : null}
        </>
      )}
    </Field>
  );
}

function DateField({ name, label, required }: { name: string; label: string; required?: boolean }) {
  return (
    <Field label={label} required={required ?? false}>
      {(f) => <Input id={f.id} type="date" name={name} required={required} />}
    </Field>
  );
}

function Choice({
  name,
  label,
  hint,
  options,
  initial = '',
}: {
  name: string;
  label: string;
  hint?: string;
  options: [string, string][];
  initial?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      {(f) => (
        <Select id={f.id} name={name} defaultValue={initial} aria-describedby={f.describedBy}>
          {options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

/**
 * The parts of a chosen manual that are picked rather than typed: covered reasons, removed exclusions,
 * supplemental amounts and what the account does not collect. Sent in the same form the rating action reads.
 */
function Picks({ needs }: { needs: ManualNeeds }) {
  const [perils, setPerils] = useState<Record<string, string[]>>({});
  const [waived, setWaived] = useState<string[]>([]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [notCollected, setNotCollected] = useState<RatingInput[]>([]);
  const [showUncollected, setShowUncollected] = useState(false);
  const optional = (Object.keys(needs.inputs) as RatingInput[]).filter(
    (k) => needs.inputs[k]!.mayBeUncollected,
  );
  const toggle = <T,>(list: T[], item: T, on: boolean) =>
    on ? [...list, item] : list.filter((x) => x !== item);
  const chosen = Object.entries(perils).filter(([, levels]) => levels.length);

  return (
    <>
      <input
        type="hidden"
        name="perils"
        value={chosen.map(([p, levels]) => `${p}:${levels.join('|')}`).join(';')}
      />
      <input type="hidden" name="waivedExclusions" value={waived.join(';')} />
      <input
        type="hidden"
        name="supplemental"
        value={Object.entries(amounts)
          .filter(([, amount]) => amount.trim())
          .map(([code, amount]) => `${code}:${amount.trim()}`)
          .join(';')}
      />
      <input type="hidden" name="notCollected" value={notCollected.join(';')} />

      {needs.perils ? (
        <fieldset className="rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-fg">Covered reasons</legend>
          <p className="mb-2 text-xs text-muted">
            {chosen.length} of {needs.perils.length} chosen. This manual needs at least one.
          </p>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {needs.perils.map((p) => (
              <div key={p.peril} role="group" aria-label={`Reason ${p.peril}`}>
                <p className="text-sm font-medium text-fg">{p.peril}</p>
                <div className="flex flex-wrap gap-x-4">
                  {p.levels.map((level) => (
                    <label
                      key={level}
                      className="flex items-center gap-1.5 py-1 text-xs text-muted"
                    >
                      <input
                        type="checkbox"
                        checked={perils[p.peril]?.includes(level) ?? false}
                        onChange={(e) =>
                          setPerils((all) => ({
                            ...all,
                            [p.peril]: toggle(all[p.peril] ?? [], level, e.target.checked),
                          }))
                        }
                      />
                      {levelLabel(level)}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
      ) : null}

      {needs.waivers ? (
        <fieldset className="rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-fg">Exclusions removed</legend>
          <div className="flex flex-wrap gap-x-4">
            {needs.waivers.map((code) => (
              <label key={code} className="flex items-center gap-1.5 py-1 text-sm">
                <input
                  type="checkbox"
                  checked={waived.includes(code)}
                  onChange={(e) => setWaived((w) => toggle(w, code, e.target.checked))}
                />
                {code}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {needs.supplemental.length ? (
        <Group title="Supplemental benefits">
          {needs.supplemental.map((s) => (
            <Field
              key={s.code}
              label={`${s.name}: amount`}
              hint={`A flat charge from ${s.threshold}.`}
            >
              {(f) => (
                <Input
                  id={f.id}
                  inputMode="decimal"
                  aria-describedby={f.describedBy}
                  value={amounts[s.code] ?? ''}
                  onChange={(e) => setAmounts((a) => ({ ...a, [s.code]: e.target.value }))}
                />
              )}
            </Field>
          ))}
        </Group>
      ) : null}

      {optional.length ? (
        <div>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showUncollected}
            onClick={() => setShowUncollected((x) => !x)}
          >
            The account does not collect some of these
          </Button>
          {showUncollected ? (
            <div className="mt-1 rounded-xl border border-border p-3">
              <p className="mb-1 text-xs text-muted">
                Tick what is not collected; the manual’s factor for that case applies.
              </p>
              {optional.map((k) => (
                <label key={k} className="flex items-center gap-2 py-1 text-sm">
                  <input
                    type="checkbox"
                    checked={notCollected.includes(k)}
                    onChange={(e) => setNotCollected((n) => toggle(n, k, e.target.checked))}
                  />
                  {RATING_INPUT_LABELS[k]}
                </label>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export function RatingCalculator({
  choices,
  manuals,
  initial,
}: {
  choices: ManualChoice[];
  manuals: Record<string, ManualNeeds>;
  initial: string;
}) {
  const [state, action, pending] = useActionState<RateState, FormData>(rateTrip, idle);
  const [chosen, setChosen] = useState(initial);
  const [changed, setChanged] = useState(false);
  const needs = manuals[chosen] ?? null;
  const result = state.status === 'success' ? state.result : undefined;
  const answer = useRef<HTMLDivElement>(null);
  // Below the form on narrower screens, so a new price is brought into view.
  useEffect(() => {
    if (result && !window.matchMedia('(min-width: 80rem)').matches)
      answer.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [result]);
  const reads = (input: RatingInput) => !needs || !!needs.inputs[input];
  const options = (input: RatingInput) => needs?.inputs[input]?.options;
  const bands = (input: RatingInput) => bandHint(needs?.inputs[input]?.bands);

  // Submitted by hand, so the fields keep what was typed after each rating.
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!e.currentTarget.reportValidity()) return;
    const data = new FormData(e.currentTarget);
    setChanged(false);
    startTransition(() => action(data));
  }

  const asks =
    reads('businessSegment') ||
    reads('destinationRegion') ||
    reads('destinationScope') ||
    reads('productType') ||
    reads('lookbackDays');

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <Card className="min-w-0 p-5">
        <form
          onSubmit={submit}
          onChange={() => setChanged(true)}
          className="space-y-4"
          aria-label="Rate a trip"
          noValidate
        >
          <Field
            label="Manual"
            hint={
              needs
                ? `${needs.state} ${needs.benefit}, version ${needs.version}. Only what it reads is asked for.`
                : 'The published manual in effect on the rate date is used. Choose one to be asked only what it reads.'
            }
          >
            {(f) => (
              <Select
                id={f.id}
                name="manualId"
                value={chosen}
                onChange={(e) => setChosen(e.target.value)}
                aria-describedby={f.describedBy}
              >
                <option value="">Published manual in effect</option>
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {needs ? (
            <>
              <input type="hidden" name="state" value={needs.state} />
              <input type="hidden" name="benefit" value={needs.benefit} />
              <p className="text-xs">
                <Link
                  href={`/rating/manuals/${needs.id}`}
                  className="font-medium text-primary hover:underline"
                >
                  Open this manual’s tables
                </Link>
              </p>
            </>
          ) : null}

          <Group title="Trip">
            {needs ? null : (
              <>
                <Field label="State" required>
                  {(f) => (
                    <Input
                      id={f.id}
                      name="state"
                      required
                      maxLength={2}
                      className="uppercase"
                      defaultValue="DE"
                    />
                  )}
                </Field>
                <Field label="Benefit" required>
                  {(f) => (
                    <Input
                      id={f.id}
                      name="benefit"
                      required
                      className="uppercase"
                      defaultValue="TCAN"
                    />
                  )}
                </Field>
              </>
            )}
            <DateField name="rateDate" label="Rate date" required />
            <Text
              name="tripCost"
              label="Trip cost per traveller"
              inputMode="decimal"
              required
              hint={bands('tripCost')}
            />
            <DateField name="purchaseDate" label="Purchase date" required />
            <DateField name="departureDate" label="Departure date" required />
            <DateField name="returnDate" label="Return date" required />
            {reads('waiverPeriodDays') ? (
              <DateField name="initialDepositDate" label="Initial deposit date" />
            ) : null}
            {reads('penaltyDays') ? (
              <Text
                name="penaltyDays"
                label="Full-penalty point (days before departure)"
                inputMode="numeric"
                hint={bands('penaltyDays')}
              />
            ) : null}
          </Group>

          {reads('age') || reads('preExistingWaived') ? (
            <Group title="Traveller">
              {reads('age') ? (
                <Text name="age" label="Age" inputMode="numeric" hint={bands('age')} />
              ) : null}
              {reads('preExistingWaived') ? (
                <Choice
                  name="waived"
                  label="Pre-existing exclusion waived"
                  options={[
                    ['', 'Not given'],
                    ['yes', 'Yes'],
                    ['no', 'No'],
                  ]}
                />
              ) : null}
            </Group>
          ) : null}

          <Group title="Plan and account">
            <Choice
              name="packageType"
              label="Package type"
              initial="packaged"
              options={[
                ['packaged', 'Packaged'],
                ['optional', 'Optional or stand-alone'],
              ]}
            />
            {asks && reads('businessSegment') ? (
              <Text
                name="businessSegment"
                label="Business segment"
                options={options('businessSegment')}
              />
            ) : null}
            {reads('destinationRegion') ? (
              <Text
                name="destinationRegion"
                label="Destination region"
                options={options('destinationRegion')}
              />
            ) : null}
            {reads('destinationScope') ? (
              <Choice
                name="destinationScope"
                label="Domestic or international"
                options={[
                  ['', 'Not given'],
                  ['domestic', 'Domestic'],
                  ['international', 'International'],
                ]}
              />
            ) : null}
            {reads('lookbackDays') ? (
              <Text
                name="lookbackDays"
                label="Lookback period (days)"
                inputMode="numeric"
                hint={bands('lookbackDays')}
              />
            ) : null}
            {reads('productType') ? (
              <Text name="productType" label="Product type" options={options('productType')} />
            ) : null}
          </Group>

          {!needs || needs.cfar ? (
            <Group title="Cancel for any reason">
              <Text
                name="cfarPercent"
                label="CFAR reimbursement (%)"
                inputMode="numeric"
                hint="Filed range 25 to 100."
              />
              <Choice
                name="cfarBasis"
                label="CFAR basis"
                initial="trip"
                options={[
                  ['trip', 'Trip cost'],
                  ['air', 'Air cost'],
                ]}
              />
              <Text name="airCost" label="Air cost per traveller" inputMode="decimal" />
              <Choice
                name="cfarEligibility"
                label="CFAR eligibility decision"
                hint="From the cancel-for-any-reason rules."
                options={[
                  ['', 'Not given'],
                  ['passed', 'Passed'],
                  ['failed', 'Did not pass'],
                ]}
              />
            </Group>
          ) : null}
          {!needs || needs.interruption ? (
            <Group title="Trip interruption">
              <Text
                name="interruptionPercent"
                label="Trip Interruption limit (% of trip cost)"
                inputMode="numeric"
                hint="For example 150."
              />
            </Group>
          ) : null}

          {needs ? (
            <Picks key={needs.id} needs={needs} />
          ) : (
            <Group title="Reasons and extras">
              <Text
                name="perils"
                label="Covered perils"
                hint="PERIL:level|level; for example DEATH:self|family_member"
              />
              <Text
                name="waivedExclusions"
                label="Waived exclusions"
                hint="Codes, separated by ;"
              />
              <Text
                name="supplemental"
                label="Supplemental benefits"
                hint="code:amount; for example supplemental:500"
              />
              <Text
                name="notCollected"
                label="Not collected by the account"
                hint="Variables, separated by ;"
              />
            </Group>
          )}

          {state.status === 'error' ? (
            <div className="space-y-2">
              <FormMessage state={state} />
              {Object.keys(state.fieldErrors).length > 1 ? (
                <ul className="list-disc pl-5 text-xs text-danger">
                  {Object.entries(state.fieldErrors).map(([field, message]) => (
                    <li key={field}>{message}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <Button type="submit" disabled={pending}>
            {pending ? (
              <Loader2 aria-hidden className="size-4 animate-spin" />
            ) : (
              <Calculator aria-hidden className="size-4" />
            )}
            {pending ? 'Rating…' : 'Rate'}
          </Button>
        </form>
      </Card>

      <div ref={answer} className="min-w-0 scroll-mt-20" aria-live="polite">
        {result ? (
          <Worksheet result={result} changed={changed} />
        ) : (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong p-8 text-center">
            <Calculator aria-hidden className="mb-3 size-8 text-muted" />
            <p className="text-sm font-semibold text-fg">The price and how it was built</p>
            <p className="mt-1 max-w-sm text-sm text-muted">
              Every input, derived value, table, band, factor and formula step appears here, with
              its manual page.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
