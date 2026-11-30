import { describe, it, expect } from 'vitest';
import { ASK_EVERY_MS, shouldAsk, withUse, type ReviewState } from './review';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 7, 12);

describe('asking for a rating', () => {
  it('counts each day once', () => {
    let state: ReviewState = { days: [], moments: 0, askedAt: null, asks: 0 };
    state = withUse(withUse(state, NOW), NOW + 60_000);
    state = withUse(state, NOW + DAY);
    expect(state.days).toEqual(['2026-11-07', '2026-11-08']);
  });

  it('asks only those who come back, and then rarely', () => {
    const regular: ReviewState = { days: ['2026-11-03', '2026-11-07'], moments: 3, askedAt: null, asks: 0 };
    expect(shouldAsk(regular, NOW)).toBe(true);
    expect(shouldAsk({ ...regular, days: regular.days.slice(1) }, NOW)).toBe(false);
    expect(shouldAsk({ ...regular, moments: 2 }, NOW)).toBe(false);
    expect(shouldAsk({ ...regular, askedAt: NOW - 30 * DAY }, NOW)).toBe(false);
    expect(shouldAsk({ ...regular, askedAt: NOW - ASK_EVERY_MS }, NOW)).toBe(true);
  });

  it('asks at once when Pro starts, and on a notification from the second day', () => {
    const first: ReviewState = { days: ['2026-11-07'], moments: 0, askedAt: null, asks: 0 };
    expect(shouldAsk(first, NOW, 'pro')).toBe(true);
    expect(shouldAsk(first, NOW, 'push')).toBe(false);
    expect(shouldAsk({ ...first, days: ['2026-11-06', '2026-11-07'] }, NOW, 'push')).toBe(true);
    expect(shouldAsk({ ...first, askedAt: NOW - 30 * DAY }, NOW, 'pro')).toBe(false);
  });

  it('asks a phone twice at most, ever', () => {
    const regular: ReviewState = { days: ['2026-11-03', '2026-11-07'], moments: 3, askedAt: NOW - ASK_EVERY_MS, asks: 1 };
    expect(shouldAsk(regular, NOW)).toBe(true);
    expect(shouldAsk({ ...regular, asks: 2 }, NOW)).toBe(false);
    expect(shouldAsk({ ...regular, asks: 2 }, NOW, 'pro')).toBe(false);
  });
});
