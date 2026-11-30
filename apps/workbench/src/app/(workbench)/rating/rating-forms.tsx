'use client';

import { useActionState, useState } from 'react';
import { Play, Rocket, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormMessage, Input, SubmitButton, Textarea } from '@/components/ui/form';
import { idle, previous } from '@/lib/actions';
import { approveManual, importParity, loadManual, publishManual, runParity } from './actions';

export function LoadManualDialog({ allowIllustrative }: { allowIllustrative: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(loadManual, idle);
  const errors = state.status === 'error' ? state.fieldErrors : {};
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title="Load a rate manual"
      description="The manual's tables and formula as a JSON document (see docs/rating/manual-format.md). It starts as a draft; a second rating analyst approves it."
      trigger={
        <Button>
          <Upload aria-hidden className="size-4" /> Load manual
        </Button>
      }
    >
      <form action={action} className="space-y-4" noValidate>
        <Field label="Manual file (JSON)" required error={errors.file ?? errors.document}>
          {(f) => (
            <Input
              id={f.id}
              type="file"
              name="file"
              accept=".json,application/json"
              required
              className="py-2"
              aria-invalid={f.invalid}
              aria-describedby={f.describedBy}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Manual code"
            required
            error={errors.code}
            hint="As filed, for example RETR-SP-VU-DE-0426."
          >
            {(f) => (
              <Input
                id={f.id}
                name="code"
                required
                defaultValue={previous(state, 'code')}
                className="font-mono uppercase"
                aria-invalid={f.invalid}
                aria-describedby={f.describedBy}
              />
            )}
          </Field>
          <Field label="Effective from" required error={errors.effectiveFrom}>
            {(f) => (
              <Input
                id={f.id}
                type="date"
                name="effectiveFrom"
                required
                defaultValue={previous(state, 'effectiveFrom')}
                aria-invalid={f.invalid}
                aria-describedby={f.describedBy}
              />
            )}
          </Field>
          <Field label="State" required error={errors.state}>
            {(f) => (
              <Input
                id={f.id}
                name="state"
                required
                maxLength={2}
                defaultValue={previous(state, 'state')}
                className="uppercase"
                aria-invalid={f.invalid}
                aria-describedby={f.describedBy}
              />
            )}
          </Field>
          <Field label="Benefit" required error={errors.benefit} hint="For example TCAN.">
            {(f) => (
              <Input
                id={f.id}
                name="benefit"
                required
                defaultValue={previous(state, 'benefit')}
                className="font-mono uppercase"
                aria-invalid={f.invalid}
                aria-describedby={f.describedBy}
              />
            )}
          </Field>
        </div>
        <Field
          label="Source"
          required
          error={errors.source}
          hint="The filed document this was taken from."
        >
          {(f) => (
            <Input
              id={f.id}
              name="source"
              required
              defaultValue={previous(state, 'source')}
              aria-invalid={f.invalid}
              aria-describedby={f.describedBy}
            />
          )}
        </Field>
        {allowIllustrative ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="illustrative" /> Illustrative (estimated loadings;
            demonstration and sandbox only, never publishable)
          </label>
        ) : null}
        <FormMessage state={state} />
        {state.status === 'error' && Object.keys(state.fieldErrors).length > 1 ? (
          <ul className="max-h-40 list-disc overflow-y-auto pl-5 text-xs text-danger">
            {Object.entries(state.fieldErrors).map(([k, m]) => (
              <li key={k}>
                {k}: {m}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <SubmitButton pendingLabel="Checking and loading…">Load manual</SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}

export function ApproveManualForm({ manualId }: { manualId: string }) {
  const [state, action] = useActionState(approveManual, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="manualId" value={manualId} />
      <Field
        label="What you checked"
        required
        error={state.status === 'error' ? state.fieldErrors.note : undefined}
      >
        {(f) => <Textarea id={f.id} name="note" required minLength={5} maxLength={500} />}
      </Field>
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Approving…">Approve manual</SubmitButton>
    </form>
  );
}

export function PublishManualForm({ manualId, ready }: { manualId: string; ready: boolean }) {
  const [state, action] = useActionState(publishManual, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="manualId" value={manualId} />
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Publishing…" variant={ready ? 'primary' : 'secondary'}>
        <Rocket aria-hidden className="size-4" /> Publish
      </SubmitButton>
    </form>
  );
}

export function ParityForms({ manualId, canManage }: { manualId: string; canManage: boolean }) {
  const [importState, importAction] = useActionState(importParity, idle);
  const [runState, runAction] = useActionState(runParity, idle);
  if (!canManage) return null;
  return (
    <div className="grid gap-4 p-5 lg:grid-cols-2">
      <form action={importAction} className="space-y-3" aria-label="Import parity cases">
        <input type="hidden" name="manualId" value={manualId} />
        <Field
          label="Cases (CSV export)"
          required
          hint="One row per case; see docs/rating/parity-cases.md for the columns."
        >
          {(f) => (
            <Input
              id={f.id}
              type="file"
              name="file"
              accept=".csv,text/csv"
              required
              className="py-2"
              aria-describedby={f.describedBy}
            />
          )}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Source" required hint="The filed manual or an Assurant workbook.">
            {(f) => <Input id={f.id} name="source" required aria-describedby={f.describedBy} />}
          </Field>
          <Field label="Rate date" required>
            {(f) => <Input id={f.id} type="date" name="rateDate" required />}
          </Field>
        </div>
        <FormMessage state={importState} />
        <SubmitButton variant="secondary" pendingLabel="Importing…">
          <Upload aria-hidden className="size-4" /> Import cases
        </SubmitButton>
      </form>
      <form action={runAction} className="space-y-3" aria-label="Run parity">
        <input type="hidden" name="manualId" value={manualId} />
        <p className="text-sm text-muted">
          Runs every case against this version and compares the amount and each listed factor to the
          cent.
        </p>
        <FormMessage state={runState} />
        <SubmitButton pendingLabel="Running…">
          <Play aria-hidden className="size-4" /> Run parity
        </SubmitButton>
      </form>
    </div>
  );
}
