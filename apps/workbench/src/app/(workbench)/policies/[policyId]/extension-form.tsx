'use client';

import { useActionState, useState } from 'react';
import { EXTENSION_LABELS, type ExtensionKind } from '@astra/contracts';
import { Field, FormMessage, Input, Select, SubmitButton, Textarea } from '@/components/ui/form';
import { applyExtension } from './extension-actions';

const WHEN: Record<ExtensionKind, { label: string; hint: string; required: boolean }> = {
  early_departure: { label: 'Left on', hint: 'When travel began.', required: true },
  late_return: {
    label: 'Reached home on',
    hint: 'Leave empty while not yet home: cover runs to the filed limit.',
    required: false,
  },
  baggage: {
    label: 'Held by the carrier until',
    hint: 'Delivered, declared lost, or the latest time known to be held.',
    required: true,
  },
  hospitalisation: {
    label: 'Reached home on',
    hint: 'Leave empty while still away: cover runs to the filed limit.',
    required: false,
  },
};

export function ExtensionForm({ policyId, kinds }: { policyId: string; kinds: ExtensionKind[] }) {
  const [state, action] = useActionState(applyExtension, { status: 'idle' });
  const [kind, setKind] = useState<ExtensionKind>(kinds[0]!);
  const when = WHEN[kind];
  return (
    <form action={action} className="space-y-3 px-5 py-4">
      <input type="hidden" name="policyId" value={policyId} />
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="What happened">
          {({ id }) => (
            <Select
              id={id}
              name="kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as ExtensionKind)}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {EXTENSION_LABELS[k]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={when.label} hint={when.hint}>
          {({ id }) => <Input id={id} type="datetime-local" name="at" required={when.required} />}
        </Field>
        {kind === 'hospitalisation' ? (
          <Field label="Maximum benefit used up on" hint="Only if it has been.">
            {({ id }) => <Input id={id} type="datetime-local" name="exhaustedAt" />}
          </Field>
        ) : null}
      </div>
      <Field label="Cause" hint="The covered reason or circumstances the form requires." required>
        {({ id }) => <Textarea id={id} name="reason" required minLength={10} />}
      </Field>
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Applying…">Extend cover</SubmitButton>
    </form>
  );
}
