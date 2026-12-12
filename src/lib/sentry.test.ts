import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isNoise } from './sentry';

describe('sentry', () => {
  it('keeps Sentry out of the first download: only import() of lib/sentryClient', () => {
    const source = readFileSync('src/lib/sentry.ts', 'utf8');
    expect(source).not.toMatch(/from '@sentry\//);
    expect(source).not.toMatch(/from '\.\/sentryClient'/);
    expect(source).toMatch(/import\('\.\/sentryClient'\)/);
  });

  it('skips noise such as a dropped connection', () => {
    expect(isNoise('TypeError: Failed to fetch')).toBe(true);
    expect(isNoise('ResizeObserver loop limit exceeded')).toBe(true);
    expect(isNoise('TypeError: x is undefined')).toBe(false);
  });
});
