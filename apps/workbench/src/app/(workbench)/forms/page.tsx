import Link from 'next/link';
import { FileText, Search } from 'lucide-react';
import { FORM_KINDS, type FormEdition } from '@astra/contracts';
import { api, getMe } from '@/lib/api';
import { filingInForce, sentenceCase } from '@/lib/format';
import { AccessDenied } from '@/components/access-denied';
import { ErrorPanel, load } from '@/components/error-panel';
import { buttonClass } from '@/components/ui/button';
import { FilterTabs } from '@/components/ui/filter-tabs';
import { Input } from '@/components/ui/form';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/primitives';
import { Synthetic } from '@/components/synthetic';
import { Table, TD, TH, THead, TR, withQuery } from '@/components/ui/table';
import { LoadEditionDialog } from './form-forms';

export const metadata = { title: 'Forms & schedules' };

type Next = { text: string; waiting: boolean };

/** The one thing that most holds an edition back from being used by a plan. */
function nextStep(e: FormEdition, inForce: string[]): Next {
  if (e.draftMap) return { text: 'Variable map draft waiting for approval', waiting: true };
  if (!e.currentMap && e.kind !== 'rate_manual')
    return { text: 'Build its variable map', waiting: true };
  if (!inForce.length)
    return {
      text: e.filings.length ? 'No approval covers today' : 'Record where it is filed',
      waiting: true,
    };
  return { text: 'Ready for plans', waiting: false };
}

export default async function FormsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; q?: string }>;
}) {
  const me = (await getMe())!;
  if (!me.permissions.includes('forms:read')) return <AccessDenied permission="forms:read" />;
  const { view: asked, q: query } = await searchParams;
  const q = query?.trim().slice(0, 100) ?? '';
  const result = await load(() => api<{ items: FormEdition[] }>('/v1/form-editions'));
  const today = new Date().toISOString().slice(0, 10);

  const rows = (result.data?.items ?? []).map((e) => {
    const inForce = e.filings.filter((f) => filingInForce(f, today)).map((f) => f.state);
    return { e, inForce, next: nextStep(e, inForce) };
  });
  const wanted = q.toLowerCase();
  const found = wanted
    ? rows.filter(({ e }) =>
        `${e.title} ${e.formNumber} ${e.edition} ${e.insurer}`.toLowerCase().includes(wanted),
      )
    : rows;
  const views = [
    { id: 'all', label: 'All', has: () => true },
    { id: 'attention', label: 'Needs work', has: (r: (typeof rows)[number]) => r.next.waiting },
    ...FORM_KINDS.map((k) => ({
      id: k as string,
      label: sentenceCase(k),
      has: (r: (typeof rows)[number]) => r.e.kind === k,
    })),
  ];
  const view = views.find((v) => v.id === asked) ?? views[0]!;
  const shown = found.filter(view.has);

  return (
    <>
      <PageHeader
        title="Forms & schedules"
        description="Filed forms and schedules, where each is approved, and what a plan may set in them."
        actions={me.permissions.includes('forms:manage') ? <LoadEditionDialog /> : null}
      />
      {result.error ? (
        <ErrorPanel error={result.error} />
      ) : (
        <Card>
          {rows.length === 0 ? (
            <EmptyState
              icon={<FileText className="size-5" />}
              title="No forms loaded yet"
              description="Load each filed form and schedule edition as approved (PDF with a text layer, or a text export)."
            />
          ) : (
            <>
              <FilterTabs
                label="Editions by view"
                tabs={views.map((v) => ({
                  href: withQuery('/forms', {}, { view: v.id === 'all' ? null : v.id, q }),
                  label: v.label,
                  current: v.id === view.id,
                  count: found.filter(v.has).length,
                  tone: v.id === 'attention' ? 'warning' : undefined,
                }))}
                aside={
                  <form method="get" className="flex gap-2">
                    {view.id === 'all' ? null : <input type="hidden" name="view" value={view.id} />}
                    <Input
                      type="search"
                      name="q"
                      aria-label="Find a form"
                      placeholder="Title or form number"
                      defaultValue={q}
                      className="h-9 w-56"
                    />
                    <button type="submit" className={buttonClass('secondary', 'sm', 'h-9')}>
                      <Search aria-hidden className="size-4" /> Find
                    </button>
                  </form>
                }
              />
              {shown.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-muted">
                  No editions here{q ? ` for “${q}”` : ''}.
                </p>
              ) : (
                <Table caption="Form and schedule editions">
                  <THead>
                    <tr>
                      <TH>Form</TH>
                      <TH>Edition</TH>
                      <TH>Kind</TH>
                      <TH>Approved in (today)</TH>
                      <TH>Variable map</TH>
                      <TH>Next</TH>
                    </tr>
                  </THead>
                  <tbody>
                    {shown.map(({ e, inForce, next }) => (
                      <TR key={e.id}>
                        <TD>
                          <Link
                            href={`/forms/${e.id}`}
                            className="font-medium text-fg hover:text-primary hover:underline"
                          >
                            {e.title}
                          </Link>{' '}
                          <Synthetic when={e.synthetic} />
                          <div className="font-mono text-xs break-all text-muted">
                            {e.formNumber}
                          </div>
                        </TD>
                        <TD className="font-mono text-xs">{e.edition}</TD>
                        <TD className="text-muted">
                          {sentenceCase(e.kind)} · {e.insurer}
                        </TD>
                        <TD>
                          {inForce.length ? (
                            inForce.join(', ')
                          ) : (
                            <span className="text-muted">None</span>
                          )}
                        </TD>
                        <TD>
                          {e.currentMap ? (
                            <Badge tone="success">
                              v{e.currentMap.version} · {e.currentMap.variables} variables
                            </Badge>
                          ) : (
                            <span className="text-muted">None</span>
                          )}
                          {e.draftMap ? (
                            <span className="ml-2">
                              <Badge tone="primary">Draft v{e.draftMap.version}</Badge>
                            </span>
                          ) : null}
                        </TD>
                        <TD className={next.waiting ? 'text-sm text-fg' : 'text-sm text-muted'}>
                          {next.text}
                        </TD>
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
