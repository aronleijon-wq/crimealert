// The events Polisen published about a kommun (report_events), for the reports to kommuner and
// companies: when in the day and week they happen, the most common kinds and the serious ones
// worth naming. A selection Polisen writes about, never added to the reported crimes.
import { busiestWindow } from './deepInsights';
import { kommunOfArea } from './deepCompare';

export interface EventRow {
  /** When it happened, in Swedish time ("2026-11-08T23:36:00") */
  happened: string;
  /** Whether the time came from Polisen's title, not only when it was published */
  has_time: boolean;
  category: string;
  area: string | null;
  title: string;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The events in the kommun itself: its area names the kommun, or the title ends with it. Not those for the whole län. */
export function eventsIn(kommun: string, rows: EventRow[]): EventRow[] {
  const kommunOf = kommunOfArea();
  const titleEnd = new RegExp(`,\\s*${escapeRegex(kommun)}\\s*$`, 'i');
  return rows.filter((r) => kommunOf(r.area) === kommun || ((!r.area || /\slän$/i.test(r.area)) && titleEnd.test(r.title)));
}

export interface EventTiming {
  events: number;
  /** Events with a time from the title, which the hours count */
  timed: number;
  hours: number[];
  /** Monday first */
  weekdays: number[];
  /** The six hours with the most events, and their share of them */
  busiest: { from: number; share: number };
  /** Share at night (22 to 06) and at weekends (Saturday and Sunday) */
  night: number;
  weekend: number;
  busiestWeekday: number;
}

const hourOf = (at: string) => Number(at.slice(11, 13));
/** Monday 0 … Sunday 6 */
const weekdayOf = (at: string) => (new Date(`${at.slice(0, 10)}T12:00:00Z`).getUTCDay() + 6) % 7;

/** When in the day and week the events happen; null with fewer than 20 events with a time */
export function eventTiming(events: EventRow[]): EventTiming | null {
  const timed = events.filter((e) => e.has_time && /T\d{2}/.test(e.happened.replace(' ', 'T')));
  if (timed.length < 20) return null;
  const at = timed.map((e) => e.happened.replace(' ', 'T'));
  const hours = Array.from({ length: 24 }, () => 0);
  const weekdays = Array.from({ length: 7 }, () => 0);
  for (const t of at) {
    hours[hourOf(t)]++;
    weekdays[weekdayOf(t)]++;
  }
  const share = (n: number) => Math.round((n / timed.length) * 100);
  return {
    events: events.length,
    timed: timed.length,
    hours,
    weekdays,
    busiest: (({ from, share: s }) => ({ from, share: Math.round(s * 100) }))(busiestWindow(at.map(hourOf))),
    night: share(hours.filter((_, h) => h >= 22 || h < 6).reduce((a, b) => a + b, 0)),
    weekend: share(weekdays[5] + weekdays[6]),
    busiestWeekday: weekdays.indexOf(Math.max(...weekdays)),
  };
}

/** Polisen's most common kinds of event, largest first */
export function eventKinds(events: EventRow[], limit = 6): { category: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  return [...counts.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, 'sv')).slice(0, limit);
}

/** Serious events a report names one by one: shootings, explosions, murder, robbery, arson, kidnapping */
export const NOTABLE = /skottlossning|explosion|sprängning|mord|dråp|^rån|människorov|bombhot/i;

/** The serious events, newest first */
export const notableEvents = (events: EventRow[], limit = 12) =>
  events.filter((e) => NOTABLE.test(e.category)).sort((a, b) => b.happened.localeCompare(a.happened)).slice(0, limit);

export const WEEKDAYS = ['måndagar', 'tisdagar', 'onsdagar', 'torsdagar', 'fredagar', 'lördagar', 'söndagar'];
