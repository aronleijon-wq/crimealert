// Polisens dygnslistor on the site's pages: the sums kommun_reported_week, kommun_reported_month and
// reported_crime_details return, turned into what the sections show.
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';

export interface WeekRow { week_from: string; week_to: string; category: string; reports: number; previous: number; riket: number }
export interface MonthCountRow { category: string; reports: number; previous: number; lists: number; previous_lists: number }
export interface DetailRow { list_date: string; category: string; crime: string; reports: number }

export interface CategoryCount { category: string; reports: number }

const SWEDEN_POPULATION = Object.values(KOMMUN_POPULATION).reduce((a, b) => a + b, 0);

const byCount = (a: CategoryCount, b: CategoryCount) => b.reports - a.reports || a.category.localeCompare(b.category, 'sv');

/** Reports per 10 000 inhabitants, one decimal */
export const perTenThousand = (reports: number, population: number) => (population > 0 ? Math.round((reports / population) * 100_000) / 10 : null);

/** Change in percent, or null when there is nothing to compare with */
export const changePercent = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

export interface WeekSummary {
  from: string;
  to: string;
  total: number;
  previous: number;
  change: number | null;
  perTenK: number | null;
  riketPerTenK: number | null;
  categories: CategoryCount[];
}

/** The municipality's newest week of reports, or null when the lists hold nothing for it */
export function summarizeWeek(rows: WeekRow[], kommun: string): WeekSummary | null {
  if (!rows.length) return null;
  const total = rows.reduce((n, r) => n + r.reports, 0);
  if (!total) return null;
  const previous = rows.reduce((n, r) => n + r.previous, 0);
  const riket = rows.reduce((n, r) => n + r.riket, 0);
  return {
    from: rows[0].week_from.slice(0, 10),
    to: rows[0].week_to.slice(0, 10),
    total,
    previous,
    change: changePercent(total, previous),
    perTenK: perTenThousand(total, KOMMUN_POPULATION[kommun] ?? 0),
    riketPerTenK: perTenThousand(riket, SWEDEN_POPULATION),
    categories: rows.filter((r) => r.reports > 0).map((r) => ({ category: r.category, reports: r.reports })).sort(byCount),
  };
}

export interface MonthSummary {
  total: number;
  previous: number;
  /** Only when both months are whole: a month with half its lists would look like a fall */
  change: number | null;
  perTenK: number | null;
  lists: number;
  categories: CategoryCount[];
}

/** Polisen sends a list each weekday (Monday's holds the weekend): a month has 20 to 23 */
export const WHOLE_MONTH_LISTS = 19;

/** A month's reports in the municipality, or null when the lists hold nothing for it */
export function summarizeMonth(rows: MonthCountRow[], kommun: string): MonthSummary | null {
  const total = rows.reduce((n, r) => n + r.reports, 0);
  if (!total) return null;
  const previous = rows.reduce((n, r) => n + r.previous, 0);
  const lists = rows[0]?.lists ?? 0;
  const whole = lists >= WHOLE_MONTH_LISTS && (rows[0]?.previous_lists ?? 0) >= WHOLE_MONTH_LISTS;
  return {
    total,
    previous,
    change: whole ? changePercent(total, previous) : null,
    perTenK: perTenThousand(total, KOMMUN_POPULATION[kommun] ?? 0),
    lists,
    categories: rows.filter((r) => r.reports > 0).map((r) => ({ category: r.category, reports: r.reports })).sort(byCount),
  };
}

export interface CategoryDetail { category: string; reports: number; crimes: { crime: string; reports: number }[] }

/** Each group with its crime codes, largest first: "Inbrott" → villa, lägenhet, källare… */
export function groupDetails(rows: DetailRow[]): CategoryDetail[] {
  const groups = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const crimes = groups.get(r.category) ?? new Map<string, number>();
    crimes.set(r.crime, (crimes.get(r.crime) ?? 0) + r.reports);
    groups.set(r.category, crimes);
  }
  return [...groups.entries()]
    .map(([category, crimes]) => ({
      category,
      reports: [...crimes.values()].reduce((a, b) => a + b, 0),
      crimes: [...crimes.entries()].map(([crime, reports]) => ({ crime, reports })).sort((a, b) => b.reports - a.reports),
    }))
    .sort(byCount);
}

/** Weekly totals per group for a trend, weeks starting on Monday */
export function weeklyTotals(rows: DetailRow[]): { week: string; reports: number }[] {
  const weeks = new Map<string, number>();
  for (const r of rows) {
    const d = new Date(`${r.list_date.slice(0, 10)}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const week = d.toISOString().slice(0, 10);
    weeks.set(week, (weeks.get(week) ?? 0) + r.reports);
  }
  return [...weeks.entries()].map(([week, reports]) => ({ week, reports })).sort((a, b) => a.week.localeCompare(b.week));
}

/** "24 nov" */
export const shortDay = (day: string) =>
  new Date(`${day.slice(0, 10)}T12:00:00Z`).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');

/** "24–30 nov" or "28 nov–4 dec" */
export function dayRange(from: string, to: string): string {
  const a = shortDay(from);
  const b = shortDay(to);
  return a.split(' ')[1] === b.split(' ')[1] ? `${a.split(' ')[0]}–${b}` : `${a}–${b}`;
}

/** The rows as CSV for a report to a kommun or a company: list date, group, crime code, reports */
export function detailsCsv(rows: DetailRow[], kommun: string): string {
  const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return [
    ['Kommun', 'Listans datum', 'Typ', 'Brottskod', 'Antal anmälningar'].join(';'),
    ...rows.map((r) => [quote(kommun), r.list_date.slice(0, 10), quote(r.category), quote(r.crime), r.reports].join(';')),
  ].join('\n');
}
