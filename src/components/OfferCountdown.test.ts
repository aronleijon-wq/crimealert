import { describe, expect, it } from 'vitest';
import { clockLeft, timeLeftLabel } from './OfferCountdown';

const END = Date.parse('2026-12-01T00:00:00+01:00');
const H = 3_600_000;

describe('the offer countdown', () => {
  it('shows hours, minutes and seconds', () => {
    expect(clockLeft(5 * H + 9 * 60_000 + 3_400)).toBe('05:09:03');
    expect(clockLeft(47 * H)).toBe('47:00:00');
    expect(clockLeft(-1000)).toBe('00:00:00');
  });
  it('counts whole days until the last 48 hours, then a clock', () => {
    expect(timeLeftLabel(END - 49 * H, END)).toEqual({ clock: false, text: '3 dagar kvar' });
    expect(timeLeftLabel(END - 48 * H, END)).toEqual({ clock: true, text: '48:00:00' });
    expect(timeLeftLabel(END - 30 * 60_000, END)).toEqual({ clock: true, text: '00:30:00' });
  });
});
