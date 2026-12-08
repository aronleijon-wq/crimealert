import { describe, it, expect } from 'vitest';
import { buildReportHtml, purposePoints } from './reportPurpose';

const rows = [
  { list_date: '2026-11-24', category: 'Skadegörelse', crime: '1209 Skadegörelse, övrigt klotter', reports: 30 },
  { list_date: '2026-11-24', category: 'Inbrott', crime: '0825 Stöld genom inbrott från källare, vind', reports: 6 },
  { list_date: '2026-11-25', category: 'Våld', crime: '9381 Misshandel, ej grov', reports: 12 },
  { list_date: '2026-11-25', category: 'Inbrott', crime: '0818 Stöld genom inbrott från butik', reports: 4 },
];
const previous = [{ list_date: '2026-11-17', category: 'Skadegörelse', crime: '1209 Skadegörelse, övrigt klotter', reports: 10 }];

describe('reportPurpose', () => {
  it('raises what a property company acts on, and only rises in its own groups', () => {
    const points = purposePoints('fastighet', rows, previous);
    expect(points[0]).toBe('Skadegörelse ökade med 200 procent mot perioden innan.');
    expect(points).toContain('30 anmälningar om klotter. Snabb sanering minskar nytt klotter.');
    expect(points.some((p) => p.startsWith('6 inbrott eller stölder i källare'))).toBe(true);
    expect(points.some((p) => p.includes('Våld'))).toBe(false);
  });

  it('raises break-ins at shops and offices for a security company', () => {
    expect(purposePoints('sakerhet', rows, null)).toContain('4 inbrott i butiker, kontor och garage. Underlag för larm och ronder.');
  });

  it('builds a page with the receiver, the chosen groups and no code numbers', () => {
    const html = buildReportHtml({ purpose: 'fritt', kommun: 'Lund', population: 130_000, from: '2026-11-23', to: '2026-11-30', rows, previous: null,
      receiver: 'Lunds skolor', ownPurpose: 'Trygghet runt skolor', ownGroups: ['Våld'] });
    expect(html).toContain('Till Lunds skolor');
    expect(html).toContain('Trygghet runt skolor');
    expect(html).toContain('Misshandel, ej grov');
    expect(html).not.toContain('9381');
    expect(html).toContain('Det finns inga listor för perioden innan');
  });

  it('lists the areas with the most crimes in focus when the monthly file has them', () => {
    const areas = [
      { deso: '1281C1010', category: 'Skadegörelse', reports: 9 },
      { deso: '1281C1010', category: 'Våld', reports: 40 },
      { deso: '1281C1020', category: 'Inbrott', reports: 12 },
      { deso: '1281A0010', category: 'Inbrott', reports: 2 },
    ];
    const html = buildReportHtml({ purpose: 'fastighet', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows, previous: null, areas });
    expect(html).toContain('Områden med flest brott i fokus');
    // Ranked by the property company's groups, not by all crimes; areas with under 5 crimes left out
    expect(html.indexOf('1281C1020, centralort')).toBeLessThan(html.indexOf('1281C1010, centralort'));
    expect(html).not.toContain('1281A0010');
    // With SCB's names
    const named = buildReportHtml({ purpose: 'fastighet', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows, previous: null, areas,
      areaNames: (deso) => (deso === '1281C1020' ? { id: '1281R001', name: 'Norra Fäladen' } : null) });
    expect(named).toContain('<td>Norra Fäladen</td>');
    expect(buildReportHtml({ purpose: 'kommun', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows, previous: null })).not.toContain('Områden med flest');
  });
});
