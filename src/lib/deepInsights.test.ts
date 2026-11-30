import { describe, expect, it } from 'vitest';
import { areaCounts, busiestWindow, categoryOf, deepInsights, weekHourGrid, type Insight } from './deepInsights';

const NOW = new Date(2026, 10, 30, 12, 0).getTime();
const DAY = 86_400_000;
const at = (daysAgo: number, hour: number) => { const d = new Date(NOW - daysAgo * DAY); d.setHours(hour, 0, 0, 0); return d.getTime(); };
const text = (i: Insight) => i.parts.map((p) => ('b' in p ? p.b : p.t)).join('');

describe('Djupanalys in plain words', () => {
  it('says how the last week compares with the one before, and which kind changed most', () => {
    const events = [
      ...Array.from({ length: 12 }, (_, i) => ({ at: at(i % 6 + 0.5, 23), category: 'Inbrott' })),
      ...Array.from({ length: 6 }, (_, i) => ({ at: at(8 + (i % 5), 14), category: 'Inbrott' })),
      ...Array.from({ length: 4 }, (_, i) => ({ at: at(9 + i, 10), category: 'Stöld' })),
    ];
    const lines = deepInsights({ events, days: 30, now: NOW }).map(text);
    expect(lines[0]).toBe('Händelserna har ökat 20 % senaste 7 dagarna jämfört med veckan innan (12 mot 10).');
    expect(lines[1]).toBe('Inbrott +100 % senaste veckan (12 mot 6).');
    expect(lines).toContain('Vanligast: Inbrott, 82 % av händelserna.');
  });

  it('says what is most common and when, the busiest weekday, the night and where', () => {
    // 20 robberies, 16 of them between 22 and 03, mostly on one weekday
    const events = Array.from({ length: 20 }, (_, i) => ({ at: at((i % 4) * 7 + 1, i < 16 ? [22, 23, 0, 1, 2][i % 5] : 13), category: 'Rån' }));
    const lines = deepInsights({ events, days: 30, now: NOW, topArea: { name: 'Fisksätra', count: 9, known: 20 } }).map(text);
    expect(lines).toContain('Vanligast: Rån, 100 % av händelserna.');
    expect(lines).toContain('Rån: 8 av 10 sker mellan kl 21 och 03.');
    expect(lines.some((l) => /^Flest händelser på [a-zåäö]+dagar, 100 % av veckans\.$/.test(l))).toBe(true);
    expect(lines).toContain('Mest i Fisksätra: 9 av 20 händelser med känd plats.');
    expect(lines.length).toBeLessThanOrEqual(5);
  });

  it('says nothing about trends for a short period, and nothing at all without events', () => {
    const events = Array.from({ length: 10 }, (_, i) => ({ at: at(0, i), category: 'Trafikolycka' }));
    expect(deepInsights({ events, days: 1, now: NOW }).map((i) => i.icon)).not.toContain('up');
    expect(deepInsights({ events: [], days: 30, now: NOW })).toEqual([]);
  });

  it('finds the busiest six hours across midnight', () => {
    expect(busiestWindow([23, 23, 0, 1, 2, 12])).toEqual({ from: 21, share: 5 / 6 });
  });

  it('lays the week out Monday first, hour by hour', () => {
    const monday9 = new Date(2026, 10, 30, 9).getTime(); // a Monday
    const sunday23 = new Date(2026, 10, 29, 23).getTime();
    const grid = weekHourGrid([{ at: monday9, category: null }, { at: sunday23, category: null }]);
    expect(grid[0][9]).toBe(1);
    expect(grid[6][23]).toBe(1);
    expect(grid.flat().reduce((a, b) => a + b, 0)).toBe(2);
  });

  it('counts by area, most first, with what is most common there', () => {
    expect(areaCounts(['Boo', 'Boo', null, 'Älta'], ['Inbrott', 'Inbrott', 'Rån', 'Stöld'])).toEqual({
      areas: [{ name: 'Boo', count: 2, top: 'Inbrott' }, { name: 'Älta', count: 1, top: 'Stöld' }],
      unknown: 1,
    });
    expect(categoryOf('Sammanfattning natt')).toBeNull();
    expect(categoryOf(' Inbrott ')).toBe('Inbrott');
  });
});
