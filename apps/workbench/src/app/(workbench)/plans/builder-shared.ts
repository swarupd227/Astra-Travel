import type { CatalogueDocument, PlanDocument, PlanProblem } from '@astra/contracts';
import type { BuilderVariable } from './builder-value';

export type Kind = 'base' | 'state' | 'account';

/** What every section of the builder needs to read and change the draft. */
export interface BuilderContext {
  doc: PlanDocument;
  kind: Kind;
  catalogue: CatalogueDocument;
  variables: BuilderVariable[];
  vars: Map<string, BuilderVariable>;
  /** Bounds the base plan sets for account plans. */
  parentBounds: PlanDocument['bounds'];
  problems: PlanProblem[];
  /** This person may change this version. */
  editable: boolean;
  /** Account plans keep the structure of the plan they come from and change only open values. */
  structureLocked: boolean;
  required: string[];
  update: (patch: Partial<PlanDocument>) => void;
}

export const SECTIONS = [
  { id: 'benefits', label: 'Benefits and amounts' },
  { id: 'reasons', label: 'Covered reasons' },
  { id: 'conditions', label: 'Conditions' },
  { id: 'dates', label: 'Cover dates' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

/** The section where a problem is put right. */
export function sectionOf(path: string): SectionId {
  const area = path.split('.')[0];
  if (area === 'coveredReasons') return 'reasons';
  if (area === 'settings') return 'conditions';
  if (area === 'timing' || area === 'effectiveFrom' || area === 'productType') return 'dates';
  return 'benefits';
}
