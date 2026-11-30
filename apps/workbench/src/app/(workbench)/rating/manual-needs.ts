import { RATING_INPUTS, type RateManual, type RatingInput } from '@astra/contracts';

/** What one manual reads when it prices a trip, taken from its own tables. */
export interface ManualNeeds {
  id: string;
  code: string;
  version: number;
  state: string;
  benefit: string;
  status: RateManual['status'];
  inputs: Partial<Record<RatingInput, InputNeed>>;
  /** Covered reasons the peril package prices, with the levels filed for each; null when it has none. */
  perils: { peril: string; levels: string[] }[] | null;
  waivers: string[] | null;
  supplemental: { code: string; name: string; threshold: string }[];
  cfar: boolean;
  interruption: boolean;
}

export interface InputNeed {
  /** Values a table matches exactly. */
  options: string[];
  /** Lower bounds of a table's bands. */
  bands: string[];
  /** A table has a factor for accounts that do not collect it. */
  mayBeUncollected: boolean;
}

const isInput = (key: string): key is RatingInput =>
  (RATING_INPUTS as readonly string[]).includes(key);
const unique = (values: string[]) => [...new Set(values)];

export function needsOf(m: RateManual): ManualNeeds {
  const d = m.document;
  const used = new Set([
    d.exposure.table,
    ...d.variables.flatMap((v) => v.tables),
    ...(d.perilPackage ? [d.perilPackage.table] : []),
    ...(d.exclusionWaivers ? [d.exclusionWaivers.table] : []),
  ]);
  const inputs: ManualNeeds['inputs'] = {};
  for (const table of d.tables.filter((t) => used.has(t.id))) {
    table.keys.forEach((key, i) => {
      if (!isInput(key.input)) return;
      const need = (inputs[key.input] ??= { options: [], bands: [], mayBeUncollected: false });
      const values = table.rows.map((r) => String(r.keys[i])).filter((v) => v !== '*');
      if (key.match === 'exact') need.options = unique([...need.options, ...values]);
      else need.bands = unique([...need.bands, ...values]).sort((a, b) => Number(a) - Number(b));
      if (table.unused !== null) need.mayBeUncollected = true;
    });
  }

  const perilTable = d.tables.find((t) => t.id === d.perilPackage?.table);
  const waiverTable = d.tables.find((t) => t.id === d.exclusionWaivers?.table);
  const perils = perilTable
    ? unique(perilTable.rows.map((r) => String(r.keys[0]))).map((peril) => ({
        peril,
        levels: unique(
          perilTable.rows.filter((r) => String(r.keys[0]) === peril).map((r) => String(r.keys[1])),
        ),
      }))
    : null;

  return {
    id: m.id,
    code: m.code,
    version: m.version,
    state: m.state,
    benefit: m.benefit,
    status: m.status,
    inputs,
    perils,
    waivers: waiverTable ? unique(waiverTable.rows.map((r) => String(r.keys[0]))) : null,
    supplemental: d.supplemental.map((s) => ({
      code: s.code,
      name: s.name,
      threshold: s.threshold,
    })),
    cfar:
      d.exposure.kind === 'per_100_cfar_insured_cost' || !!inputs.cfarPercent || !!inputs.cfarBasis,
    interruption: d.exposure.kind === 'per_100_interruption_limit' || !!inputs.interruptionPercent,
  };
}
