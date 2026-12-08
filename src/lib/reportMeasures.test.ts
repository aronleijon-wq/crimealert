import { describe, expect, it } from 'vitest';
import { reportMeasures, type MeasureSignals } from './reportMeasures';

const row = (category: string, crime: string, reports: number) => ({ list_date: '2026-11-01', category, crime, reports });

const base: MeasureSignals = {
  purpose: 'kommun', kommun: 'Lund', focusWord: 'brotten i fokus', rows: [], gathered: null, rising: [], above: [], delays: [], timing: null, notable: 0, hotspots: [],
};

describe('reportMeasures', () => {
  it('suggests nothing when the numbers show no clear pattern', () => {
    expect(reportMeasures({ ...base, rows: [row('Skadegörelse', 'Skadegörelse, övrigt klotter', 5)] })).toEqual([]);
  });

  it('starts in the most hit areas and says what stands out in each', () => {
    const more = [{ category: 'Skadegörelse', reports: 50, share: 49, restShare: 16, standing: 'vanligare' as const }];
    const [first] = reportMeasures({
      ...base,
      gathered: { share: 40, top: 10, areas: 60, total: 500, names: ['A', 'B', 'C'] },
      hotspots: [{ name: 'Möllevången', total: 100, groups: more, more }],
    });
    expect(first.title).toBe('Börja i de mest drabbade områdena');
    expect(first.why).toContain('40 procent av brotten i fokus');
    expect(first.why).toContain('skadegörelse i Möllevången');
    expect(first.who).toContain('trygghetssamordnare');
  });

  it('ties each pattern to steps with the period\'s numbers', () => {
    const rows = [
      row('Skadegörelse', 'Skadegörelse, övrigt klotter', 40),
      row('Våld', 'Misshandel, ej grov, mot kvinna 18 år eller äldre, är eller har varit närstående genom parrelation, inomhus', 12),
      row('Våld', 'Misshandel, ej grov, mot pojke 7-14 år, bekant med offret, inomhus', 11),
    ];
    const delays = [{ label: 'Klotter', dated: 40, late: 30, share: 75 }];
    const m = reportMeasures({ ...base, rows, delays });
    expect(m.map((x) => x.key)).toEqual(['klotter', 'nara', 'barn']);
    expect(m[0].why).toBe('40 anmälningar om klotter. 75 procent anmäldes mer än en vecka efter att det skedde.');
    expect(m.every((x) => x.steps.length > 0 && x.who)).toBe(true);
  });

  it('speaks to the reader: a property company gets its own steps, not the kommun\'s', () => {
    const rows = [row('Inbrott', 'Stöld genom inbrott från källare, vind', 20), row('Skadegörelse', 'Skadegörelse, övrigt klotter', 25)];
    const m = reportMeasures({ ...base, purpose: 'fastighet', rows });
    expect(m.map((x) => x.key)).toEqual(['klotter', 'kallare']);
    expect(m[1].steps.join(' ')).toContain('ronder');
    expect(reportMeasures({ ...base, purpose: 'fritt', rows })).toHaveLength(0);
  });
});
