import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CheckCircle2, CircleDashed } from 'lucide-react';
import {
  BENEFIT_GROUP_LABELS,
  PLAN_SETTING_LABELS,
  type CatalogueDocument,
  type Plan,
  type PlanDiff,
  type PlanDocument,
  type PlanTestRun,
  type PlanVersion,
} from '@astra/contracts';
import { api, ApiProblem, getMe } from '@/lib/api';
import { sentenceCase } from '@/lib/format';
import { nameOf, peopleNames } from '@/lib/people';
import { AccessDenied } from '@/components/access-denied';
import { ErrorPanel, load } from '@/components/error-panel';
import { BackLink } from '@/components/ui/back-link';
import { Badge, Card, CardHeader, Notice, PageHeader } from '@/components/ui/primitives';
import { Table, TD, TH, THead, TR } from '@/components/ui/table';
import { LocalTime } from '@/components/ui/time';
import { PlanBuilder, type BuilderVariable } from '../../builder';
import { ApproveVersionForm, PublishVersionForm, RunTestsForm } from '../../plan-forms';
import { VERSION_TONES } from '../../tones';
import { VersionTemplates } from '../../../documents/version-templates';

export const metadata = { title: 'Plan version' };

type Readiness = {
  ready: boolean;
  checks: { check: string; passed: boolean; detail: string }[];
  links: Record<string, string>;
};
const CHECK_LABELS: Record<string, string> = {
  approved: 'Approved by a second person',
  catalogue: 'Benefit catalogue is the approved version',
  forms_filed: 'Forms filed and approved in the state',
  manuals: 'Published rate manual for each rated benefit',
  values: 'Every value within its filed range',
  tests: 'Every test case passes',
};
const AREA_LABELS: Record<PlanDiff['changes'][number]['area'], string> = {
  benefit: 'Benefit',
  upgrade: 'Upgrade',
  covered_reason: 'Covered reason',
  value: 'Value',
  setting: 'Condition',
  bound: 'Account bound',
  timing: 'Cover dates',
  link: 'Form or manual',
  dates: 'Dates',
};
const KIND_LABELS = { base: 'Base plan', state: 'State plan', account: 'Account plan' } as const;

export default async function VersionPage({
  params,
  searchParams,
}: {
  params: Promise<{ versionId: string }>;
  searchParams: Promise<{ created?: string; done?: string; compare?: string }>;
}) {
  const me = (await getMe())!;
  if (!me.permissions.includes('plans:read')) return <AccessDenied permission="plans:read" />;
  const { versionId } = await params;
  const { created, done, compare } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(versionId)) notFound();
  const res = await load(() => api<PlanVersion>(`/v1/plan-versions/${versionId}`));
  if (res.error instanceof ApiProblem && res.error.problem.code === 'not_found') notFound();
  if (res.error) return <ErrorPanel error={res.error} />;
  const v = res.data;
  const [planRes, builder, readiness, run] = await Promise.all([
    load(() =>
      api<{ plan: Plan; versions: { id: string; version: number; status: string }[] }>(
        `/v1/plans/${v.planId}`,
      ),
    ),
    load(() =>
      api<{
        catalogue: CatalogueDocument;
        catalogueVersion: number;
        variables: BuilderVariable[];
        required: string[];
        bounds: PlanDocument['bounds'];
      }>(`/v1/plan-versions/${versionId}/builder`),
    ),
    load(() => api<Readiness>(`/v1/plan-versions/${versionId}/readiness`)),
    load(() => api<PlanTestRun>(`/v1/plan-versions/${versionId}/test-runs/latest`)),
  ]);
  if (planRes.error) return <ErrorPanel error={planRes.error} />;
  if (builder.error) return <ErrorPanel error={builder.error} />;
  const { plan, versions } = planRes.data;
  const others = versions.filter((x) => x.id !== v.id);
  const compareWith = compare && others.some((o) => o.id === compare) ? compare : null;
  const diff = compareWith
    ? await load(() => api<PlanDiff>(`/v1/plan-versions/${v.id}/compare?with=${compareWith}`))
    : null;
  const names = await peopleNames([v.approvedBy, v.publishedBy, ...v.contributors]);
  const canManage = me.permissions.includes('plans:manage');
  const canApprove = me.permissions.includes('plans:approve');
  const editable = v.status === 'draft' && canManage;
  const cases = run.data?.total;
  const { catalogue, variables } = builder.data;

  /** A changed item by its name, where the catalogue or a form variable gives it one. */
  const itemName = (item: string) =>
    catalogue.benefits.find((b) => b.code === item)?.name ??
    catalogue.upgrades.find((u) => u.code === item)?.name ??
    catalogue.coveredReasons.find((r) => r.code === item)?.text ??
    variables.find((x) => x.ref === item)?.label ??
    PLAN_SETTING_LABELS[item as keyof typeof PLAN_SETTING_LABELS] ??
    BENEFIT_GROUP_LABELS[item as keyof typeof BENEFIT_GROUP_LABELS] ??
    item;

  const checks = readiness.data?.checks.filter(
    (c) => plan.kind !== 'base' || c.check !== 'forms_filed',
  );
  const panel = (
    <div className="space-y-4">
      <h2 className="text-[15px] font-semibold text-fg">
        {plan.kind === 'base'
          ? 'Approval'
          : v.status === 'draft' || v.status === 'approved'
            ? 'Ready to publish?'
            : 'Publication'}
      </h2>
      {v.status !== 'draft' ? (
        <Notice tone="neutral" title={`This version is ${v.status}`}>
          It cannot change.{' '}
          {canManage && !plan.draft ? 'Start a new draft from the plan page to make changes.' : ''}
        </Notice>
      ) : null}
      {v.status === 'draft' && canApprove ? (
        v.contributors.includes(me.subject) ? (
          <Notice tone="neutral">
            You built or edited this draft, so someone else must approve it.
          </Notice>
        ) : v.problems.length ? (
          <Notice tone="warning">
            The draft has {v.problems.length} thing{v.problems.length === 1 ? '' : 's'} to finish
            before it can be approved.
          </Notice>
        ) : (
          <ApproveVersionForm versionId={v.id} />
        )
      ) : null}
      {v.status === 'approved' && canApprove && plan.kind !== 'base' ? (
        <PublishVersionForm versionId={v.id} ready={!!readiness.data?.ready} />
      ) : null}
      {checks ? (
        <ul className="space-y-3">
          {checks.map((c) => (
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
      {plan.kind === 'base' ? (
        <p className="text-xs text-muted">
          Base plans are templates: they are approved, then state plans are made from them and
          published.
        </p>
      ) : null}
      <dl className="space-y-2 border-t border-border pt-4 text-sm">
        {[
          ['Built by', v.contributors.map((c) => nameOf(names, c)).join(', ')],
          ['Approved by', nameOf(names, v.approvedBy)],
          ['Published by', nameOf(names, v.publishedBy)],
          ['Last saved', <LocalTime key="saved" iso={v.updatedAt} />],
        ].map(([term, value]) => (
          <div key={String(term)} className="flex justify-between gap-3">
            <dt className="shrink-0 text-muted">{term}</dt>
            <dd className="min-w-0 text-right break-words text-fg">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );

  return (
    <>
      <BackLink href={`/plans/${plan.id}`}>All versions of this plan</BackLink>
      <PageHeader
        eyebrow={`${KIND_LABELS[plan.kind]}${plan.state ? ` · ${plan.state}` : ''} · ${plan.code}`}
        title={plan.name}
        description={`Version ${v.version} · effective from ${v.effectiveFrom}${v.effectiveTo ? ` to ${v.effectiveTo}` : ''} · benefit catalogue v${builder.data.catalogueVersion}`}
        actions={<Badge tone={VERSION_TONES[v.status]}>{sentenceCase(v.status)}</Badge>}
      />
      {created || done ? (
        <div className="mb-6 space-y-3">
          {created ? (
            <Notice tone="success" title="Plan created">
              This is its first draft. Choose benefits, covered reasons, values and conditions, then
              save. Someone else approves it.
            </Notice>
          ) : null}
          {done ? (
            <Notice tone="success" title={`Version ${done}`}>
              {done === 'published'
                ? 'It is used for quotes from its effective date.'
                : plan.kind === 'base'
                  ? 'State plans can now be made from it.'
                  : 'It can be published once every check passes.'}
            </Notice>
          ) : null}
        </div>
      ) : null}

      <PlanBuilder
        versionId={v.id}
        kind={plan.kind}
        initial={v.document}
        effectiveFrom={v.effectiveFrom}
        catalogue={catalogue}
        variables={variables}
        bounds={builder.data.bounds}
        problems={v.problems}
        draft={v.status === 'draft'}
        editable={editable}
        panel={panel}
      />

      <div className="mt-8 grid items-start gap-6 xl:grid-cols-2">
        {plan.kind !== 'base' ? (
          <Card>
            <CardHeader
              title="Test cases"
              description="Rated with this version and the published manuals, compared to the cent."
            />
            <div className="space-y-3 p-5">
              {canManage ? <RunTestsForm versionId={v.id} cases={cases ?? 0} /> : null}
              <p className="text-xs text-muted">
                <Link href={`/plans/${plan.id}`} className="text-primary hover:underline">
                  Manage the plan’s test cases
                </Link>
              </p>
              {run.data ? (
                <>
                  <p className="text-sm">
                    Last run <LocalTime iso={run.data.ranAt} />: <strong>{run.data.passed}</strong>{' '}
                    of {run.data.total} pass.
                  </p>
                  <ul className="space-y-2">
                    {run.data.results.map((r) => (
                      <li key={r.caseId} className="text-sm">
                        <Badge tone={r.passed ? 'success' : 'danger'}>
                          {r.passed ? 'Pass' : 'Fail'}
                        </Badge>{' '}
                        {r.name}
                        <span className="block text-xs text-muted">{r.message}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          </Card>
        ) : null}

        {me.permissions.includes('documents:read') && plan.kind !== 'base' ? (
          <VersionTemplates
            versionId={v.id}
            hasPolicyForm={!!plan.policyEditionId}
            canManage={me.permissions.includes('documents:manage')}
            assemblable={v.status === 'approved' || v.status === 'published'}
          />
        ) : null}

        {others.length ? (
          <Card>
            <CardHeader title="Compare" description="What changed from another version." />
            <form className="flex items-end gap-2 px-5 pt-4" method="get">
              <label className="flex-1 space-y-1.5 text-sm font-medium text-fg">
                Compare with
                <select
                  name="compare"
                  defaultValue={compareWith ?? ''}
                  className="h-9 w-full rounded-md border border-border bg-surface px-2 text-sm"
                >
                  {others.map((o) => (
                    <option key={o.id} value={o.id}>
                      Version {o.version} ({o.status})
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="h-9 rounded-md border border-border px-3 text-sm font-medium hover:bg-surface-muted"
              >
                Compare
              </button>
            </form>
            <div className="p-5">
              {diff?.data ? (
                diff.data.changes.length ? (
                  <Table caption={`Changes from version ${diff.data.from.version}`}>
                    <THead>
                      <tr>
                        <TH>What</TH>
                        <TH>Before</TH>
                        <TH>After</TH>
                      </tr>
                    </THead>
                    <tbody>
                      {diff.data.changes.map((c, i) => (
                        <TR key={i}>
                          <TD>
                            <span className="block text-xs text-muted">{AREA_LABELS[c.area]}</span>
                            <span className="text-sm break-words">{itemName(c.item)}</span>
                          </TD>
                          <TD className="text-xs break-all">{c.before ?? '—'}</TD>
                          <TD className="text-xs break-all">{c.after ?? '—'}</TD>
                        </TR>
                      ))}
                    </tbody>
                  </Table>
                ) : (
                  <p className="text-sm text-muted">No differences.</p>
                )
              ) : (
                <p className="text-sm text-muted">Choose a version to compare.</p>
              )}
            </div>
          </Card>
        ) : null}
      </div>
    </>
  );
}
