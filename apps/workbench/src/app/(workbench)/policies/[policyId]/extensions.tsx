import { EXTENSION_LABELS, type PolicyExtensions } from '@astra/contracts';
import { api } from '@/lib/api';
import { load } from '@/components/error-panel';
import { Card, CardHeader } from '@/components/ui/primitives';
import { ExtensionForm } from './extension-form';

/** The filed extensions of this policy's plan, applied by a person when their trigger happens. */
export async function Extensions({ policyId }: { policyId: string }) {
  const res = await load(() => api<PolicyExtensions>(`/v1/policies/${policyId}/extensions`));
  if (!res.data?.available.length) return null;
  return (
    <Card aria-labelledby="extensions">
      <CardHeader
        titleId="extensions"
        title="Extensions of cover"
        description={`Filed with this plan: ${res.data.available
          .map((a) => `${EXTENSION_LABELS[a.kind]}${a.limitDays ? ` (${a.limitDays} days)` : ''}`)
          .join(', ')}.`}
      />
      <ExtensionForm policyId={policyId} kinds={res.data.available.map((a) => a.kind)} />
    </Card>
  );
}
