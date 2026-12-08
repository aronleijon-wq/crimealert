import { describe, expect, it } from 'vitest';
import { concentration, delaysFor, lateShare, policeFound, risingAreas } from './reportInsights';

const area = (id: string, focus: number) => ({ id, name: `Område ${id}`, total: focus, focus, top: 'Skadegörelse' });

describe('reportInsights', () => {
  it('tells how much of the crime gathers in the ten worst areas', () => {
    const areas = [...Array.from({ length: 10 }, (_, i) => area(`a${i}`, 10)), ...Array.from({ length: 20 }, (_, i) => area(`b${i}`, 5))];
    expect(concentration(areas)).toEqual({ share: 50, top: 10, areas: 30, total: 200, names: ['Område a0', 'Område a1', 'Område a2'] });
    // Too few areas for the share to mean anything
    expect(concentration(areas.slice(0, 12))).toBeNull();
  });

  it('finds areas that clearly rise, not small swings', () => {
    const now = [area('x', 20), area('y', 12), area('z', 9), area('n', 11)];
    const before = [area('x', 10), area('y', 10), area('z', 2)];
    expect(risingAreas(now, before)).toEqual([
      { name: 'Område n', now: 11, before: 0, change: null },
      { name: 'Område x', now: 20, before: 10, change: 100 },
    ]);
  });

  it('shows the share reported late for the kinds the reader cares about', () => {
    const rows = [
      { category: 'Inbrott', crime: '0825 Stöld genom inbrott från källare, vind', reports: 50, dated: 50, late: 22 },
      { category: 'Skadegörelse', crime: '1209 Skadegörelse, övrigt klotter', reports: 40, dated: 40, late: 26 },
      { category: 'Stöld', crime: '9829 Cykelstöld', reports: 5, dated: 5, late: 1 },
    ];
    const delays = delaysFor('fastighet', rows);
    expect(delays.map((d) => [d.label, d.share])).toEqual([['Klotter', 65], ['Inbrott och stölder i källare och vind', 44]]);
    expect(delays[1].advice).toMatch(/ronder i källare/);
    expect(lateShare(rows)).toBe(52);
    expect(lateShare([])).toBeNull();
  });

  it('counts the crimes Polisen mostly finds itself', () => {
    expect(policeFound([
      { list_date: '2026-11-01', category: 'Narkotika', crime: 'Narkotikastrafflagen, innehav', reports: 7 },
      { list_date: '2026-11-01', category: 'Trafikbrott', crime: 'Rattfylleri', reports: 2 },
      { list_date: '2026-11-01', category: 'Våld', crime: 'Misshandel, ej grov', reports: 9 },
    ])).toBe(9);
  });
});
