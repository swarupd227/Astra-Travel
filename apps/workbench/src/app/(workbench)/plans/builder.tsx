'use client';

import { useActionState, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import clsx from 'clsx';
import { AlertTriangle, ArrowRight, CheckCircle2, Save, Undo2 } from 'lucide-react';
import type { CatalogueDocument, PlanDocument, PlanProblem } from '@astra/contracts';
import { requiredValues } from '@astra/plans/required';
import { Button } from '@/components/ui/button';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { Card, Notice } from '@/components/ui/primitives';
import { saveVersion, type SaveState } from './actions';
import { BenefitsSection } from './builder-benefits';
import { ReasonsSection } from './builder-reasons';
import {
  SECTIONS,
  sectionOf,
  type BuilderContext,
  type Kind,
  type SectionId,
} from './builder-shared';
import { ConditionsSection, DatesSection } from './builder-terms';
import { isEmpty, type BuilderVariable } from './builder-value';

export type { BuilderVariable } from './builder-value';

const idle: SaveState = { status: 'idle' };
const SHOWN_PROBLEMS = 5;

/** The same text for the same content, whatever order the keys are in. */
const snapshot = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function PlanBuilder({
  versionId,
  kind,
  initial,
  effectiveFrom,
  catalogue,
  variables,
  bounds: parentBounds,
  problems: initialProblems,
  draft,
  editable,
  panel,
}: {
  versionId: string;
  kind: Kind;
  initial: PlanDocument;
  effectiveFrom: string;
  catalogue: CatalogueDocument;
  variables: BuilderVariable[];
  bounds: PlanDocument['bounds'];
  problems: PlanProblem[];
  draft: boolean;
  editable: boolean;
  /** Approval or publication: what happens to this version next. */
  panel: React.ReactNode;
}) {
  const [doc, setDoc] = useState<PlanDocument>(initial);
  const [from, setFrom] = useState(effectiveFrom);
  const [section, setSection] = useState<SectionId>('benefits');
  const [allProblemsShown, setAllProblemsShown] = useState(false);
  const [state, action] = useActionState(saveVersion, idle);
  const vars = useMemo(() => new Map(variables.map((v) => [v.ref, v])), [variables]);

  // What was last saved, to say whether anything on screen is not yet saved.
  const [saved, setSaved] = useState(() => snapshot([initial, effectiveFrom]));
  const [sent, setSent] = useState(saved);
  const [answered, setAnswered] = useState(state);
  if (answered !== state) {
    setAnswered(state);
    if (state.status === 'success') setSaved(sent);
  }
  const current = snapshot([doc, from]);
  const dirty = editable && current !== saved;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // A refused save (a value outside what is filed or allowed) says why; nothing was stored.
  const refusals: PlanProblem[] =
    state.status === 'error'
      ? Object.entries(state.fieldErrors).map(([path, message]) => ({ path, message }))
      : [];
  const refused = refusals.length > 0;
  const allProblems = refused
    ? refusals
    : state.status === 'success' && state.saved
      ? state.saved.problems
      : initialProblems;
  const required = requiredValues(doc, catalogue);

  const ctx: BuilderContext = {
    doc,
    kind,
    catalogue,
    variables,
    vars,
    parentBounds,
    problems: allProblems,
    editable,
    structureLocked: !editable || kind === 'account',
    required,
    update: (patch) => setDoc((d) => ({ ...d, ...patch })),
  };

  const emptyValues = required.filter((ref) => {
    const setting = doc.settings.find((s) => `${s.variable.source}:${s.variable.key}` === ref);
    return isEmpty(setting ? setting.value : doc.values[ref]);
  }).length;
  const summaries: Record<SectionId, string> = {
    benefits: `${doc.benefits.length} of ${catalogue.benefits.length} included`,
    reasons: `${doc.coveredReasons.length} of ${catalogue.coveredReasons.length} covered`,
    conditions: doc.settings.length ? `${doc.settings.length} set` : 'None set',
    dates: Object.keys(doc.timing).length ? `${Object.keys(doc.timing).length} set` : 'None set',
  };

  function goTo(path: string) {
    setSection(sectionOf(path));
    // After the section is on screen.
    window.setTimeout(() => {
      const parts = path.split('.');
      let target: HTMLElement | null = null;
      while (!target && parts.length) {
        target = document.querySelector(`[data-path="${CSS.escape(parts.join('.'))}"]`);
        parts.pop();
      }
      target ??= document.getElementById(`panel-${sectionOf(path)}`);
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
    }, 50);
  }

  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = SECTIONS.findIndex((s) => s.id === section);
    const next = SECTIONS[(i + step + SECTIONS.length) % SECTIONS.length]!.id;
    setSection(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  const listed = allProblemsShown ? allProblems : allProblems.slice(0, SHOWN_PROBLEMS);

  // Placed beside both columns on wide screens. On a narrow one it follows the page's own order: after the
  // editor for the person building the draft, before it for everyone else.
  const approval = (
    <Card className="min-w-0 p-5 xl:col-start-2 xl:row-span-2 xl:row-start-1">{panel}</Card>
  );

  return (
    // Fields scroll clear of the save bar when they take focus.
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem] xl:grid-rows-[auto_1fr] [&_input]:scroll-mb-28 [&_select]:scroll-mb-28">
      <Card className="min-w-0 p-5 xl:col-start-1 xl:row-start-1">
        {draft ? (
          <>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-fg">
              {allProblems.length ? (
                <AlertTriangle
                  aria-hidden
                  className={clsx('size-4', refused ? 'text-danger' : 'text-warning')}
                />
              ) : doc.benefits.length ? (
                <CheckCircle2 aria-hidden className="size-4 text-success" />
              ) : null}
              {refused
                ? `Not saved: ${count(refusals.length, 'thing')} to correct`
                : allProblems.length
                  ? `${count(allProblems.length, 'thing')} to finish before approval`
                  : doc.benefits.length
                    ? 'Nothing left to finish in the saved draft'
                    : 'No benefits chosen yet'}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {refused
                ? 'Correct what is listed, then save again.'
                : dirty
                  ? 'You have unsaved changes. Save to check them.'
                  : editable && !doc.benefits.length
                    ? 'Tick the benefits this plan includes. Their amounts appear underneath.'
                    : 'Every save checks the draft against the filed ranges.'}
              {editable && emptyValues ? ` ${count(emptyValues, 'amount')} still empty.` : ''}
            </p>
            {allProblems.length ? (
              <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
                {listed.map((p, i) => (
                  <li key={`${p.path}-${i}`}>
                    <button
                      type="button"
                      onClick={() => goTo(p.path)}
                      className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-muted"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm break-words text-fg">{p.message}</span>
                        <span className="block text-xs text-muted">
                          {SECTIONS.find((s) => s.id === sectionOf(p.path))!.label}
                        </span>
                      </span>
                      <ArrowRight aria-hidden className="size-4 shrink-0 text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {allProblems.length > SHOWN_PROBLEMS ? (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2"
                onClick={() => setAllProblemsShown((x) => !x)}
              >
                {allProblemsShown ? 'Show fewer' : `Show all ${allProblems.length}`}
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <h2 className="text-[15px] font-semibold text-fg">What this version covers</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              {[
                ['Benefits', doc.benefits.length],
                ['Upgrades', doc.upgrades.length],
                ['Covered reasons', doc.coveredReasons.length],
                ['Conditions', doc.settings.length],
              ].map(([term, n]) => (
                <div key={term} className="rounded-xl border border-border px-4 py-3">
                  <dt className="text-xs text-muted">{term}</dt>
                  <dd className="text-2xl font-semibold text-fg tabular-nums">{n}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </Card>
      {editable ? null : approval}

      <div className="min-w-0 space-y-6 xl:col-start-1 xl:row-start-2">
        {kind === 'account' ? (
          <Notice tone="neutral" title="Account plan">
            Benefits, covered reasons and settings come from the state plan. Only the values the
            base plan leaves open can change, within its bounds.
          </Notice>
        ) : null}

        <div>
          <div
            role="tablist"
            aria-label="Parts of the plan"
            onKeyDown={onTabKey}
            className="grid grid-cols-2 gap-2 lg:grid-cols-4"
          >
            {SECTIONS.map((s) => {
              const selected = s.id === section;
              const n = allProblems.filter((p) => sectionOf(p.path) === s.id).length;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  id={`tab-${s.id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${s.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setSection(s.id)}
                  className={clsx(
                    'min-w-0 rounded-xl border px-4 py-3 text-left transition-colors',
                    selected
                      ? 'border-primary bg-surface shadow-card'
                      : 'border-border bg-transparent hover:bg-surface',
                  )}
                >
                  <span
                    className={clsx(
                      'block text-sm font-semibold',
                      selected ? 'text-primary' : 'text-fg',
                    )}
                  >
                    {s.label}
                  </span>
                  <span className="block text-xs text-muted">{summaries[s.id]}</span>
                  {n ? (
                    <span className="block text-xs font-medium text-danger">{n} to finish</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {SECTIONS.map((s) => (
            <div
              key={s.id}
              role="tabpanel"
              id={`panel-${s.id}`}
              aria-labelledby={`tab-${s.id}`}
              hidden={s.id !== section}
              className="pt-5"
            >
              <h2 className="sr-only">{s.label}</h2>
              {s.id === 'benefits' ? <BenefitsSection ctx={ctx} /> : null}
              {s.id === 'reasons' ? <ReasonsSection ctx={ctx} /> : null}
              {s.id === 'conditions' ? <ConditionsSection ctx={ctx} /> : null}
              {s.id === 'dates' ? <DatesSection ctx={ctx} from={from} onFrom={setFrom} /> : null}
            </div>
          ))}
        </div>

        {editable ? (
          // The form holds only what is sent, so submitting never resets the fields above.
          <form
            action={action}
            onSubmit={() => setSent(current)}
            className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong bg-surface px-4 py-3 shadow-overlay"
          >
            <input type="hidden" name="versionId" value={versionId} />
            <input type="hidden" name="document" value={JSON.stringify(doc)} />
            <input type="hidden" name="effectiveFrom" value={from} />
            <div className="min-w-0">
              {dirty && state.status !== 'error' ? (
                <p className="text-sm font-medium text-warning">Unsaved changes</p>
              ) : state.status === 'idle' ? (
                <p className="text-sm text-muted">All changes are saved.</p>
              ) : (
                <FormMessage state={state} />
              )}
            </div>
            <div className="flex items-center gap-2">
              {dirty ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    const [d, f] = JSON.parse(saved) as [PlanDocument, string];
                    setDoc(d);
                    setFrom(f);
                  }}
                >
                  <Undo2 aria-hidden className="size-4" /> Undo changes
                </Button>
              ) : null}
              <SubmitButton pendingLabel="Checking and saving…">
                <Save aria-hidden className="size-4" /> Save draft
              </SubmitButton>
            </div>
          </form>
        ) : null}
      </div>
      {editable ? approval : null}
    </div>
  );
}
