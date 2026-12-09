import { describe, expect, it } from 'vitest';
import { swedishDayKey, swedishMidnight } from '../../supabase/functions/_shared/swedishDay';

describe('the day in Sweden', () => {
  it('begins at 00 Stockholm time, in winter and in summer', () => {
    expect(new Date(swedishMidnight(Date.parse('2026-12-09T09:30:00Z'))).toISOString()).toBe('2026-12-08T23:00:00.000Z');
    expect(new Date(swedishMidnight(Date.parse('2026-07-09T09:30:00Z'))).toISOString()).toBe('2026-07-08T22:00:00.000Z');
  });

  it('is already the next day just after midnight in Sweden, while UTC is still on the day before', () => {
    const justAfter = Date.parse('2026-12-08T23:10:00Z');
    expect(swedishDayKey(justAfter)).toBe('2026-12-09');
    expect(new Date(swedishMidnight(justAfter)).toISOString()).toBe('2026-12-08T23:00:00.000Z');
  });

  it('counts right on the days the clocks change', () => {
    // 29 March 2026: clocks go forward at 02; the day began at 00 winter time
    expect(new Date(swedishMidnight(Date.parse('2026-03-29T15:00:00Z'))).toISOString()).toBe('2026-03-28T23:00:00.000Z');
    // 25 October 2026: clocks go back at 03; the day began at 00 summer time
    expect(new Date(swedishMidnight(Date.parse('2026-10-25T15:00:00Z'))).toISOString()).toBe('2026-10-24T22:00:00.000Z');
  });
});
