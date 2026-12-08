import { describe, expect, it } from 'vitest';
import { areaKind, areaProfile, loadAreaNames, summarizeAreas } from './crimeAreas';

describe('crimeAreas', () => {
  it('names the kind of area from the letter in the DeSO code', () => {
    expect(areaKind('0180C4040')).toBe('centralort');
    expect(areaKind('1082A0010')).toBe('landsbygd');
    expect(areaKind('1280B1010')).toBe('tätort');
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
    expect(summarizeAreas(rows).map((a) => [a.name, a.total, a.top])).toEqual([['1280C1010, centralort', 22, 'Stöld'], ['1280C1020, centralort', 10, 'Inbrott']]);
    expect(summarizeAreas(rows, ['Inbrott', 'Skadegörelse']).map((a) => [a.id, a.focus, a.top])).toEqual([['1280C1020', 10, 'Inbrott'], ['1280C1010', 2, 'Inbrott']]);
  });

  it('names the areas with SCB\'s RegSO and adds up the DeSO areas in each', async () => {
    const names = await loadAreaNames();
    expect(names('0180C4040')).toEqual({ id: '0180R047', name: 'Klara-Jacob' });
    // Malmö's names come without SCB's "RegSO-" in front
    expect(names('1280C1010')?.name).toBe('Tygelsjö by omland');
    expect(names('9999C0000')).toBeNull();
    const rows = [
      { deso: '1280C1010', category: 'Stöld', reports: 4 },
      { deso: '1280C1020', category: 'Stöld', reports: 3 },
      { deso: '0180C4040', category: 'Stöld', reports: 2 },
    ];
    expect(summarizeAreas(rows, [], names).map((a) => [a.name, a.total])).toEqual([['Tygelsjö by omland', 7]]);
  });

  it('shows what is reported in one area against the rest of the municipality, a difference only when it is more than chance', async () => {
    const names = await loadAreaNames();
    // Fisksätra is four DeSO areas; Älta-Erstavik is the rest of Nacka here
    const rows = [
      { deso: '0182C1120', category: 'Skadegörelse', reports: 30 },
      { deso: '0182C1130', category: 'Stöld', reports: 20 },
      { deso: '0182C1140', category: 'Våld', reports: 6 },
      { deso: '0182C1150', category: 'Övrigt', reports: 9 },
      { deso: '0182C1010', category: 'Skadegörelse', reports: 20 },
      { deso: '0182C1020', category: 'Stöld', reports: 160 },
      { deso: '0182C1031', category: 'Våld', reports: 20 },
      { deso: '0182C1032', category: 'Övrigt', reports: 40 },
    ];
    const area = areaProfile(rows, '0182R004', names)!;
    expect(area).toMatchObject({ id: '0182R004', name: 'Fisksätra', total: 65 });
    expect(area.groups).toEqual([
      { category: 'Skadegörelse', reports: 30, share: 46, restShare: 8, standing: 'vanligare' },
      { category: 'Stöld', reports: 20, share: 31, restShare: 67, standing: 'ovanligare' },
      { category: 'Våld', reports: 6, share: 9, restShare: 8, standing: null },
      // Övrigt last, and never called more or less common
      { category: 'Övrigt', reports: 9, share: 14, restShare: 17, standing: null },
    ]);
    expect(areaProfile(rows, '0180R047', names)).toBeNull();
  });
});
