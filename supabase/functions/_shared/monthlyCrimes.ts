// The month's reported crimes for the monthly e-mail (lifecycle-emails, mode "monthly"): one
// kommun's or the whole country's crimes from Polisen's list (reported_crime_month_sums), set
// against the events Polisen published there the same month (police_events_archive).

import { KOMMUN_POPULATION } from './data/population.ts';
import { kommunMatcher } from './notifications.ts';

export interface SumRow { month: string; kommun: string; category: string; reports: number }
export interface DayRow { month: string; days: number }
export interface ArchiveEvent { area: string | null; original_type: string | null }

const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
/** "november" from "2026-11" */
export const monthName = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1] ?? month;

/** The month before, "2026-10" from "2026-11" */
export function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const daysIn = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/**
 * The month's first and last moment in Swedish time, as ISO strings for the archive. A month
 * starts in summer time from April to October: the clocks change at the end of March and October.
 */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const startOf = (year: number, mon: number) => {
    const d = new Date(Date.UTC(year, mon - 1, 1));
    const summer = d.getUTCMonth() >= 3 && d.getUTCMonth() <= 9;
    return new Date(d.getTime() - (summer ? 2 : 1) * 3_600_000).toISOString();
  };
  return { from: startOf(y, m), to: startOf(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1) };
}

/** A month of Polisen's dygnslistor has 20 to 23 lists, the monthly file every day */
export const WHOLE_MONTH_DAYS = 19;

/** The newest month that is whole, "2026-11", or null */
export function newestWholeMonth(days: DayRow[]): string | null {
  return days.filter((d) => d.days >= WHOLE_MONTH_DAYS).map((d) => d.month.slice(0, 7)).sort().pop() ?? null;
}

const isSummary = (e: ArchiveEvent) => /sammanfattning/i.test(e.original_type ?? '');

/** Polisen's published events in each kommun (or in all, under ''), summaries left out */
export function publishedPerKommun(events: ArchiveEvent[], kommuner: string[]): Map<string, number> {
  // A month has thousands of events but a few hundred areas: each area is matched once
  const perArea = new Map<string, number>();
  let all = 0;
  for (const e of events) {
    if (isSummary(e)) continue;
    all++;
    if (e.area) perArea.set(e.area, (perArea.get(e.area) ?? 0) + 1);
  }
  const counts = new Map<string, number>([['', all]]);
  for (const k of kommuner) {
    const matches = kommunMatcher(k);
    let n = 0;
    for (const [area, count] of perArea) if (matches(area)) n += count;
    counts.set(k, n);
  }
  return counts;
}

const SWEDEN_POPULATION = Object.values(KOMMUN_POPULATION).reduce((a, b) => a + b, 0);
/** Municipalities with fewer reports are not ranked: a few crimes say little in a small place */
const MIN_RANKED = 10;
const perTenK = (reports: number, population: number) => (population > 0 ? Math.round((reports / population) * 100_000) / 10 : null);

export interface MonthFacts {
  month: string;
  /** null for the whole country */
  kommun: string | null;
  reports: number;
  /** Polisen's published events in the same place and month */
  published: number;
  /** The commonest groups, "Övrigt" left out, largest first (at most 3) */
  top: { category: string; reports: number }[];
  /** Against the month before, per day, when both months are whole */
  change: number | null;
  previous: string;
  perTenK: number | null;
  riketPerTenK: number | null;
  /** Per inhabitant among the municipalities, 1 the most; null for the country or too few reports */
  rank: number | null;
  ranked: number;
}

/** One kommun's month, or the country's (kommun null), from the sums of the month and the month before */
export function monthFacts(rows: SumRow[], month: string, kommun: string | null, published: Map<string, number>, wholeMonths: Set<string>): MonthFacts {
  const previous = previousMonth(month);
  const key = (r: SumRow) => r.month.slice(0, 7);
  const named = rows.filter((r) => r.kommun !== '');
  // The country counts the crimes that Polisen's list gives no kommun as well
  const mine = (r: SumRow) => kommun === null || r.kommun === kommun;
  const sum = (list: SumRow[]) => list.reduce((n, r) => n + r.reports, 0);
  const now = named.filter((r) => key(r) === month);
  const own = rows.filter((r) => key(r) === month && mine(r));
  const reports = sum(own);
  const before = sum(rows.filter((r) => key(r) === previous && mine(r)));

  const groups = new Map<string, number>();
  own.forEach((r) => groups.set(r.category, (groups.get(r.category) ?? 0) + r.reports));
  const top = [...groups].filter(([g]) => g !== 'Övrigt').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sv'))
    .slice(0, 3).map(([category, n]) => ({ category, reports: n }));

  const whole = wholeMonths.has(month) && wholeMonths.has(previous);
  const change = whole && before > 0 ? Math.round(((reports / daysIn(month)) / (before / daysIn(previous)) - 1) * 100) : null;

  const totals = new Map<string, number>();
  now.forEach((r) => totals.set(r.kommun, (totals.get(r.kommun) ?? 0) + r.reports));
  const ranking = [...totals].filter(([k, n]) => KOMMUN_POPULATION[k] && n >= MIN_RANKED)
    .map(([k, n]) => [k, n / KOMMUN_POPULATION[k]] as const)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sv'));
  const place = kommun ? ranking.findIndex(([k]) => k === kommun) : -1;

  return {
    month,
    kommun,
    reports,
    published: published.get(kommun ?? '') ?? 0,
    top,
    change,
    previous,
    perTenK: kommun ? perTenK(reports, KOMMUN_POPULATION[kommun] ?? 0) : perTenK(reports, SWEDEN_POPULATION),
    riketPerTenK: perTenK(sum(rows.filter((r) => key(r) === month)), SWEDEN_POPULATION),
    rank: place >= 0 ? place + 1 : null,
    ranked: ranking.length,
  };
}

// ── Sending a little a day ──

/**
 * Resend's free plan takes 100 e-mails a day. The month's e-mail goes out at most this many a
 * day, and only while all the day's e-mails stay under DAILY_CAP, so the welcome e-mails to new
 * accounts, which go first every hour, always have room.
 */
export const MONTHLY_PER_DAY = 60;
export const DAILY_CAP = 90;

/** How many of the month's e-mails may go now, from what was sent today in all and of the month's */
export const monthlyBudget = (sentToday: number, monthlyToday: number) =>
  Math.max(0, Math.min(MONTHLY_PER_DAY - monthlyToday, DAILY_CAP - sentToday));

/** Sent in the day, not at night: from 8 to 19, Swedish winter time (7 to 18 UTC) */
export const inSendingHours = (now: number) => {
  const hour = new Date(now).getUTCHours();
  return hour >= 7 && hour < 18;
};

/** The start of the day in UTC, when Resend counts a new day */
export const dayStart = (now: number) => new Date(Math.floor(now / 86_400_000) * 86_400_000).toISOString();

/** Days left for this many e-mails at MONTHLY_PER_DAY a day */
export const daysLeft = (left: number) => Math.ceil(left / MONTHLY_PER_DAY);
