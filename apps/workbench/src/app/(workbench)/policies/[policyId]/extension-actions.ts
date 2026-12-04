'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import type { ExtensionTrigger, Policy } from '@astra/contracts';
import { api } from '@/lib/api';
import { fromError, text, type ActionState } from '@/lib/actions';

export async function applyExtension(_state: ActionState, form: FormData): Promise<ActionState> {
  const policyId = text(form, 'policyId');
  const kind = text(form, 'kind') as ExtensionTrigger['kind'];
  const time = (name: string) => text(form, name) || undefined;
  const trigger = {
    kind,
    ...(kind === 'early_departure' ? { departedAt: time('at') } : {}),
    ...(kind === 'late_return' ? { returnedAt: time('at') } : {}),
    ...(kind === 'baggage' ? { heldUntil: time('at') } : {}),
    ...(kind === 'hospitalisation'
      ? { reachedHomeAt: time('at'), maximumExhaustedAt: time('exhaustedAt') }
      : {}),
  };
  try {
    await api<Policy>(`/v1/policies/${policyId}/extensions`, {
      method: 'POST',
      idempotencyKey: randomUUID(),
      body: { trigger, reason: text(form, 'reason') },
    });
  } catch (err) {
    return fromError(err);
  }
  revalidatePath(`/policies/${policyId}`);
  return { status: 'success', message: 'Cover extended and recorded in the history.' };
}
