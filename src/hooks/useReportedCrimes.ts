import { useEffect, useState } from 'react';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useIsPremium } from '@/hooks/useIsPremium';
import { reportedRpc } from '@/lib/reportedCrimeRpc';
import type { KommunMonthRow, MonthInfo } from '@/lib/reportedCrimeSummary';

// Polisen's lists of reported crimes are uploaded once a month, so each answer is kept for the
// visit: Djupanalys, the municipality page and the monthly report share it.
let months: Promise<MonthInfo[]> | null = null;
const byMonth = new Map<string, Promise<KommunMonthRow[] | null>>();

/** Forgets what was fetched, for tests */
export function resetReportedCache() {
  months = null;
  byMonth.clear();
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
      request = reportedRpc<KommunMonthRow[]>('reported_month_kommuner', { _month: `${month}-01` }).then(({ data, error }) => (error ? null : data ?? []));
      byMonth.set(month, request);
      // A failure is not kept, so the next visit tries again
      void request.then((rows) => { if (!rows) byMonth.delete(month); });
    }
    request.then((rows) => live && setState({ key: month, rows, failed: rows === null }));
    return () => { live = false; };
  }, [month, allowed]);
  return state.key === month ? { rows: state.rows, failed: state.failed } : { rows: null, failed: false };
}
