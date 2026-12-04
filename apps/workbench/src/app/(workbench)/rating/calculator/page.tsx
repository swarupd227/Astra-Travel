import type { RateManual } from '@astra/contracts';
import { api, getMe } from '@/lib/api';
import { AccessDenied } from '@/components/access-denied';
import { ErrorPanel, load } from '@/components/error-panel';
import { PageHeader } from '@/components/ui/primitives';
import { needsOf, type ManualNeeds } from '../manual-needs';
import { RatingCalculator } from './calculator';

export const metadata = { title: 'Rating calculator' };

export default async function CalculatorPage({
  searchParams,
}: {
  searchParams: Promise<{ manual?: string }>;
}) {
  const me = (await getMe())!;
  if (!me.permissions.includes('rating:read')) return <AccessDenied permission="rating:read" />;
  const { manual } = await searchParams;
  const list = await load(() => api<{ items: Omit<RateManual, 'document'>[] }>('/v1/rate-manuals'));
  if (list.error) return <ErrorPanel error={list.error} />;
  const items = list.data.items.filter((m) => m.status !== 'withdrawn');
  // Each manual's own tables say which questions to ask for it.
  const documents = await Promise.all(
    items.map((m) => load(() => api<RateManual>(`/v1/rate-manuals/${m.id}`))),
  );
  const manuals: Record<string, ManualNeeds> = {};
  for (const d of documents) if (d.data) manuals[d.data.id] = needsOf(d.data);
  const choices = items.map((m) => ({
    id: m.id,
    label: `${m.status === 'published' ? '' : 'Preview: '}${m.code} v${m.version} (${m.state} ${m.benefit}, ${m.status})`,
  }));

  return (
    <>
      <PageHeader
        title="Rating calculator"
        description="Price one traveller for one benefit and see how the figure is built."
      />
      <RatingCalculator
        choices={choices}
        manuals={manuals}
        initial={manual && manuals[manual] ? manual : ''}
      />
    </>
  );
}
