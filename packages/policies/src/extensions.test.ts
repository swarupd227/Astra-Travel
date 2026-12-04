import { describe, expect, it } from 'vitest';
import { extendCover, extensionTerms } from './extensions';

const trip = { departureDate: '2026-12-10', returnDate: '2026-12-20' };
const benefit = (code: string, group: string, start: string, end: string) => ({
  code,
  name: code.replace(/_/g, ' '),
  group,
  coverageStart: start,
  coverageEnd: end,
});
const BENEFITS = [
  benefit('trip_cancellation', 'pre_departure', '2026-11-02T00:01', '2026-12-10T00:00'),
  benefit('trip_delay', 'post_departure', '2026-12-10T00:01', '2026-12-20T23:59'),
  benefit('baggage', 'baggage', '2026-12-10T00:01', '2026-12-20T23:59'),
  benefit('medical_expense', 'medical_evacuation', '2026-12-10T00:01', '2026-12-20T23:59'),
];
const terms = extensionTerms([
  { setting: 'extension_early_departure', value: 3 },
  { setting: 'extension_late_return', value: 7 },
  { setting: 'extension_baggage', value: true },
  { setting: 'extension_hospitalisation', value: 30 },
]);
const ends = (r: ReturnType<typeof extendCover>) =>
  Object.fromEntries(r.map((b) => [b.code, b.to.end]));

describe('filed extensions of cover (E05-F03-S02)', () => {
  it('begins cover early, no earlier than the filed days, and leaves cancellation alone', () => {
    const r = extendCover(terms, trip, BENEFITS, {
      kind: 'early_departure',
      departedAt: '2026-12-01T09:00',
    });
    expect(r.map((b) => b.code)).toEqual(['trip_delay', 'baggage', 'medical_expense']);
    expect(r[0]!.to.start).toBe('2026-12-07T00:01');
  });

  it('ends a late return when home is reached or at the filed limit', () => {
    const home = { kind: 'late_return' as const, returnedAt: '2026-12-23T14:00' };
    expect(ends(extendCover(terms, trip, BENEFITS, home)).trip_delay).toBe('2026-12-23T14:00');
    const away = extendCover(terms, trip, BENEFITS, { kind: 'late_return' });
    expect(ends(away).trip_delay).toBe('2026-12-27T23:59');
    expect(ends(away).trip_cancellation).toBeUndefined();
  });

  it('keeps baggage cover while the carrier holds the property', () => {
    const r = extendCover(terms, trip, BENEFITS, {
      kind: 'baggage',
      heldUntil: '2027-01-04T10:00',
    });
    expect(ends(r)).toEqual({ baggage: '2027-01-04T10:00' });
  });

  it('extends medical expense in hospital to the earliest of home, exhaustion and the limit', () => {
    const r = extendCover(terms, trip, BENEFITS, { kind: 'hospitalisation' });
    expect(ends(r)).toEqual({ medical_expense: '2027-01-19T23:59' });
    const spent = extendCover(terms, trip, BENEFITS, {
      kind: 'hospitalisation',
      reachedHomeAt: '2027-01-05T12:00',
      maximumExhaustedAt: '2026-12-28T12:00',
    });
    expect(ends(spent)).toEqual({ medical_expense: '2026-12-28T12:00' });
  });

  it('refuses an extension the plan does not file, and one that changes nothing', () => {
    expect(() => extendCover(extensionTerms([]), trip, BENEFITS, { kind: 'late_return' })).toThrow(
      /does not file/,
    );
    expect(() =>
      extendCover(terms, trip, BENEFITS, { kind: 'baggage', heldUntil: '2026-12-12T10:00' }),
    ).toThrow(/extends no benefit/);
  });
});
