import Link from 'next/link';
import { Inbox } from 'lucide-react';
import type { Referral } from '@astra/contracts';
import { api, getMe } from '@/lib/api';
import { sentenceCase } from '@/lib/format';
import { AccessDenied } from '@/components/access-denied';
import { ErrorPanel, load } from '@/components/error-panel';
import { FilterTabs } from '@/components/ui/filter-tabs';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/primitives';
import { Table, TD, TH, THead, TR } from '@/components/ui/table';
import { LocalTime } from '@/components/ui/time';

export const metadata = { title: 'Referrals' };

const TONES = { open: 'warning', approved: 'success', declined: 'neutral' } as const;

const VIEWS = ['open', 'decided', 'all'] as const;
const LABELS = { open: 'Waiting', decided: 'Decided', all: 'All' } as const;

export default async function ReferralsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const me = (await getMe())!;
  if (!me.permissions.includes('underwriting:read'))
    return <AccessDenied permission="underwriting:read" />;
  const res = await load(() => api<{ items: Omit<Referral, 'evaluation'>[] }>('/v1/referrals'));
  if (res.error) return <ErrorPanel error={res.error} />;
  const all = res.data.items;
  const asked = (await searchParams).view;
  const view = VIEWS.find((v) => v === asked) ?? 'open';
  const inView = (status: string, v: (typeof VIEWS)[number]) =>
    v === 'all' || (v === 'open' ? status === 'open' : status !== 'open');
  const items = all.filter((r) => inView(r.status, view));
  return (
    <>
      <PageHeader
        title="Referrals"
        description="Cases that need an underwriter, including possible sanctions matches. A person decides each one."
      />
      <Card>
        <FilterTabs
          label="Referral views"
          tabs={VIEWS.map((v) => ({
            href: v === 'open' ? '/underwriting/referrals' : `/underwriting/referrals?view=${v}`,
            label: LABELS[v],
            current: v === view,
            count: all.filter((r) => inView(r.status, v)).length,
            tone: v === 'open' ? 'warning' : undefined,
          }))}
        />
        {items.length === 0 ? (
          <EmptyState
            icon={<Inbox className="size-5" />}
            title={view === 'open' ? 'No referrals waiting' : 'No referrals'}
            description="Cases appear here when a rule set refers them or screening holds them."
          />
        ) : (
          <Table caption="Referrals">
            <THead>
              <tr>
                <TH>Case</TH>
                <TH>Kind</TH>
                <TH>Stage</TH>
                <TH>Recommendation</TH>
                <TH>Status</TH>
                <TH>Raised</TH>
              </tr>
            </THead>
            <tbody>
              {items.map((r) => (
                <TR key={r.id}>
                  <TD>
                    <Link
                      href={`/underwriting/referrals/${r.id}`}
                      className="font-medium text-fg hover:text-primary hover:underline"
                    >
                      {r.subject}
                    </Link>
                    {r.subject !== r.caseRef ? (
                      <span className="mt-0.5 block font-mono text-xs text-muted">{r.caseRef}</span>
                    ) : null}
                  </TD>
                  <TD>{r.kind === 'sanctions' ? 'Sanctions hold' : 'Underwriting'}</TD>
                  <TD>{sentenceCase(r.stage)}</TD>
                  <TD>
                    {r.recommendation === 'recommend_decline' ? 'Recommends decline' : 'Refer'}
                  </TD>
                  <TD>
                    <Badge tone={TONES[r.status]}>{sentenceCase(r.status)}</Badge>
                  </TD>
                  <TD className="whitespace-nowrap text-muted">
                    <LocalTime iso={r.createdAt} />
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
