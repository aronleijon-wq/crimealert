import { describe, expect, it } from 'vitest';
import { changePercent, compareKommuner, countryTotals, standout, dayRange, detailsCsv, groupDetails, isWholeMonth, kommunVsRiket, MIN_RANKED_REPORTS, monthBounds, perTenThousand, weeklyTotals, type KommunMonthRow } from './reportedCrimeSummary';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';

describe('reportedCrimeSummary', () => {
  it('counts per 10 000 and in percent', () => {
    expect(perTenThousand(25, 100_000)).toBe(2.5);
    expect(perTenThousand(1, 0)).toBeNull();
    expect(changePercent(15, 10)).toBe(50);
    expect(changePercent(3, 0)).toBeNull();
  });

  it('groups the crime codes under their group, and sums weeks from Monday', () => {
    const rows = [
      { list_date: '2026-11-24', category: 'Inbrott', crime: 'Stöld genom inbrott från källare, vind', reports: 3 },
      { list_date: '2026-11-30', category: 'Inbrott', crime: 'Inbrottsstöld, fullbordat, i villa/radhus', reports: 4 },
      { list_date: '2026-12-01', category: 'Inbrott', crime: 'Stöld genom inbrott från källare, vind', reports: 2 },
      { list_date: '2026-12-01', category: 'Stöld', crime: 'Stöld, utan inbrott, annan stöld', reports: 1 },
    ];
    expect(groupDetails(rows)).toEqual([
      { category: 'Inbrott', reports: 9, crimes: [{ crime: 'Stöld genom inbrott från källare, vind', reports: 5 }, { crime: 'Inbrottsstöld, fullbordat, i villa/radhus', reports: 4 }] },
      { category: 'Stöld', reports: 1, crimes: [{ crime: 'Stöld, utan inbrott, annan stöld', reports: 1 }] },
    ]);
    expect(weeklyTotals(rows)).toEqual([{ week: '2026-11-23', reports: 3 }, { week: '2026-11-30', reports: 7 }]);
  });

  it('writes date ranges and CSV', () => {
    expect(dayRange('2026-11-24', '2026-11-30')).toBe('24–30 nov');
    expect(dayRange('2026-11-28', '2026-12-04')).toBe('28 nov–4 dec');
    expect(detailsCsv([{ list_date: '2026-11-24', category: 'Stöld', crime: 'Stöld, "annan"', reports: 2 }], 'Lund'))
      .toBe('Kommun;Listans datum;Typ;Brottskod;Antal anmälningar\n"Lund";2026-11-24;"Stöld";"Stöld, ""annan""";2');
  });

  it('knows the days of a month and whether it is whole', () => {
    expect(monthBounds('2026-11')).toEqual(['2026-11-01', '2026-11-30']);
    expect(monthBounds('2028-02')).toEqual(['2028-02-01', '2028-02-29']);
    expect(isWholeMonth({ days: 30 })).toBe(true);
    expect(isWholeMonth({ days: 6 })).toBe(false);
    expect(isWholeMonth(undefined)).toBe(false);
  });

  const row = (r: Pick<KommunMonthRow, 'kommun' | 'reports' | 'previous' | 'categories'>): KommunMonthRow => ({ last_year: 0, previous_categories: {}, last_year_categories: {}, ...r });
  const kommuner = [
    row({ kommun: 'Lund', reports: 300, previous: 250, categories: { Stöld: 150, Inbrott: 60, Övrigt: 90 } }),
    row({ kommun: 'Malmö', reports: 900, previous: 1000, categories: { Stöld: 400, Våld: 200, Övrigt: 300 } }),
    row({ kommun: 'Bjurholm', reports: MIN_RANKED_REPORTS - 1, previous: 2, categories: { Stöld: MIN_RANKED_REPORTS - 1 } }),
  ];

  it('ranks the municipalities per 10 000 inhabitants, leaving out those with a handful of reports', () => {
    const october = { kind: 'month' as const, month: '2026-10', dayRatio: 1 };
    const all = compareKommuner(kommuner, null, october);
    expect(all.ranked.map((r) => r.kommun)).toEqual(['Malmö', 'Lund']);
    expect(all.ranked[0]).toMatchObject({ rank: 1, reports: 900, top: 'Stöld', topShare: 44, change: -10 });
    expect(all.riketReports).toBe(1209);
    expect(compareKommuner(kommuner, null, null).ranked[0].change).toBeNull();
    const inbrott = compareKommuner(kommuner, 'Inbrott', october);
    expect(inbrott.ranked.map((r) => [r.kommun, r.reports, r.change])).toEqual([['Lund', 60, null]]);
  });

  it('sets each group in a municipality against the whole country', () => {
    const lund = kommunVsRiket(kommuner, 'Lund');
    expect(lund.map((g) => g.category)).toEqual(['Stöld', 'Inbrott', 'Övrigt']);
    expect(lund[1].diff).toBeGreaterThan(5);
    expect(kommunVsRiket(kommuner, 'Gotland')).toEqual([]);
  });

  it('finds what sets a municipality apart from the country, whatever its level of crime', () => {
    const country = countryTotals(kommuner);
    // Inbrott is 20 % of Lund's crimes and 5 % of the country's
    expect(standout(kommuner[0], country)).toEqual({ category: 'Inbrott', share: 20, riketShare: 5 });
    expect(standout(kommuner[1], country)).toMatchObject({ category: 'Våld' });
    // Nothing clearly larger than in the country, or too few reports
    expect(standout(row({ kommun: 'Lund', reports: 100, previous: 0, categories: { Stöld: 50, Övrigt: 50 } }), country)).toBeNull();
    expect(standout(kommuner[2], country)).toBeNull();
    expect(compareKommuner(kommuner, null, null).ranked.map((r) => r.standout)).toEqual(['Våld', 'Inbrott']);
  });
});

describe("Polisen's headings in a group", () => {
  it('leaves out the code number and calls a bare number or "Övrigt" unclear', async () => {
    const { crimeHeading } = await import('./reportedCrimeSummary');
    expect(crimeHeading('9381 Misshandel, ej grov, mot kvinna 18 år eller äldre')).toBe('Misshandel, ej grov, mot kvinna 18 år eller äldre');
    expect(crimeHeading('hemfridsbrott')).toBe('Hemfridsbrott');
    expect(crimeHeading('0899')).toBe('Otydligt');
    expect(crimeHeading('4899 Övrigt')).toBe('Otydligt');
    expect(crimeHeading('')).toBe('Otydligt');
  });

  it('counts the same heading once per group, largest first and the unclear ones last', async () => {
    const { headingsByGroup } = await import('./reportedCrimeSummary');
    const row = (category: string, crime: string, reports: number) => ({ list_date: '2026-11-01', category, crime, reports });
    expect(headingsByGroup([
      row('Övrigt', '0899', 9), row('Övrigt', '4801 Hemfridsbrott', 2), row('Övrigt', '4801 Hemfridsbrott', 3),
      row('Övrigt', '9302 Djurplågeri', 4), row('Inbrott', '9801 Inbrottsstöld, i villa', 1),
    ])).toEqual({
      Övrigt: [{ crime: 'Hemfridsbrott', reports: 5 }, { crime: 'Djurplågeri', reports: 4 }, { crime: 'Otydligt', reports: 9 }],
      Inbrott: [{ crime: 'Inbrottsstöld, i villa', reports: 1 }],
    });
  });
});
