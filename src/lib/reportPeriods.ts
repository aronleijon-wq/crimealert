// Periods for the reports: whole months to pick, and the period to compare with.

const day = (d: Date) => d.toISOString().slice(0, 10);
const at = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00Z`);
const shift = (s: string, days: number) => {
  const d = at(s);
  d.setUTCDate(d.getUTCDate() + days);
  return day(d);
};
/** The last day of the month a date is in */
const monthEnd = (s: string) => {
  const d = at(`${s.slice(0, 7)}-01`);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return day(d);
};

/** Whether from and to are the first and last day of the same month */
export const isWholeMonth = (from: string, to: string) => from.slice(8) === '01' && from.slice(0, 7) === to.slice(0, 7) && to === monthEnd(to);

/**
 * The period to compare with: the month before for a whole month, otherwise the same number of
 * days just before
 */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  if (isWholeMonth(from, to)) {
    const prevTo = shift(from, -1);
    return { from: `${prevTo.slice(0, 7)}-01`, to: prevTo };
  }
  const days = Math.round((at(to).getTime() - at(from).getTime()) / 86_400_000);
  const prevTo = shift(from, -1);
  return { from: shift(prevTo, -days), to: prevTo };
}

export interface MonthOption { label: string; from: string; to: string }

/** The whole months the uploaded days reach into, the newest first, cut to the days there are */
export function monthOptions(first: string, last: string): MonthOption[] {
  const months: MonthOption[] = [];
  for (let m = `${last.slice(0, 7)}-01`; m.slice(0, 7) >= first.slice(0, 7) && months.length < 24; m = `${shift(m, -1).slice(0, 7)}-01`) {
    const label = at(m).toLocaleDateString('sv-SE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    months.push({ label, from: m < first ? first : m, to: monthEnd(m) > last ? last : monthEnd(m) });
  }
  return months;
}
