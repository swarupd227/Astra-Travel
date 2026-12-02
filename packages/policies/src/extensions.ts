import { EXTENSION_LABELS, type ExtensionKind, type ExtensionTrigger } from '@astra/contracts';
import { addDays, CoverageError } from './coverage';

/**
 * The filed extensions of cover (E05-F03-S02), as the policy form words them. Each moves the dates of the
 * benefits it names; none ever shortens cover. The limits are the plan's filed values. Design: docs/adr/0030.
 */

/** What the plan files. Null or false: the plan does not have that extension. */
export interface ExtensionTerms {
  earlyDepartureDays: number | null;
  lateReturnDays: number | null;
  baggage: boolean;
  hospitalisationDays: number | null;
}

export interface ExtendableBenefit {
  code: string;
  name: string;
  group: string;
  coverageStart: string;
  coverageEnd: string;
}

export interface ExtendedBenefit {
  code: string;
  name: string;
  from: { start: string; end: string };
  to: { start: string; end: string };
}

export function extensionTerms(settings: { setting: string; value: unknown }[]): ExtensionTerms {
  const value = (name: string) => settings.find((s) => s.setting === name)?.value ?? null;
  const days = (name: string) => {
    const v = value(name);
    return typeof v === 'number' && v > 0 ? v : null;
  };
  return {
    earlyDepartureDays: days('extension_early_departure'),
    lateReturnDays: days('extension_late_return'),
    baggage: value('extension_baggage') === true,
    hospitalisationDays: days('extension_hospitalisation'),
  };
}

export const availableExtensions = (t: ExtensionTerms): ExtensionKind[] => [
  ...(t.earlyDepartureDays ? (['early_departure'] as const) : []),
  ...(t.lateReturnDays ? (['late_return'] as const) : []),
  ...(t.baggage ? (['baggage'] as const) : []),
  ...(t.hospitalisationDays ? (['hospitalisation'] as const) : []),
];

const endOfDay = (date: string) => `${date}T23:59`;
const earliest = (...times: (string | undefined)[]) =>
  times.filter((t): t is string => !!t).sort()[0]!;

const isMedicalExpense = (b: ExtendableBenefit) =>
  /medical[ _]expense/i.test(`${b.code} ${b.name}`);

export function extendCover(
  terms: ExtensionTerms,
  trip: { departureDate: string; returnDate: string },
  benefits: ExtendableBenefit[],
  trigger: ExtensionTrigger,
): ExtendedBenefit[] {
  if (!availableExtensions(terms).includes(trigger.kind))
    throw new CoverageError(
      `The plan does not file the ${EXTENSION_LABELS[trigger.kind].toLowerCase()} extension.`,
      'kind',
    );
  let changed: (b: ExtendableBenefit) => { start: string; end: string } | null;
  if (trigger.kind === 'early_departure') {
    if (trigger.departedAt.slice(0, 10) >= trip.departureDate)
      throw new CoverageError(
        'The traveller did not leave before the scheduled date.',
        'departedAt',
      );
    // Cover begins when travel begins, but no earlier than the filed number of days before.
    const floor = `${addDays(trip.departureDate, -terms.earlyDepartureDays!)}T00:01`;
    const start = trigger.departedAt > floor ? trigger.departedAt : floor;
    // Benefits that begin at departure; those that end at departure are cancellation covers.
    changed = (b) =>
      b.coverageStart === `${trip.departureDate}T00:01` && start < b.coverageStart
        ? { start, end: b.coverageEnd }
        : null;
  } else if (trigger.kind === 'late_return') {
    const limit = endOfDay(addDays(trip.returnDate, terms.lateReturnDays!));
    const end = earliest(trigger.returnedAt, limit);
    changed = (b) =>
      b.group !== 'pre_departure' &&
      b.coverageEnd >= endOfDay(trip.returnDate) &&
      end > b.coverageEnd
        ? { start: b.coverageStart, end }
        : null;
  } else if (trigger.kind === 'baggage') {
    changed = (b) =>
      b.group === 'baggage' && trigger.heldUntil > b.coverageEnd
        ? { start: b.coverageStart, end: trigger.heldUntil }
        : null;
  } else {
    const limit = endOfDay(addDays(trip.returnDate, terms.hospitalisationDays!));
    const end = earliest(trigger.reachedHomeAt, trigger.maximumExhaustedAt, limit);
    changed = (b) =>
      isMedicalExpense(b) && end > b.coverageEnd ? { start: b.coverageStart, end } : null;
  }
  const out = benefits.flatMap((b) => {
    const to = changed(b);
    return to
      ? [{ code: b.code, name: b.name, from: { start: b.coverageStart, end: b.coverageEnd }, to }]
      : [];
  });
  if (!out.length)
    throw new CoverageError(
      'This extends no benefit of the policy beyond the cover it already has.',
    );
  return out;
}
