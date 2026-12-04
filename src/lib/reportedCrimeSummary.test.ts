import { describe, expect, it } from 'vitest';
import { changePercent, dayRange, detailsCsv, groupDetails, perTenThousand, summarizeMonth, summarizeWeek, weeklyTotals } from './reportedCrimeSummary';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';

const week = (category: string, reports: number, previous: number, riket: number) =>
  ({ week_from: '2026-11-24', week_to: '2026-11-30', category, reports, previous, riket });

describe('reportedCrimeSummary', () => {
  it('sums the newest week, compares with the week before and with the country', () => {
    const s = summarizeWeek([week('Stöld', 30, 40, 4000), week('Inbrott', 10, 10, 1000), week('Rån', 0, 1, 60)], 'Lund')!;
    expect(s).toMatchObject({ from: '2026-11-24', to: '2026-11-30', total: 40, previous: 51, change: -22 });
    expect(s.categories).toEqual([{ category: 'Stöld', reports: 30 }, { category: 'Inbrott', reports: 10 }]);
    expect(s.perTenK).toBe(perTenThousand(40, KOMMUN_POPULATION.Lund));
    expect(s.riketPerTenK).toBeGreaterThan(4);
    expect(s.riketPerTenK).toBeLessThan(6);
  });

  it('has nothing to show when the lists hold nothing for the municipality', () => {
    expect(summarizeWeek([], 'Lund')).toBeNull();
    expect(summarizeWeek([week('Stöld', 0, 3, 4000)], 'Lund')).toBeNull();
    expect(summarizeMonth([], 'Lund')).toBeNull();
  });

  it('sums a month and says how many lists it rests on', () => {
    const month = (lists: number, previousLists: number) => [
      { category: 'Stöld', reports: 5, previous: 0, lists, previous_lists: previousLists },
      { category: 'Inbrott', reports: 7, previous: 2, lists, previous_lists: previousLists },
    ];
    expect(summarizeMonth(month(21, 22), 'Lund'))
      .toMatchObject({ total: 12, previous: 2, change: 500, lists: 21, categories: [{ category: 'Inbrott', reports: 7 }, { category: 'Stöld', reports: 5 }] });
    // Half a month is not compared with a whole one
    expect(summarizeMonth(month(6, 22), 'Lund')!.change).toBeNull();
    expect(summarizeMonth(month(21, 4), 'Lund')!.change).toBeNull();
  });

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
});
