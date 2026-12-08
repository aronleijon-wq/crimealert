import { useEffect, useState } from 'react';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useIsPremium } from '@/hooks/useIsPremium';
import { reportedRpc } from '@/lib/reportedCrimeRpc';
import { monthBounds, monthKey, type KommunMonthRow, type MonthInfo } from '@/lib/reportedCrimeSummary';
import type { SeriesRow } from '@/lib/reportedInsights';
import { shiftMonth } from '@/lib/monthlyReport';

// Polisen's lists of reported crimes are uploaded once a month, so each answer is kept for the
// visit: Djupanalys, the municipality page and the monthly report share it.
let months: Promise<MonthInfo[]> | null = null;
const byMonth = new Map<string, Promise<KommunMonthRow[] | null>>();
const series = new Map<string, Promise<SeriesRow[] | null>>();

/** A row as the page uses it, whatever the database left out */
const asRow = (r: Partial<KommunMonthRow>): KommunMonthRow => ({
  kommun: r.kommun ?? '',
  reports: r.reports ?? 0,
  previous: r.previous ?? 0,
  last_year: r.last_year ?? 0,
  categories: r.categories ?? {},
  previous_categories: r.previous_categories ?? {},
  last_year_categories: r.last_year_categories ?? {},
});

/** Forgets what was fetched, for tests */
export function resetReportedCache() {
  months = null;
  byMonth.clear();
  series.clear();
}

/** The uploaded months, newest first, for everyone (no numbers of crimes); null while loading, [] when none */
export function useReportedMonths(): MonthInfo[] | null {
  const [list, setList] = useState<MonthInfo[] | null>(null);
  useEffect(() => {
    let live = true;
    months ??= reportedRpc<MonthInfo[]>('reported_crime_months').then(({ data }) =>
      (data ?? []).map((m) => ({ ...m, month: m.month.slice(0, 10), first_day: m.first_day.slice(0, 10), last_day: m.last_day.slice(0, 10) })));
    months.then((m) => live && setList(m));
    return () => { live = false; };
  }, []);
  return list;
}

/** Whether this visitor sees the reported crimes: Pro or admin, as the database guards them */
export function useCanSeeReported(): boolean {
  const { isPremium } = useIsPremium();
  const isAdmin = useIsAdmin();
  return isPremium || isAdmin;
}

/** Every municipality in one month ("2026-11"), for Pro; null while loading or when not allowed */
export function useMonthKommuner(month: string | null, allowed: boolean): { rows: KommunMonthRow[] | null; failed: boolean } {
  const [state, setState] = useState<{ key: string | null; rows: KommunMonthRow[] | null; failed: boolean }>({ key: null, rows: null, failed: false });
  useEffect(() => {
    if (!month || !allowed) return;
    let live = true;
    let request = byMonth.get(month);
    if (!request) {
      request = reportedRpc<Partial<KommunMonthRow>[]>('reported_month_kommuner', { _month: `${month}-01` }).then(({ data, error }) => (error ? null : (data ?? []).map(asRow)));
      byMonth.set(month, request);
      // A failure is not kept, so the next visit tries again
      void request.then((rows) => { if (!rows) byMonth.delete(month); });
    }
    request.then((rows) => live && setState({ key: month, rows, failed: rows === null }));
    return () => { live = false; };
  }, [month, allowed]);
  return state.key === month ? { rows: state.rows, failed: state.failed } : { rows: null, failed: false };
}

/** Five years at most in the trends */
export const SERIES_MONTHS = 60;

/**
 * Month by month and per group for one municipality, or the whole country (null), up to the
 * newest uploaded month; null while loading. For Pro.
 */
export function useReportedSeries(kommun: string | null, monthList: MonthInfo[]): { rows: SeriesRow[] | null; failed: boolean } {
  const newest = monthList[0] ? monthKey(monthList[0]) : null;
  const key = newest ? `${kommun ?? ''}|${newest}` : null;
  const [state, setState] = useState<{ key: string | null; rows: SeriesRow[] | null; failed: boolean }>({ key: null, rows: null, failed: false });
  useEffect(() => {
    if (!key || !newest) return;
    let live = true;
    let request = series.get(key);
    if (!request) {
      const from = `${shiftMonth(newest, 1 - SERIES_MONTHS)}-01`;
      request = reportedRpc<SeriesRow[]>('reported_crime_series', { _kommun: kommun, _from: from, _to: monthBounds(newest)[1] })
        .then(({ data, error }) => (error ? null : (data ?? []).map((r) => ({ ...r, month: r.month.slice(0, 10) }))));
      series.set(key, request);
      void request.then((rows) => { if (!rows) series.delete(key); });
    }
    request.then((rows) => live && setState({ key, rows, failed: rows === null }));
    return () => { live = false; };
  }, [key, newest, kommun]);
  return state.key === key ? { rows: state.rows, failed: state.failed } : { rows: null, failed: false };
}
