import { afterEach, describe, expect, it } from 'vitest';
import { chooseNudge, dueForFirstSteps, isPaused, markFirstSteps, NEW_ACCOUNT_MS, NUDGE_PAUSE_MS, pauseNudge } from './setupNudge';

const base = { hasArea: true, iphone: false, standalone: false, permission: 'granted' as const };

describe('chooseNudge', () => {
  it('asks for an area first', () => {
    expect(chooseNudge({ ...base, hasArea: false, permission: 'default' })).toBe('area');
  });
  it('sends iPhone visitors in Safari to the app', () => {
    expect(chooseNudge({ ...base, iphone: true, permission: 'unsupported' })).toBe('app');
  });
  it('asks for notifications when the browser has not been asked', () => {
    expect(chooseNudge({ ...base, permission: 'default' })).toBe('push');
    expect(chooseNudge({ ...base, iphone: true, standalone: true, permission: 'default' })).toBe('push');
  });
  it('says nothing when all is set, or notifications were turned down', () => {
    expect(chooseNudge(base)).toBeNull();
    expect(chooseNudge({ ...base, permission: 'denied' })).toBeNull();
    expect(chooseNudge({ ...base, permission: 'unsupported' })).toBeNull();
  });
});

describe('pausing and first steps', () => {
  afterEach(() => localStorage.clear());
  const now = Date.parse('2026-12-02T12:00:00Z');

  it('keeps a reminder away for a week', () => {
    pauseNudge('area', now);
    expect(isPaused('area', now + NUDGE_PAUSE_MS - 1)).toBe(true);
    expect(isPaused('area', now + NUDGE_PAUSE_MS)).toBe(false);
    expect(isPaused('push', now)).toBe(false);
  });

  it('takes a new account to the notification page once, from the start page or the map', () => {
    const fresh = { userId: 'u1', createdAt: new Date(now - 60_000).toISOString(), now };
    expect(dueForFirstSteps({ ...fresh, path: '/' })).toBe(true);
    expect(dueForFirstSteps({ ...fresh, path: '/karta' })).toBe(true);
    expect(dueForFirstSteps({ ...fresh, path: '/kommun/malmo' })).toBe(false);
    markFirstSteps('u1', now);
    expect(dueForFirstSteps({ ...fresh, path: '/' })).toBe(false);
  });

  it('leaves older accounts alone', () => {
    expect(dueForFirstSteps({ userId: 'u2', createdAt: new Date(now - NEW_ACCOUNT_MS - 1).toISOString(), path: '/', now })).toBe(false);
    expect(dueForFirstSteps({ userId: 'u2', createdAt: undefined, path: '/', now })).toBe(false);
  });
});
