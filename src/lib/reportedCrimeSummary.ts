// Polisen's lists of reported crimes on the site's pages (Pro): what reported_crime_months,
// reported_month_kommuner and reported_crime_details return, turned into what Djupanalys, the
// municipality pages and the monthly reports show.
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { shiftMonth } from '@/lib/monthlyReport';

export interface DetailRow { list_date: string; category: string; crime: string; reports: number }

export interface CategoryCount { category: string; reports: number }

export const SWEDEN_POPULATION = Object.values(KOMMUN_POPULATION).reduce((a, b) => a + b, 0);

const byCount = (a: CategoryCount, b: CategoryCount) => b.reports - a.reports || a.category.localeCompare(b.category, 'sv');

/** Reports per 10 000 inhabitants, one decimal */
export const perTenThousand = (reports: number, population: number) => (population > 0 ? Math.round((reports / population) * 100_000) / 10 : null);

/** Change in percent, or null when there is nothing to compare with */
export const changePercent = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** A month of dygnslistor has 20 to 23 days (Monday's list holds the weekend), the monthly file every day */
export const WHOLE_MONTH_LISTS = 19;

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

export interface CrimeHeading { crime: string; reports: number }

export const UNCLEAR = 'Otydligt';

/** Polisen's heading without its code number: "9381 Misshandel, ej grov" → "Misshandel, ej grov"; a bare number or "Övrigt" → "Otydligt" */
export function crimeHeading(crime: string): string {
  const text = crime.trim().replace(/^\d{3,5}\s*/, '').replace(/\s+/g, ' ').trim();
  if (!text || /^[\d\s.,-]*$/.test(text) || /^(övrigt|övriga|okänd|okänt|annat)\.?$/i.test(text)) return UNCLEAR;
  return text.charAt(0).toLocaleUpperCase('sv-SE') + text.slice(1);
}

/** Each group's headings, largest first, the same heading counted once and the unclear ones last */
export function headingsByGroup(rows: DetailRow[]): Record<string, CrimeHeading[]> {
  const groups: Record<string, Map<string, number>> = {};
  for (const r of rows) {
    const heading = crimeHeading(r.crime);
    const crimes = (groups[r.category] ??= new Map());
    crimes.set(heading, (crimes.get(heading) ?? 0) + r.reports);
  }
  return Object.fromEntries(Object.entries(groups).map(([category, crimes]) => [
    category,
    [...crimes.entries()].map(([crime, reports]) => ({ crime, reports }))
      .sort((a, b) => Number(a.crime === UNCLEAR) - Number(b.crime === UNCLEAR) || b.reports - a.reports || a.crime.localeCompare(b.crime, 'sv')),
  ]));
}

/** All headings in a list of rows, largest first, each with its group; the unclear ones together, last */
export function allHeadings(rows: { category: string; crime: string; reports: number }[]): (CrimeHeading & { category: string })[] {
  const byHeading = new Map<string, { category: string; reports: number }>();
  for (const r of rows) {
    const heading = crimeHeading(r.crime);
    const found = byHeading.get(heading);
    byHeading.set(heading, { category: found?.category ?? r.category, reports: (found?.reports ?? 0) + r.reports });
  }
  return [...byHeading.entries()]
    .map(([crime, { category, reports }]) => ({ crime, category: crime === UNCLEAR ? 'Övrigt' : category, reports }))
    .sort((a, b) => Number(a.crime === UNCLEAR) - Number(b.crime === UNCLEAR) || b.reports - a.reports || a.crime.localeCompare(b.crime, 'sv'));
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

/** A month uploaded: how many days it holds, and which (reported_crime_months) */
export interface MonthInfo { month: string; days: number; first_day: string; last_day: string }
/**
 * One municipality in one month (reported_month_kommuner): its reports in all and per group, and
 * the same for the month before and the same month a year earlier (0 and {} when not uploaded)
 */
export interface KommunMonthRow {
  kommun: string;
  reports: number;
  previous: number;
  last_year: number;
  categories: Record<string, number>;
  previous_categories: Record<string, number>;
  last_year_categories: Record<string, number>;
}

/** "2026-11" from a month row */
export const monthKey = (info: Pick<MonthInfo, 'month'>) => info.month.slice(0, 7);
/** Whether a month holds (nearly) every day, so that it can be compared with another */
export const isWholeMonth = (info: Pick<MonthInfo, 'days'> | undefined) => (info?.days ?? 0) >= WHOLE_MONTH_LISTS;
/** First and last day of a month, "2026-11" → ["2026-11-01", "2026-11-30"] */
export function monthBounds(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, '0')}`];
}

/** Calendar days in a month, "2026-11" → 30 */
export const daysInMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** The month a month is compared with: the same month a year earlier when it is uploaded, else the month before */
export interface Baseline {
  kind: 'year' | 'month';
  /** "2025-11" */
  month: string;
  /** Calendar days in the month shown divided by those in the baseline, so 30 days of November compare fairly with 31 of October */
  dayRatio: number;
}

/** Null when the month or both possible baselines are incomplete: part of a month says nothing about change */
export function baselineFor(month: string, months: MonthInfo[]): Baseline | null {
  const whole = (key: string) => isWholeMonth(months.find((m) => monthKey(m) === key));
  if (!whole(month)) return null;
  const year = shiftMonth(month, -12);
  const before = shiftMonth(month, -1);
  const pick = whole(year) ? { kind: 'year' as const, month: year } : whole(before) ? { kind: 'month' as const, month: before } : null;
  return pick && { ...pick, dayRatio: daysInMonth(month) / daysInMonth(pick.month) };
}

/** The baseline's total and groups in a row */
export const baseCount = (r: KommunMonthRow, base: Baseline) => (base.kind === 'year' ? r.last_year : r.previous);
export const baseGroups = (r: KommunMonthRow, base: Baseline) => (base.kind === 'year' ? r.last_year_categories : r.previous_categories);

/** Change from b to a in percent, per calendar day; null when there is nothing to compare with */
export const changeOver = (a: number, b: number, dayRatio: number) => (b > 0 ? Math.round((a / (b * dayRatio) - 1) * 100) : null);

/** Municipalities with fewer reports than this are left out of the ranking: a few crimes in a small place say little */
export const MIN_RANKED_REPORTS = 10;

export interface KommunRank {
  kommun: string;
  reports: number;
  perTenK: number;
  /** Its commonest group, and that group's share of its reports */
  top: string;
  topShare: number;
  /** The group that is a clearly larger part of its crimes than of the country's, if any */
  standout: string | null;
  /** Against the baseline, per day, when there is one */
  change: number | null;
  rank: number;
}

export interface KommunComparison {
  /** Ranked by reports per 10 000 inhabitants, the most first */
  ranked: KommunRank[];
  /** The country's reports per 10 000 inhabitants in the same group */
  riketPerTenK: number | null;
  riketReports: number;
}

/** The municipalities ranked by reports per 10 000 inhabitants, for all crimes or one group */
export function compareKommuner(rows: KommunMonthRow[], category: string | null, base: Baseline | null): KommunComparison {
  const count = (r: KommunMonthRow) => (category ? r.categories[category] ?? 0 : r.reports);
  const before = (r: KommunMonthRow, b: Baseline) => (category ? baseGroups(r, b)[category] ?? 0 : baseCount(r, b));
  const riketReports = rows.reduce((n, r) => n + count(r), 0);
  const totals = countryTotals(rows);
  const ranked = rows
    .filter((r) => KOMMUN_POPULATION[r.kommun] && count(r) >= MIN_RANKED_REPORTS)
    .map((r) => {
      const [top, topCount] = Object.entries(r.categories).filter(([g]) => g !== 'Övrigt').sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
      return {
        kommun: r.kommun,
        reports: count(r),
        perTenK: perTenThousand(count(r), KOMMUN_POPULATION[r.kommun]) ?? 0,
        top,
        topShare: r.reports ? Math.round((topCount / r.reports) * 100) : 0,
        standout: standout(r, totals)?.category ?? null,
        change: base ? changeOver(count(r), before(r, base), base.dayRatio) : null,
        rank: 0,
      };
    })
    .sort((a, b) => b.perTenK - a.perTenK || b.reports - a.reports || a.kommun.localeCompare(b.kommun, 'sv'))
    .map((r, i) => ({ ...r, rank: i + 1 }));
  return { ranked, riketPerTenK: perTenThousand(riketReports, SWEDEN_POPULATION), riketReports };
}

/** The country's reports per group, and in all */
export function countryTotals(rows: KommunMonthRow[]): { total: number; groups: Record<string, number> } {
  const groups: Record<string, number> = {};
  rows.forEach((r) => Object.entries(r.categories).forEach(([g, n]) => { groups[g] = (groups[g] ?? 0) + n; }));
  return { total: rows.reduce((n, r) => n + r.reports, 0), groups };
}

/** A group must be at least this much larger a part of a municipality's crimes than of the country's to stand out */
export const STANDOUT_RATIO = 1.3;

export interface Standout { category: string; share: number; riketShare: number }

/**
 * What sets a municipality apart: the group that makes up the largest part of its crimes compared
 * with the country's (12 % of its crimes against 7 % in the country), whatever its level of crime.
 * Null when nothing stands out clearly, or the group has a handful of reports.
 */
export function standout(row: KommunMonthRow, country: { total: number; groups: Record<string, number> }): Standout | null {
  if (!row.reports || !country.total) return null;
  let best: Standout | null = null;
  let bestRatio = STANDOUT_RATIO;
  for (const [category, n] of Object.entries(row.categories)) {
    if (category === 'Övrigt' || n < MIN_RANKED_REPORTS || !country.groups[category]) continue;
    const share = n / row.reports;
    const riketShare = country.groups[category] / country.total;
    if (share / riketShare >= bestRatio) {
      bestRatio = share / riketShare;
      best = { category, share: Math.round(share * 100), riketShare: Math.round(riketShare * 100) };
    }
  }
  return best;
}

export interface GroupVsRiket { category: string; reports: number; perTenK: number | null; riketPerTenK: number | null; diff: number | null }

/** Each group in one municipality against the whole country, per 10 000 inhabitants; diff 0.25 = 25 % more */
export function kommunVsRiket(rows: KommunMonthRow[], kommun: string): GroupVsRiket[] {
  const own = rows.find((r) => r.kommun === kommun);
  if (!own) return [];
  const population = KOMMUN_POPULATION[kommun] ?? 0;
  return Object.entries(own.categories)
    .map(([category, reports]) => {
      const riket = perTenThousand(rows.reduce((n, r) => n + (r.categories[category] ?? 0), 0), SWEDEN_POPULATION);
      const mine = perTenThousand(reports, population);
      return { category, reports, perTenK: mine, riketPerTenK: riket, diff: mine !== null && riket ? (mine - riket) / riket : null };
    })
    // "Övrigt" says the least, so it comes last
    .sort((a, b) => Number(a.category === 'Övrigt') - Number(b.category === 'Övrigt') || b.reports - a.reports || a.category.localeCompare(b.category, 'sv'));
}
