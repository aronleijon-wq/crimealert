import { describe, expect, it } from 'vitest';
import { wideZoomAllowed } from './wideScreen';

describe('the very-wide-screen zoom', () => {
  it('grows ordinary pages, never the pages with an interactive map', () => {
    for (const path of ['/', '/flode', '/analysis', '/kommun/nacka', '/brottsatlas', '/prisplan']) expect(wideZoomAllowed(path)).toBe(true);
    for (const path of ['/karta', '/alerts']) expect(wideZoomAllowed(path)).toBe(false);
  });
});
