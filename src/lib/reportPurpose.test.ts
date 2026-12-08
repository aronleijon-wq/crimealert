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
    expect(html).toContain('Var brotten sker');
    // Ranked by the property company's groups, not by all crimes; areas with under 5 crimes left out
    expect(html.indexOf('1281C1020, centralort')).toBeLessThan(html.indexOf('1281C1010, centralort'));
    expect(html).not.toContain('1281A0010');
    // With SCB's names
    const named = buildReportHtml({ purpose: 'fastighet', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows, previous: null, areas,
      areaNames: (deso) => (deso === '1281C1020' ? { id: '1281R001', name: 'Norra Fäladen' } : null) });
    expect(named).toContain('<td>Norra Fäladen</td>');
    expect(buildReportHtml({ purpose: 'kommun', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows, previous: null })).not.toContain('Var brotten sker');
  });

  it('adds where crime gathers, rising areas and late reports to the points', () => {
    // 30 areas: ten with 10 crimes in focus, twenty with 5
    const areas = Array.from({ length: 30 }, (_, i) => ({ deso: `1281C${String(1000 + i * 10)}`, category: 'Skadegörelse', reports: i < 10 ? 10 : 5 }));
    // The same as before, except the first area that rose from 2
    const previousAreas = areas.map((a, i) => ({ ...a, reports: i === 0 ? 2 : a.reports }));
    const delays = [{ category: 'Inbrott', crime: '0825 Stöld genom inbrott från källare, vind', reports: 50, dated: 50, late: 22 }];
    const html = buildReportHtml({ purpose: 'fastighet', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows, previous: null, areas, previousAreas, delays });
    expect(html).toContain('50 procent av brotten i fokus skedde i 10 av kommunens 30 områden');
    expect(html).toContain('<h2>Områden som ökar</h2>');
    expect(html).toContain('ökade från 2 till 10 brott i fokus');
    expect(html).toContain('<h2>Hur sent brotten anmäls</h2>');
    expect(html).toContain('44 procent av inbrott och stölder i källare och vind anmäldes mer än en vecka efter brottet. Gå ronder');
  });

  it('tells a kommun which crimes Polisen mostly finds itself', () => {
    const withDrugs = [...rows, { list_date: '2026-11-25', category: 'Narkotika', crime: 'Narkotikastrafflagen, innehav', reports: 20 }];
    expect(buildReportHtml({ purpose: 'kommun', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows: withDrugs, previous: null }))
      .toContain('20 brott (28 procent) är sådana som oftast upptäcks av Polisen själv');
  });

  it('compares with other kommuner and shows when Polisen\'s events happen', () => {
    const stats = [
      { kommun: 'Lund', category: 'Våld', reports: 400 },
      { kommun: 'Malmö', category: 'Våld', reports: 300 },
      { kommun: 'Stockholm', category: 'Våld', reports: 900 },
    ];
    const events = [
      ...Array.from({ length: 25 }, (_, i) => ({ happened: `2026-11-07T23:${String(i).padStart(2, '0')}:00`, has_time: true, category: 'Bråk', area: 'Lund', title: '7 november 23.00, Bråk, Lund' })),
      { happened: '2026-11-08T01:10:00', has_time: true, category: 'Skottlossning', area: 'Lund', title: '8 november 01.10, Skottlossning, Lund' },
    ];
    const html = buildReportHtml({ purpose: 'kommun', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows, previous: null, stats, events });
    expect(html).toContain('<h2>Jämfört med andra</h2>');
    expect(html).toMatch(/plats \d+ av 290/);
    expect(html).toContain('<h2>Polisens händelser</h2>');
    expect(html).toContain('26 händelser i Lund');
    expect(html).toContain('Skottlossning, Lund');
  });

  it('suggests measures with steps and who owns them, and profiles the most hit areas', () => {
    const many = [
      { list_date: '2026-11-03', category: 'Skadegörelse', crime: 'Skadegörelse, övrigt klotter', reports: 60 },
      ...rows,
    ];
    const areas = Array.from({ length: 30 }, (_, i) => ({ deso: `1281C${String(1000 + i).padStart(4, '0')}`, category: i === 0 ? 'Skadegörelse' : 'Stöld', reports: i === 0 ? 60 : 4 }));
    const html = buildReportHtml({ purpose: 'kommun', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows: many, previous: null, areas });
    expect(html).toContain('<h2>Förslag på åtgärder</h2>');
    expect(html).toContain('Sanera klotter snabbt');
    expect(html).toContain('<b>Vem:</b>');
    expect(html).toContain('<h2>De mest drabbade områdena</h2>');
    expect(buildReportHtml({ purpose: 'fritt', kommun: 'Lund', population: 130_000, from: '2026-11-01', to: '2026-11-30', rows: many, previous: null })).not.toContain('Förslag på åtgärder');
  });
});
