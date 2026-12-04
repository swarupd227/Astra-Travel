import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Calculator, CheckCircle2, CircleDashed } from 'lucide-react';
import type { ManualDocument, ParityRun, RateManual } from '@astra/contracts';
import { getAgents } from '@/lib/agent-data';
import { api, ApiProblem, getMe } from '@/lib/api';
import { sentenceCase } from '@/lib/format';
import { nameOf, peopleNames } from '@/lib/people';
import { AccessDenied } from '@/components/access-denied';
import { AgentMark } from '@/components/copilot/agent-mark';
import { ErrorPanel, load } from '@/components/error-panel';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink } from '@/components/ui/button';
import { Badge, Card, CardHeader, Notice, PageHeader } from '@/components/ui/primitives';
import { Synthetic } from '@/components/synthetic';
import { Table, TD, TH, THead, TR } from '@/components/ui/table';
import { LocalTime } from '@/components/ui/time';
import { ApproveManualForm, ParityForms, PublishManualForm } from '../../rating-forms';
import { AgentProposals } from '../../../proposals/agent-proposals';
import { ManualTables } from './tables';

export const metadata = { title: 'Rate manual' };

type Readiness = { ready: boolean; checks: { check: string; passed: boolean; detail: string }[] };
const CHECK_LABELS: Record<string, string> = {
  not_illustrative: 'Filed values, not estimated loadings',
  approved: 'Approved by a second rating analyst',
  filed: 'Approved filing in effect in the state',
  parity: 'Every parity case matches to the cent',
};
const PARITY_AGENT = 'AG-03';
const EXPOSURE = {
  per_100_trip_cost: 'trip cost',
  per_100_cfar_insured_cost: 'cancel-for-any-reason insured amount',
  per_100_interruption_limit: 'trip interruption limit',
} as const;

/** The manual's formula as the engine applies it, one step at a time. */
function stepsOf(d: ManualDocument) {
  const name = (id: string) => d.tables.find((t) => t.id === id)?.name ?? id;
  return [
    { sign: '', text: `Base loss cost ${d.baseLossCost} per $100 of ${EXPOSURE[d.exposure.kind]}` },
    {
      sign: '×',
      text: `${name(d.exposure.table)}, per $100`,
      tables: [d.exposure.table],
    },
    ...d.variables.map((v) => ({ sign: '×', text: v.label, tables: v.tables })),
    ...(d.perilPackage
      ? [
          {
            sign: '×',
            text: 'Peril package: covered reasons added up',
            tables: [d.perilPackage.table],
          },
        ]
      : []),
    ...(d.exclusionWaivers
      ? [
          {
            sign: '×',
            text: `Removal of exclusions, at most ${d.exclusionWaivers.maxCombined}`,
            tables: [d.exclusionWaivers.table],
          },
        ]
      : []),
    ...(d.supplemental.length
      ? [{ sign: '+', text: `Supplemental: ${d.supplemental.map((s) => s.name).join(', ')}` }]
      : []),
    {
      sign: '×',
      text: d.conversion.lossCostMultiplier
        ? `Loss cost multiplier ${d.conversion.lossCostMultiplier}`
        : 'Multiplier not filed',
    },
    {
      sign: '=',
      text: `Rounded to ${d.conversion.roundTo} places${
        d.conversion.minimumPremium ? `, at least ${d.conversion.minimumPremium}` : ''
      }`,
    },
  ] as { sign: string; text: string; tables?: string[] }[];
}

export default async function ManualPage({
  params,
  searchParams,
}: {
  params: Promise<{ manualId: string }>;
  searchParams: Promise<{ loaded?: string; done?: string; asked?: string }>;
}) {
  const me = (await getMe())!;
  if (!me.permissions.includes('rating:read')) return <AccessDenied permission="rating:read" />;
  const { manualId } = await params;
  const { loaded, done, asked } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(manualId)) notFound();
  const [manual, readiness, cases, run] = await Promise.all([
    load(() => api<RateManual>(`/v1/rate-manuals/${manualId}`)),
    load(() => api<Readiness>(`/v1/rate-manuals/${manualId}/readiness`)),
    load(() =>
      api<{
        items: {
          id: string;
          name: string;
          source: string;
          expectedAmount: string;
          factors: number;
        }[];
      }>(`/v1/rate-manuals/${manualId}/parity-cases`),
    ),
    load(() => api<ParityRun>(`/v1/rate-manuals/${manualId}/parity-runs/latest`)),
  ]);
  if (manual.error instanceof ApiProblem && manual.error.problem.code === 'not_found') notFound();
  if (manual.error) return <ErrorPanel error={manual.error} />;
  const m = manual.data;
  const d = m.document;
  const names = await peopleNames([m.createdBy, m.approvedBy, m.publishedBy]);
  const canApprove = me.permissions.includes('rating:approve');
  const canManage = me.permissions.includes('rating:manage');
  const differs = !!run.data && run.data.passed < run.data.total;
  const agent = differs ? null : (await getAgents())?.find((a) => a.id === PARITY_AGENT);
  const agentLive = agent?.status === 'active' && !!agent.liveVersion;
  const toDo = readiness.data?.checks.filter((c) => !c.passed).length ?? 0;
  const caseCount = cases.data?.items.length ?? 0;

  return (
    <>
      <BackLink href="/rating/manuals">Rate manuals</BackLink>
      <PageHeader
        eyebrow={`${m.state} · ${m.benefit}`}
        title={`${m.code}, version ${m.version}`}
        description={`Effective from ${m.effectiveFrom}${m.effectiveTo ? ` to ${m.effectiveTo}` : ''}. Source: ${m.source}`}
        actions={
          <>
            {m.illustrative ? <Badge tone="danger">Illustrative</Badge> : null}
            <Synthetic when={m.synthetic} />
            <Badge tone={m.status === 'published' ? 'success' : 'primary'}>
              {sentenceCase(m.status)}
            </Badge>
            {m.status !== 'withdrawn' ? (
              <ButtonLink href={`/rating/calculator?manual=${m.id}`}>
                <Calculator aria-hidden className="size-4" /> Try in calculator
              </ButtonLink>
            ) : null}
          </>
        }
      />
      <div className="mb-6 space-y-3 empty:hidden">
        {loaded ? (
          <Notice tone="success" title="Manual loaded">
            It is a draft. A second rating analyst checks the tables against the manual pages and
            approves it.
          </Notice>
        ) : null}
        {done ? (
          <Notice tone="success" title={`Manual ${done}`}>
            {done === 'published'
              ? 'It is used for rating from its effective date.'
              : 'It can be published once it is filed and passes parity.'}
          </Notice>
        ) : null}
        {d.conversion.lossCostMultiplier === null ? (
          <Notice tone="warning" title="No loss cost multiplier">
            Results from this manual are loss costs, not premiums, until Assurant provides the
            multiplier.
          </Notice>
        ) : null}
      </div>

      <div className="mb-6 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={m.status === 'published' ? 'Publication' : 'Ready to publish?'}
            description={
              m.status === 'published'
                ? 'This version prices quotes from its effective date.'
                : toDo
                  ? `${toDo} check${toDo === 1 ? '' : 's'} still to pass.`
                  : 'Every check passes.'
            }
          />
          <div className="space-y-4 p-5">
            {readiness.data ? (
              <ul className="space-y-3">
                {readiness.data.checks.map((c) => (
                  <li key={c.check} className="flex gap-2 text-sm">
                    {c.passed ? (
                      <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                    ) : (
                      <CircleDashed aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
                    )}
                    <span className="min-w-0">
                      <span className="font-medium text-fg">{CHECK_LABELS[c.check]}</span>
                      <span className="sr-only">{c.passed ? ': done' : ': not yet'}</span>
                      <span className="block break-words text-muted">{c.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {m.status === 'draft' && canApprove ? (
              m.createdBy === me.subject ? (
                <Notice tone="neutral">
                  You loaded this manual, so another rating analyst must approve it.
                </Notice>
              ) : (
                <ApproveManualForm manualId={m.id} />
              )
            ) : null}
            {m.status === 'approved' && canApprove ? (
              <PublishManualForm manualId={m.id} ready={!!readiness.data?.ready} />
            ) : null}
            <dl className="space-y-2 border-t border-border pt-4 text-sm">
              {[
                ['Loaded by', nameOf(names, m.createdBy)],
                ['Loaded', <LocalTime key="at" iso={m.createdAt} />],
                ['Approved by', nameOf(names, m.approvedBy)],
                ['Published by', nameOf(names, m.publishedBy)],
              ].map(([term, value]) => (
                <div key={String(term)} className="flex justify-between gap-3">
                  <dt className="shrink-0 text-muted">{term}</dt>
                  <dd className="min-w-0 text-right break-words text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="How a price is built"
            description="The order the engine works in. Each step links to its table."
          />
          <ol className="space-y-2 p-5">
            {stepsOf(d).map((s, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span
                  aria-hidden
                  className="flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-muted font-mono text-xs text-muted"
                >
                  {s.sign || '1'}
                </span>
                <span className="min-w-0 pt-0.5">
                  <span className="text-fg">{s.text}</span>
                  {s.tables ? (
                    <span className="ml-2 text-xs text-muted">
                      {s.tables.map((id, k) => (
                        <span key={id}>
                          {k ? ' or ' : ''}
                          <a
                            href={`#table-${id}`}
                            className="font-mono text-primary hover:underline"
                          >
                            {id}
                          </a>
                        </span>
                      ))}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
          {d.minimumTripCost ? (
            <p className="border-t border-border px-5 py-3 text-sm text-muted">
              Trip costs from {d.minimumTripCost.from} to {d.minimumTripCost.to} rate as{' '}
              {d.minimumTripCost.ratesAs}.
            </p>
          ) : null}
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader
          title="Parity"
          description="Worked examples from the filed manual and Assurant’s workbooks. Every one must match to the cent."
        />
        {run.data ? (
          <>
            <div className="space-y-2 px-5 py-4">
              <p className="text-sm">
                Last run <LocalTime iso={run.data.ranAt} />: <strong>{run.data.passed}</strong> of{' '}
                {run.data.total} cases match.
              </p>
              <div aria-hidden className="h-2 overflow-hidden rounded-full bg-danger-soft">
                <div
                  className="h-full rounded-full bg-success"
                  style={{ width: `${(run.data.passed / Math.max(run.data.total, 1)) * 100}%` }}
                />
              </div>
            </div>
            <Table caption="Parity results">
              <THead>
                <tr>
                  <TH>Case</TH>
                  <TH className="text-right">Expected</TH>
                  <TH className="text-right">Engine</TH>
                  <TH>Differences</TH>
                </tr>
              </THead>
              <tbody>
                {[...run.data.results]
                  .sort((a, b) => Number(a.passed) - Number(b.passed))
                  .map((r) => (
                    <TR key={r.caseId}>
                      <TD>
                        {r.passed ? (
                          <Badge tone="success">Match</Badge>
                        ) : (
                          <Badge tone="danger">Differs</Badge>
                        )}{' '}
                        {r.name}
                      </TD>
                      <TD className="text-right font-mono text-xs">{r.expectedAmount}</TD>
                      <TD className="text-right font-mono text-xs">{r.actualAmount ?? '—'}</TD>
                      <TD className="text-xs text-muted">
                        {r.error ??
                          (r.factorDifferences.length
                            ? r.factorDifferences
                                .map(
                                  (f) =>
                                    `${f.step}: expected ${f.expected}, engine ${f.actual ?? 'none'}`,
                                )
                                .join('; ')
                            : r.passed
                              ? '—'
                              : 'Amount differs')}
                      </TD>
                    </TR>
                  ))}
              </tbody>
            </Table>
            {canManage ? (
              <details className="border-t border-border">
                <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-primary">
                  Import more cases or run again
                </summary>
                <ParityForms manualId={m.id} canManage={canManage} />
              </details>
            ) : null}
          </>
        ) : (
          <>
            <p className="px-5 py-4 text-sm text-muted">
              {caseCount
                ? `${caseCount} case${caseCount === 1 ? '' : 's'}, not run yet.`
                : 'No parity cases yet.'}
            </p>
            <ParityForms manualId={m.id} canManage={canManage} />
          </>
        )}
      </Card>

      {differs ? (
        <AgentProposals
          subjectId={m.id}
          kind="parity_explanation"
          agentId={PARITY_AGENT}
          agentName="Rating Parity and Explanation"
          question={`Explain the parity differences of rate manual ${m.id} (${m.code}, version ${m.version}).`}
          askLabel="Ask for an explanation"
          description="Finds the worksheet step where the engine and the workbook diverge for each failed case, and cites the manual page and the workbook cell. Every citation is checked against the run, the manual and the imported file."
          canAsk={
            me.permissions.includes('agents:use') && me.permissions.includes('proposals:create')
          }
          asked={asked}
        />
      ) : agent ? (
        <div className="ai-ring mb-6 flex items-start gap-3 rounded-2xl p-4">
          <AgentMark />
          <p className="min-w-0 text-sm text-muted">
            <span className="font-semibold text-fg">{agent.name}</span>{' '}
            <Badge tone={agentLive ? 'success' : 'neutral'}>
              {agentLive ? 'Live' : 'Not released'}
            </Badge>
            <span className="mt-0.5 block">
              {agentLive
                ? 'When a parity case differs, ask it here to find where the engine and the workbook part ways.'
                : 'Once released, it can explain where the engine and the workbook differ for a failed case.'}
              {me.permissions.includes('agents:read') ? (
                <>
                  {' '}
                  <Link href={`/agents/${agent.id}`} className="text-primary hover:underline">
                    About this agent
                  </Link>
                </>
              ) : null}
            </span>
          </p>
        </div>
      ) : null}

      <ManualTables tables={d.tables} />
    </>
  );
}
