'use client';

import clsx from 'clsx';
import { COVERAGE_LEVEL_LABELS } from '@astra/contracts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';
import type { BuilderContext } from './builder-shared';
import { ProblemText } from './builder-value';

export function ReasonsSection({ ctx }: { ctx: BuilderContext }) {
  const { doc, catalogue, editable, structureLocked, problems, update } = ctx;
  const edit = editable && !structureLocked;
  const included = (code: string) => doc.coveredReasons.find((x) => x.code === code);
  const categories = [...new Set(catalogue.coveredReasons.map((r) => r.category))];
  const upgradeName = (code: string) =>
    catalogue.upgrades.find((u) => u.code === code)?.name ?? code;

  if (!categories.length)
    return <p className="text-sm text-muted">The catalogue has no covered reasons.</p>;

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Why a trip may be cancelled or interrupted, and who each reason covers. Together they make
        the peril package used in rating.
      </p>
      {categories.map((category) => {
        const all = catalogue.coveredReasons.filter((r) => r.category === category);
        const shown = edit ? all : all.filter((r) => included(r.code));
        if (!shown.length) return null;
        const missing = all.filter((r) => !included(r.code));
        return (
          <section key={category} aria-label={category} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
                {category}
              </h3>
              {edit && missing.length > 1 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Include all reasons in ${category}`}
                  onClick={() =>
                    update({
                      coveredReasons: [
                        ...doc.coveredReasons,
                        ...missing.map((r) => ({ code: r.code, levels: [...r.coverageLevels] })),
                      ],
                    })
                  }
                >
                  Include all
                </Button>
              ) : null}
            </div>
            {shown.map((r) => {
              const pr = included(r.code);
              const name = (
                <span>
                  {r.text}
                  {r.upgrade ? (
                    <span className="ml-2">
                      <Badge tone="neutral">With {upgradeName(r.upgrade)}</Badge>
                    </span>
                  ) : null}
                </span>
              );
              return (
                <div
                  key={r.code}
                  data-path={`coveredReasons.${r.code}`}
                  className={clsx(
                    'rounded-xl border px-4 py-2',
                    pr ? 'border-border-strong bg-surface shadow-card' : 'border-border',
                  )}
                >
                  {edit ? (
                    <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-fg">
                      <input
                        type="checkbox"
                        className="size-4 shrink-0"
                        checked={!!pr}
                        onChange={(e) =>
                          update({
                            coveredReasons: e.target.checked
                              ? [
                                  ...doc.coveredReasons,
                                  { code: r.code, levels: [...r.coverageLevels] },
                                ]
                              : doc.coveredReasons.filter((x) => x.code !== r.code),
                          })
                        }
                      />
                      {name}
                    </label>
                  ) : (
                    <p className="py-1.5 text-sm text-fg">{name}</p>
                  )}
                  {pr ? (
                    <div
                      className="flex flex-wrap gap-2 pb-1.5"
                      role="group"
                      aria-label={`${r.text}: who is covered`}
                    >
                      {r.coverageLevels.map((l) =>
                        edit ? (
                          <label
                            key={l}
                            className={clsx(
                              'flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs',
                              pr.levels.includes(l)
                                ? 'border-primary/40 bg-primary-soft text-fg'
                                : 'border-border text-muted',
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={pr.levels.includes(l)}
                              onChange={(e) =>
                                update({
                                  coveredReasons: doc.coveredReasons.map((x) =>
                                    x.code === r.code
                                      ? {
                                          ...x,
                                          levels: e.target.checked
                                            ? [...x.levels, l]
                                            : x.levels.filter((y) => y !== l),
                                        }
                                      : x,
                                  ),
                                })
                              }
                            />
                            {COVERAGE_LEVEL_LABELS[l]}
                          </label>
                        ) : pr.levels.includes(l) ? (
                          <Badge key={l} tone="neutral">
                            {COVERAGE_LEVEL_LABELS[l]}
                          </Badge>
                        ) : null,
                      )}
                    </div>
                  ) : null}
                  <ProblemText problems={problems} path={`coveredReasons.${r.code}`} />
                </div>
              );
            })}
          </section>
        );
      })}
      {!edit && !doc.coveredReasons.length ? (
        <p className="text-sm text-muted">This version covers no reasons.</p>
      ) : null}
    </div>
  );
}
