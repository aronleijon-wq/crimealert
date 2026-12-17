import { describe, expect, it } from 'vitest';
import { gridSize, heatAreas, heatCells, heatColor, heatKernel, heatLevel, heatMonthLabel, heatPalette, heatPeaks, heatPlace, heatRadius, heatScale, heatStrength, latitudeAt, mercator, niceNumber, pixelsPerKm, stepLabel } from './heatmap';

describe('the heat map, without a map', () => {
  it('places an area on the flat map as MapKit does', () => {
    expect(mercator(0, 0)).toEqual({ x: 0.5, y: 0.5 });
    const sthlm = mercator(59.33, 18.07);
    expect(sthlm.x).toBeCloseTo(0.55019, 4);
    expect(sthlm.y).toBeCloseTo(0.29408, 4);
  });

  it('keeps only the areas the place file knows', () => {
    const areas = heatAreas({ '0180C4040': 162, '9999A0000': 40, '0181A0001': 0 }, { '0180C4040': [59.33, 18.07], '0181A0001': [59.2, 17.6] });
    expect(areas.map((a) => [a.deso, a.reports])).toEqual([['0180C4040', 162]]);
  });

  it('names how far out the map is', () => {
    expect(heatLevel(15)).toBe('Sverige');
    expect(heatLevel(3)).toBe('Län');
    expect(heatLevel(0.8)).toBe('Kommun');
    expect(heatLevel(0.1)).toBe('Område');
  });

  it('sets the scale from the hottest places, in even numbers', () => {
    expect(niceNumber(870, true)).toBe(1000);
    expect(niceNumber(1200, true)).toBe(2000);
    expect(niceNumber(2400, true)).toBe(2500);
    expect(niceNumber(1400)).toBe(1000);
    const everywhere = Array.from({ length: 100 }, (_, i) => i * 9);
    expect(heatScale(everywhere, [], 'Sverige')).toEqual({ max: 1000, steps: [1000, 500, 300, 200, 100], level: 'Sverige' });
    // A busy view raises it, a quiet one never takes it below the whole country's
    expect(heatScale(everywhere, Array(50).fill(4000), 'Kommun').max).toBe(5000);
    expect(heatScale(everywhere, [3, 4], 'Kommun').max).toBe(1000);
    expect(heatScale([2, 3], [], 'Område')).toMatchObject({ max: 10, steps: [10, 5, 3, 2, 1] });
    expect(heatScale(Array(10).fill(4800), [], 'Län').steps).toEqual([5000, 2500, 1500, 1000, 500]);
  });

  it('spreads a glow softly to nothing at its edge, and adds up neighbours', () => {
    expect(heatKernel(0)).toBe(1);
    expect(heatKernel(0.25)).toBeGreaterThan(heatKernel(0.5));
    expect(heatKernel(1)).toBe(0);
    const peaks = heatPeaks([{ x: 0, y: 0, reports: 100, desos: ['a'] }, { x: 0.5, y: 0, reports: 100, desos: ['b'] }, { x: 9, y: 9, reports: 10, desos: ['c'] }], 1);
    expect(peaks[0]).toBeCloseTo(100 + 100 * heatKernel(0.25), 6);
    expect(peaks[2]).toBe(10);
  });

  it('sums the areas per square of a grid that lies still on the map', () => {
    const areas = heatAreas({ a: 100, b: 300, c: 50 }, { a: [59.3, 18.0], b: [59.3, 18.02], c: [57.7, 11.97] });
    const size = gridSize(20, 4096);
    const cells = heatCells(areas, size);
    expect(cells).toHaveLength(2);
    const sthlm = cells.find((c) => c.reports === 400)!;
    expect(sthlm.desos).toEqual(['a', 'b']);
    expect(sthlm.x).toBeCloseTo((areas[0].x * 100 + areas[1].x * 300) / 400, 9);
    expect(gridSize(20, 4096)).toBe(gridSize(22, 4096));
    expect(latitudeAt(mercator(59.3, 18).y)).toBeCloseTo(59.3, 6);
    // Stockholm at the zoom where Sweden fills a phone: about a quarter of a pixel per kilometre
    expect(pixelsPerKm(5000, mercator(59.3, 18).y)).toBeCloseTo(0.2448, 3);
  });

  it('names a tapped glow by its neighbourhood or its municipalities', () => {
    const n: Record<string, string> = { '0180C1010': 'Södermalm', '0180C1020': 'Södermalm', '0184C1010': 'Solna centrum' };
    const reports: Record<string, number> = { '0180C1010': 20, '0180C1020': 10, '0184C1010': 40, '0186A0010': 5 };
    const k = { '0180': 'Stockholm', '0184': 'Solna', '0186': 'Lidingö' };
    const place = (d: string[]) => heatPlace(d, (x) => reports[x], (x) => n[x] ?? null, k);
    expect(place(['0180C1010', '0180C1020'])).toBe('Södermalm, Stockholm');
    expect(place(['0180C1010', '0184C1010'])).toBe('Solna och Stockholm');
    expect(place(['0180C1010', '0184C1010', '0186A0010'])).toBe('Solna, Stockholm med flera');
    expect(place(['0186A0010'])).toBe('Lidingö');
  });

  it('shines strongest at the scale’s top, and still shows a little', () => {
    const tier = heatScale([1000], [], 'Sverige');
    expect(heatStrength(1000, tier)).toBe(1);
    expect(heatStrength(4000, tier)).toBe(1);
    expect(heatStrength(10, tier)).toBeCloseTo(0.01 ** 0.6, 5);
    expect(heatRadius(0.2)).toBe(18);
    expect(heatRadius(100)).toBe(90);
  });

  it('runs from see-through over pale yellow to deep red', () => {
    const p = heatPalette();
    expect(p[3]).toBe(0);
    expect(p[255 * 4]).toBe(205);
    expect(p[255 * 4 + 3]).toBe(216);
    expect(heatColor(1)).toBe('rgb(205, 10, 48)');
    expect(stepLabel(1000, true)).toBe('1\u00a0000+');
    expect(heatMonthLabel('2026-11-01')).toBe('november 2026');
  });
});
