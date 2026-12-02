import { Badge } from '@/components/ui/primitives';

/** Marks stand-in content that was not filed or supplied by the insurer (ADR 0029). */
export function Synthetic({ when }: { when: boolean | undefined }) {
  return when ? <Badge tone="warning">Synthetic</Badge> : null;
}
