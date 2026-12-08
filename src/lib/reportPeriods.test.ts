import { describe, expect, it } from 'vitest';
import { isWholeMonth, monthOptions, previousPeriod } from './reportPeriods';

describe('reportPeriods', () => {
  it('compares a whole month with the month before, other periods with as many days before', () => {
    expect(isWholeMonth('2026-11-01', '2026-11-30')).toBe(true);
    expect(isWholeMonth('2026-11-01', '2026-11-29')).toBe(false);
    expect(previousPeriod('2026-11-01', '2026-11-30')).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(previousPeriod('2026-03-01', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(previousPeriod('2026-11-23', '2026-11-29')).toEqual({ from: '2026-11-16', to: '2026-11-22' });
  });

  it('offers the months the uploaded days reach into, cut to those days', () => {
    expect(monthOptions('2026-11-01', '2026-12-07')).toEqual([
      { label: 'december 2026', from: '2026-12-01', to: '2026-12-07' },
      { label: 'november 2026', from: '2026-11-01', to: '2026-11-30' },
    ]);
  });
});
