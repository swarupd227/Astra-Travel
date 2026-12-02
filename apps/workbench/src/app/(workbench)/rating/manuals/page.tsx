import Link from 'next/link';
import clsx from 'clsx';
import { Table2 } from 'lucide-react';
import type { RateManual } from '@astra/contracts';
import { api, getMe } from '@/lib/api';
import { sentenceCase } from '@/lib/format';
import { AccessDenied } from '@/components/access-denied';
import { ErrorPanel, load } from '@/components/error-panel';
import { FilterTabs } from '@/components/ui/filter-tabs';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/primitives';
import { Synthetic } from '@/components/synthetic';
import { Table, TD, TH, THead, TR } from '@/components/ui/table';
import { LoadManualDialog } from '../rating-forms';

export const metadata = { title: 'Rate manuals' };

type Manual = Omit<RateManual, 'document'> & { tables: number };

const TONES = {
  draft: 'primary',
  approved: 'warning',
  published: 'success',
  withdrawn: 'neutral',
} as const;

const VIEWS = [
  ['all', 'All'],
  ['draft', 'Waiting for approval'],
  ['approved', 'Approved, not published'],
  ['published', 'Published'],
] as const;

const STEPS = ['draft', 'approved', 'published'] as const;

/** How far a manual has got: loaded, approved, published. */
function Progress({ status }: { status: RateManual['status'] }) {
  const reached = STEPS.indexOf(status as (typeof STEPS)[number]);
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="flex gap-1">
        {STEPS.map((s, i) => (
          <span
            key={s}
            className={clsx('h-1.5 w-5 rounded-full', i <= reached ? 'bg-primary' : 'bg-border')}
          />
        ))}
      </span>
      <Badge tone={TONES[status]}>{sentenceCase(status)}</Badge>
    </span>
  );
}

export default async function ManualsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const me = (await getMe())!;
  if (!me.permissions.includes('rating:read')) return <AccessDenied permission="rating:read" />;
  const { view: asked } = await searchParams;
  const view = VIEWS.find(([id]) => id === asked)?.[0] ?? 'all';
  const result = await load(() => api<{ items: Manual[] }>('/v1/rate-manuals'));
  const canApprove = me.permissions.includes('rating:approve');

  const nextStep = (m: Manual) => {
    if (m.status === 'draft') {
      if (!canApprove) return 'Needs a second rating analyst';
      return m.createdBy === me.subject ? 'Someone else must approve it' : 'You can approve it';
    }
    if (m.status === 'approved')
      return m.illustrative ? 'Illustrative: never published' : 'Check filing and parity, publish';
    return m.status === 'published' ? 'Prices quotes' : 'No longer used';
  };

  const items = result.data?.items ?? [];
  const shown = view === 'all' ? items : items.filter((m) => m.status === view);

  return (
    <>
      <PageHeader
        title="Rate manuals"
        description="Filed rates by state and benefit. A manual prices quotes only after approval and testing."
        actions={
          me.permissions.includes('rating:manage') ? (
            <LoadManualDialog
              allowIllustrative={process.env.ALLOW_ILLUSTRATIVE_RATING === 'true'}
            />
          ) : null
        }
      />
      {result.error ? (
        <ErrorPanel error={result.error} />
      ) : (
        <Card>
          {items.length === 0 ? (
            <EmptyState
              icon={<Table2 className="size-5" />}
              title="No rate manuals loaded"
              description="The Delaware Trip Cancellation manual (RETR-SP-VU-DE-0426) and the other launch-state manuals have not been provided yet."
            />
          ) : (
            <>
              <FilterTabs
                label="Manuals by status"
                tabs={VIEWS.map(([id, label]) => ({
                  href: id === 'all' ? '/rating/manuals' : `/rating/manuals?view=${id}`,
                  label,
                  current: id === view,
                  count: id === 'all' ? items.length : items.filter((m) => m.status === id).length,
                  tone: id === 'draft' ? 'warning' : undefined,
                }))}
              />
              {shown.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-muted">No manuals here.</p>
              ) : (
                <Table caption="Rate manuals">
                  <THead>
                    <tr>
                      <TH>Manual</TH>
                      <TH>State · benefit</TH>
                      <TH>Progress</TH>
                      <TH>Next</TH>
                      <TH>Effective</TH>
                      <TH className="text-right">Tables</TH>
                    </tr>
                  </THead>
                  <tbody>
                    {shown.map((m) => (
                      <TR key={m.id}>
                        <TD>
                          <Link
                            href={`/rating/manuals/${m.id}`}
                            className="font-mono text-xs font-medium text-fg hover:text-primary hover:underline"
                          >
                            {m.code} v{m.version}
                          </Link>{' '}
                          <Synthetic when={m.synthetic} />
                          {m.illustrative ? (
                            <span className="ml-2">
                              <Badge tone="danger">Illustrative</Badge>
                            </span>
                          ) : null}
                        </TD>
                        <TD>
                          {m.state} · {m.benefit}
                        </TD>
                        <TD>
                          <Progress status={m.status} />
                        </TD>
                        <TD className="text-sm text-muted">{nextStep(m)}</TD>
                        <TD className="whitespace-nowrap text-muted">
                          {m.effectiveFrom}
                          {m.effectiveTo ? ` to ${m.effectiveTo}` : ''}
                        </TD>
                        <TD className="text-right tabular-nums">{m.tables}</TD>
                      </TR>
                    ))}
                  </tbody>
                </Table>
              )}
            </>
          )}
        </Card>
      )}
    </>
  );
}
