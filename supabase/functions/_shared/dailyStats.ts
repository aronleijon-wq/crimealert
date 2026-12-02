// Numbers per day for the admin (admin-stats) and the Monday report to the owner: new accounts,
// trials and paying customers that began, cancellations, and at each day's end how many pay, how
// many are in a trial and the MRR. Only counts and sums go in or out: never a name, an e-mail
// address or an id. Days are Swedish days (Europe/Stockholm).

import { weekKey } from './weeklySummary.ts';

/** One subscription's life, as numbers only */
export interface StatSub {
  /** When it began (ms) */
  start: number;
  /** When its free trial ends or ended (ms); null without a trial */
  trialEnd: number | null;
  /** When it stopped giving Pro (ms); null while it runs */
  end: number | null;
  /** When the customer cancelled (ms), which may be long before it ends; null if not */
  canceledAt: number | null;
  /** What it brings in per month while paid, in öre (SEK only; other currencies are left out) */
  monthlyMinor: number;
}

export interface DayStats {
  /** "2026-12-01", a Swedish day */
  day: string;
  newUsers: number;
  /** Free trials that began this day */
  newTrials: number;
  /** Subscriptions that began paying this day: a trial that went on, or bought without a trial */
  newPaying: number;
  /** Customers who cancelled this day (in a trial or paying) */
  cancellations: number;
  /** Of those, how many were still in the trial */
  cancelledTrials: number;
  /** Paying Pro at the day's end (or now, for today) */
  paying: number;
  /** In a free trial at the day's end */
  trials: number;
  /** Monthly recurring revenue at the day's end, whole kronor */
  mrr: number;
}

const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The Swedish day of a moment, "2026-12-01" */
export const stockholmDay = (ms: number) => dayFormat.format(new Date(ms));

/** The moment a Swedish day begins (midnight in Stockholm, winter or summer time) */
export function dayStart(day: string): number {
  // Midnight in Stockholm is 22:00 or 23:00 UTC the day before; try each hour from 21:00
  const base = Date.parse(`${day}T00:00:00Z`);
  for (let h = 3; h >= 0; h--) {
    const t = base - h * 3_600_000;
    if (stockholmDay(t) === day) return t;
  }
  return base;
}

/** The last `count` Swedish days up to and including the one `now` is in, oldest first */
export function lastDays(now: number, count: number): string[] {
  const days = [stockholmDay(now)];
  while (days.length < count) days.unshift(stockholmDay(dayStart(days[0]) - 1));
  return days;
}

/** When a subscription began paying, or null if it never has (by `now`) */
const paidFrom = (s: StatSub, now: number): number | null => {
  const from = s.trialEnd ?? s.start;
  if (from > now) return null;
  if (s.end !== null && s.end <= from) return null;
  return from;
};

/** Numbers for each of the last `count` days, oldest first */
export function dailyStats(userCreated: number[], subs: StatSub[], now: number, count = 30): DayStats[] {
  const days = lastDays(now, count);
  const index = new Map(days.map((d, i) => [d, i]));
  const rows: DayStats[] = days.map((day) => ({
    day, newUsers: 0, newTrials: 0, newPaying: 0, cancellations: 0, cancelledTrials: 0, paying: 0, trials: 0, mrr: 0,
  }));
  const at = (ms: number | null) => (ms === null || ms > now ? undefined : rows[index.get(stockholmDay(ms)) ?? -1]);

  for (const t of userCreated) {
    const row = at(t);
    if (row) row.newUsers += 1;
  }
  for (const s of subs) {
    if (s.trialEnd !== null) {
      const row = at(s.start);
      if (row) row.newTrials += 1;
    }
    const paid = at(paidFrom(s, now));
    if (paid) paid.newPaying += 1;
    const cancelled = at(s.canceledAt);
    if (cancelled) {
      cancelled.cancellations += 1;
      if (s.trialEnd !== null && s.canceledAt! < s.trialEnd) cancelled.cancelledTrials += 1;
    }
  }
  // Each day's end: who is in a trial, who pays and what they pay
  const mrrMinor = rows.map(() => 0);
  rows.forEach((row, i) => {
    const t = Math.min(now, i + 1 < rows.length ? dayStart(days[i + 1]) - 1 : now);
    for (const s of subs) {
      if (s.start > t || (s.end !== null && s.end <= t)) continue;
      if (s.trialEnd !== null && s.trialEnd > t) row.trials += 1;
      else {
        row.paying += 1;
        mrrMinor[i] += s.monthlyMinor;
      }
    }
    row.mrr = Math.round(mrrMinor[i] / 100);
  });
  return rows;
}

// ---- The Monday report ----

export interface WeekSummary {
  /** "2026-W48" */
  week: string;
  /** "23 nov–29 nov" style label, from and to */
  from: string;
  to: string;
  newUsers: number;
  newUsersWeekBefore: number;
  newTrials: number;
  newPaying: number;
  cancellations: number;
  cancelledTrials: number;
  paying: number;
  payingChange: number;
  trials: number;
  mrr: number;
  mrrChange: number;
}

const sum = (rows: DayStats[], key: keyof Omit<DayStats, 'day'>) => rows.reduce((a, r) => a + r[key], 0);

/**
 * The last whole week (Monday to Sunday) before `now`, compared with the week before it, from
 * daily numbers up to `now` (21 days always reach). Null when they don't reach back far enough.
 */
export function lastWeek(days: DayStats[], now: number): WeekSummary | null {
  const today = stockholmDay(now);
  const end = days.findIndex((d) => d.day === today);
  // The Sunday before today: yesterday on a Monday
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay() || 7;
  const sunday = end - weekday;
  if (end < 0 || sunday - 13 < 0) return null;
  const week = days.slice(sunday - 6, sunday + 1);
  const before = days.slice(sunday - 13, sunday - 6);
  const base = days[sunday - 7];
  const last = week[6];
  const label = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return {
    week: weekKey(dayStart(last.day) + 12 * 3_600_000),
    from: label(week[0].day),
    to: label(last.day),
    newUsers: sum(week, 'newUsers'),
    newUsersWeekBefore: sum(before, 'newUsers'),
    newTrials: sum(week, 'newTrials'),
    newPaying: sum(week, 'newPaying'),
    cancellations: sum(week, 'cancellations'),
    cancelledTrials: sum(week, 'cancelledTrials'),
    paying: last.paying,
    payingChange: last.paying - base.paying,
    trials: last.trials,
    mrr: last.mrr,
    mrrChange: last.mrr - base.mrr,
  };
}

const nf = new Intl.NumberFormat('sv-SE');
const num = (n: number) => nf.format(n).replace(/\u00a0/g, ' ');
const change = (n: number, unit = '') => (n === 0 ? 'oförändrat' : `${n > 0 ? '+' : '-'}${num(Math.abs(n))}${unit}`);

/** The Monday e-mail: a few short lines in Swedish, numbers only */
export function weeklyReportEmail(w: WeekSummary, notes: string[] = []): { subject: string; text: string; html: string } {
  const weekNo = Number(w.week.slice(-2));
  const subject = `CrimeAlert vecka ${weekNo}: ${num(w.newUsers)} nya konton, MRR ${num(w.mrr)} kr`;
  const lines: [string, string][] = [
    ['Nya konton', `${num(w.newUsers)} (veckan före: ${num(w.newUsersWeekBefore)})`],
    ['Nya provperioder', num(w.newTrials)],
    ['Nya betalande', num(w.newPaying)],
    ['Uppsägningar', w.cancellations && w.cancelledTrials ? `${num(w.cancellations)}, varav ${num(w.cancelledTrials)} i provperioden` : num(w.cancellations)],
    ['Betalande Pro nu', `${num(w.paying)} (${change(w.payingChange)})`],
    ['I provperiod nu', num(w.trials)],
    ['MRR nu', `${num(w.mrr)} kr (${change(w.mrrChange, ' kr')})`],
  ];
  const heading = `Vecka ${weekNo}, ${w.from} till ${w.to}`;
  const footer = 'Siffror per dag finns på crimealert.se/admin.';
  const text = [heading, '', ...lines.map(([k, v]) => `${k}: ${v}`), ...(notes.length ? ['', ...notes] : []), '', footer].join('\n');
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  const row = ([k, v]: [string, string]) =>
    `<tr><td style="padding:4px 16px 4px 0;color:#555">${esc(k)}</td><td style="padding:4px 0;font-weight:600">${esc(v)}</td></tr>`;
  const html = `<div style="color:#111;font:14px/1.5 Inter,Arial,sans-serif"><h2 style="margin:0 0 12px;font-size:17px">${esc(heading)}</h2>`
    + `<table style="border-collapse:collapse">${lines.map(row).join('')}</table>`
    + notes.map((n) => `<p style="margin:12px 0 0;color:#a15c00">${esc(n)}</p>`).join('')
    + `<p style="margin-top:20px;font-size:13px;color:#666">Siffror per dag finns på <a href="https://crimealert.se/admin">crimealert.se/admin</a>.</p></div>`;
  return { subject, text, html };
}

/** Monday in Sweden: the schedule runs early on Mondays, and the report is sent once a week */
export const isMondayInSweden = (ms: number) => new Date(`${stockholmDay(ms)}T12:00:00Z`).getUTCDay() === 1;
