import Link from 'next/link';
import { CheckCircle2, CircleDashed } from 'lucide-react';
import type { ProgrammeMigration } from '@astra/contracts';
import { integer, sentenceCase } from '@/lib/format';
import { Badge, Card, CardHeader } from '@/components/ui/primitives';
import { Table, TD, TH, THead, TR } from '@/components/ui/table';
import { LocalTime } from '@/components/ui/time';

/** A programme moving from another system: its scope, rehearsals and comparisons (E21-F06-S01). Read only. */
export function MigrationPanel({ view }: { view: ProgrammeMigration }) {
  const m = view.migration;
  if (!m) return null;
  const r = view.readiness;
  const step = (done: boolean, text: React.ReactNode) => (
    <li className="flex items-start gap-3 py-1.5 text-sm">
      {done ? (
        <CheckCircle2 aria-label="Done" className="mt-0.5 size-5 shrink-0 text-success" />
      ) : (
        <CircleDashed aria-label="Open" className="mt-0.5 size-5 shrink-0 text-muted" />
      )}
      <span className="min-w-0 text-fg">{text}</span>
    </li>
  );
  return (
    <Card>
      <CardHeader
        title={`Moving from ${m.sourceSystem}`}
        description="The programme goes live once its scope is agreed and the rehearsals match the current system’s answers."
        actions={
          <Badge tone={r.readyForGoLive ? 'success' : 'warning'}>
            {r.readyForGoLive ? 'Ready to move' : 'Not ready'}
          </Badge>
        }
      />
      <div className="space-y-3 p-5">
        <p className="whitespace-pre-line break-words text-sm text-muted">{m.scope}</p>
        <ul>
          {step(
            r.scopeAgreed,
            m.agreedAt ? (
              <>
                Scope agreed with {m.agreedWith}, recorded <LocalTime iso={m.agreedAt} />.
              </>
            ) : (
              'Scope not yet agreed.'
            ),
          )}
          {step(
            r.passedRehearsals >= r.rehearsalsRequired,
            `${r.passedRehearsals} of ${r.rehearsalsRequired} rehearsals match.`,
          )}
          {step(
            view.checks.some((c) => c.kind === 'cutover' && c.passed),
            'The live ledger matched at cut-over.',
          )}
        </ul>
      </div>
      {view.checks.length ? (
        <Table caption="Comparisons with the current system">
          <THead>
            <tr>
              <TH>Compared</TH>
              <TH>Kind</TH>
              <TH>Result</TH>
              <TH className="text-right">Answers</TH>
              <TH className="text-right">Differences</TH>
              <TH>Run</TH>
            </tr>
          </THead>
          <tbody>
            {[...view.checks].reverse().map((c) => (
              <TR key={c.id}>
                <TD>
                  <Link
                    href={`/card/programmes/${c.programmeId}`}
                    className="font-mono text-xs font-medium text-fg hover:text-primary hover:underline"
                  >
                    {c.programmeCode}
                  </Link>
                  <div className="text-xs text-muted">feed #{c.lastAppliedSequence}</div>
                </TD>
                <TD>{c.kind === 'cutover' ? 'Cut-over' : sentenceCase(c.kind)}</TD>
                <TD>
                  <Badge tone={c.passed ? 'success' : 'danger'}>
                    {c.passed ? 'Matches' : 'Differs'}
                  </Badge>
                </TD>
                <TD className="text-right tabular-nums">{integer(c.sampleSize)}</TD>
                <TD className="text-right tabular-nums">{integer(c.mismatched)}</TD>
                <TD className="text-muted">
                  <LocalTime iso={c.runAt} />
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      ) : null}
    </Card>
  );
}
