import { describe, expect, it } from 'vitest';
import { areaKind, summarizeAreas } from './crimeAreas';

describe('crimeAreas', () => {
  it('names the kind of area from the letter in the DeSO code', () => {
    expect(areaKind('0180C4040')).toBe('Centralort');
    expect(areaKind('1082A0010')).toBe('Landsbygd');
    expect(areaKind('1280B1010')).toBe('Tätort');
  });

  it('ranks areas by the focused groups and leaves out areas with very few crimes', () => {
    const rows = [
      { deso: '1280C1010', category: 'Stöld', reports: 20 },
      { deso: '1280C1010', category: 'Inbrott', reports: 2 },
      { deso: '1280C1020', category: 'Inbrott', reports: 6 },
      { deso: '1280C1020', category: 'Skadegörelse', reports: 4 },
      { deso: '1280C1030', category: 'Inbrott', reports: 3 },
      { deso: '', category: 'Stöld', reports: 50 },
    ];
    expect(summarizeAreas(rows).map((a) => [a.deso, a.total, a.top])).toEqual([['1280C1010', 22, 'Stöld'], ['1280C1020', 10, 'Inbrott']]);
    expect(summarizeAreas(rows, ['Inbrott', 'Skadegörelse']).map((a) => [a.deso, a.focus, a.top])).toEqual([['1280C1020', 10, 'Inbrott'], ['1280C1010', 2, 'Inbrott']]);
  });
});
