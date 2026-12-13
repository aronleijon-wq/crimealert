import { beforeEach, describe, expect, it } from 'vitest';
import { distanceFrom, distanceLabel, distanceMeters, forgetPosition, knownPosition, NEAR_ME_MAX_AGE_MS, rememberPosition } from './nearMe';

beforeEach(() => forgetPosition());

describe('distance to an event', () => {
  it('is right between two places', () => {
    // Stockholm to Uppsala, about 64 km in a straight line
    expect(distanceMeters({ lat: 59.3293, lng: 18.0686 }, { lat: 59.8586, lng: 17.6389 }) / 1000).toBeCloseTo(64, 0);
  });

  it('is said in metres up close and kilometres further away', () => {
    expect(distanceLabel(123, true)).toBe('120 m');
    expect(distanceLabel(4, true)).toBe('10 m');
    expect(distanceLabel(2440, true)).toBe('2,4 km');
    expect(distanceLabel(15_600, true)).toBe('16 km');
  });

  it('is only rough, and not given close by, when Polisen gave just the area', () => {
    expect(distanceLabel(3000, false)).toBeNull();
    expect(distanceLabel(15_600, false)).toBe('ca 16 km');
  });

  it('needs both places', () => {
    expect(distanceFrom(null, { lat: 59, lng: 18 }, true)).toBeNull();
    expect(distanceFrom({ lat: 59, lng: 18 }, { lat: null, lng: null }, true)).toBeNull();
  });
});

describe('the visitor\'s position', () => {
  it('is kept for a while and then forgotten', () => {
    const now = Date.parse('2026-12-13T18:00:00Z');
    rememberPosition({ lat: 59.33, lng: 18.07 }, now);
    expect(knownPosition(now + 60_000)).toEqual({ lat: 59.33, lng: 18.07 });
    expect(knownPosition(now + NEAR_ME_MAX_AGE_MS + 1)).toBeNull();
  });
});
