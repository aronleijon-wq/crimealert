import { describe, expect, it } from 'vitest';
import { offerCode, offerCodeUrl } from './appStoreLink';

describe('offerCode', () => {
  it('gives BLACKWEEK through 28 November and CYBERMONDAY from 29 November (Swedish time)', () => {
    expect(offerCode(Date.parse('2026-11-28T23:59:00+01:00'))).toBe('BLACKWEEK');
    expect(offerCode(Date.parse('2026-11-29T00:00:00+01:00'))).toBe('CYBERMONDAY');
    expect(offerCode(Date.parse('2026-11-30T23:59:00+01:00'))).toBe('CYBERMONDAY');
  });
  it('builds the App Store redeem link', () => {
    expect(offerCodeUrl('CYBERMONDAY')).toContain('code=CYBERMONDAY');
  });
});
