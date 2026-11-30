// Djupanalys (pages/Analysis, the deep section): what the numbers say, in a few plain sentences,
// and the week as a grid of weekday × hour. Worked out from the events shown, without AI.

export interface InsightEvent {
  /** When it happened (ms) */
  at: number;
  /** Polisen's kind ("Inbrott", "Trafikolycka"), or the report's category */
  category: string | null;
}

/** A sentence in parts; `b` parts are shown in bold */
export type Segment = { t: string } | { b: string };
export type InsightIcon = 'up' | 'down' | 'clock' | 'calendar' | 'top' | 'moon' | 'pin';
export interface Insight { icon: InsightIcon; parts: Segment[] }

const DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS_PLURAL = ['söndagar', 'måndagar', 'tisdagar', 'onsdagar', 'torsdagar', 'fredagar', 'lördagar'];
const pct = (n: number) => `${Math.round(n * 100)} %`;
const hh = (h: number) => String(h % 24).padStart(2, '0');

/** The kind to count by: none for Polisen's summaries */
export const categoryOf = (originalType: string | null | undefined): string | null => {
  const c = originalType?.trim();
  return c && !/sammanfattning/i.test(c) ? c : null;
};

/** The six hours (wrapping past midnight) with the most of these events, and their share */
export function busiestWindow(hours: number[], width = 6): { from: number; share: number } {
  const counts = Array.from({ length: 24 }, () => 0);
  for (const h of hours) if (h >= 0 && h < 24) counts[h]++;
  const total = hours.length || 1;
  let best = { from: 0, n: -1 };
  for (let from = 0; from < 24; from++) {
    let n = 0;
    for (let k = 0; k < width; k++) n += counts[(from + k) % 24];
    if (n > best.n) best = { from, n };
  }
  return { from: best.from, share: best.n / total };
}

/** Events per weekday (Monday first) and hour, in the browser's time (Sweden for Swedish visitors) */
export function weekHourGrid(events: InsightEvent[]): number[][] {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const e of events) {
    const d = new Date(e.at);
    if (Number.isNaN(d.getTime())) continue;
    grid[(d.getDay() + 6) % 7][d.getHours()]++;
  }
  return grid;
}

function counted(events: InsightEvent[]) {
  const m = new Map<string, number>();
  for (const e of events) if (e.category) m.set(e.category, (m.get(e.category) ?? 0) + 1);
  return m;
}

/**
 * Up to five sentences on the events shown: how they change week on week (for 30 days or more),
 * what is most common and when it happens, which day is busiest, how much is at night, and
 * where in the kommun most happens (`topArea`, when known).
 */
export function deepInsights({ events, days, now = Date.now(), topArea }: {
  events: InsightEvent[];
  /** The period shown, in days (1 for today) */
  days: number;
  now?: number;
  topArea?: { name: string; count: number; known: number } | null;
}): Insight[] {
  const out: Insight[] = [];
  const total = events.length;
  if (!total) return out;

  // Week on week, when the period holds two whole weeks
  if (days >= 14) {
    const last = events.filter((e) => now - e.at < 7 * DAY);
    const prev = events.filter((e) => now - e.at >= 7 * DAY && now - e.at < 14 * DAY);
    if (last.length >= 5 && prev.length >= 5) {
      const change = (last.length - prev.length) / prev.length;
      if (Math.abs(change) >= 0.15) {
        out.push({ icon: change > 0 ? 'up' : 'down', parts: [
          { t: 'Händelserna har ' }, { b: `${change > 0 ? 'ökat' : 'minskat'} ${pct(Math.abs(change))}` },
          { t: ` senaste 7 dagarna jämfört med veckan innan (${last.length} mot ${prev.length}).` },
        ] });
      }
    }
    // The kind that changed most, among those with enough events to say so
    const a = counted(last);
    const b = counted(prev);
    let mover: { name: string; now: number; before: number; change: number } | null = null;
    for (const name of new Set([...a.keys(), ...b.keys()])) {
      const n = a.get(name) ?? 0;
      const p = b.get(name) ?? 0;
      if (Math.max(n, p) < 4 || Math.abs(n - p) < 3 || p === 0) continue;
      const change = (n - p) / p;
      if (Math.abs(change) >= 0.3 && (!mover || Math.abs(change) > Math.abs(mover.change))) mover = { name, now: n, before: p, change };
    }
    if (mover) {
      out.push({ icon: mover.change > 0 ? 'up' : 'down', parts: [
        { b: mover.name }, { t: ' ' }, { b: `${mover.change > 0 ? '+' : '−'}${pct(Math.abs(mover.change))}` },
        { t: ` senaste veckan (${mover.now} mot ${mover.before}).` },
      ] });
    }
  }

  // The most common kind, and when it happens
  const kinds = [...counted(events)].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'sv'));
  if (kinds.length) {
    const [name, n] = kinds[0];
    out.push({ icon: 'top', parts: [{ t: 'Vanligast: ' }, { b: name }, { t: `, ${pct(n / total)} av händelserna.` }] });
    if (n >= 8) {
      const w = busiestWindow(events.filter((e) => e.category === name).map((e) => new Date(e.at).getHours()));
      const tenths = Math.round(w.share * 10);
      if (tenths >= 4) {
        out.push({ icon: 'clock', parts: [{ t: `${name}: ` }, { b: `${tenths} av 10` }, { t: ` sker mellan kl ${hh(w.from)} och ${hh(w.from + 6)}.` }] });
      }
    }
  }

  // The busiest weekday, when a week or more is shown and one day stands out
  if (days >= 7 && total >= 14) {
    const perDay = Array.from({ length: 7 }, () => 0);
    for (const e of events) perDay[new Date(e.at).getDay()]++;
    const top = perDay.indexOf(Math.max(...perDay));
    const share = perDay[top] / total;
    if (share >= 0.19) out.push({ icon: 'calendar', parts: [{ t: 'Flest händelser på ' }, { b: WEEKDAYS_PLURAL[top] }, { t: `, ${pct(share)} av veckans.` }] });
  }

  // Much at night
  const night = events.filter((e) => { const h = new Date(e.at).getHours(); return h >= 22 || h < 6; }).length / total;
  if (night >= 0.4 && total >= 10) out.push({ icon: 'moon', parts: [{ b: pct(night) }, { t: ' sker på natten, mellan kl 22 och 06.' }] });

  // Where in the kommun
  if (topArea && topArea.known >= 10 && topArea.count >= 3) {
    out.push({ icon: 'pin', parts: [{ t: 'Mest i ' }, { b: topArea.name }, { t: `: ${topArea.count} av ${topArea.known} händelser med känd plats.` }] });
  }

  return out.slice(0, 5);
}

/** Events per area of a kommun, most first; `null` names are those without a known place */
export function areaCounts(names: (string | null)[], categories: (string | null)[]): { areas: { name: string; count: number; top: string | null }[]; unknown: number } {
  const byArea = new Map<string, { count: number; kinds: Map<string, number> }>();
  let unknown = 0;
  names.forEach((name, i) => {
    if (!name) { unknown++; return; }
    const a = byArea.get(name) ?? { count: 0, kinds: new Map() };
    a.count++;
    const c = categories[i];
    if (c) a.kinds.set(c, (a.kinds.get(c) ?? 0) + 1);
    byArea.set(name, a);
  });
  const areas = [...byArea].map(([name, a]) => ({
    name,
    count: a.count,
    top: [...a.kinds].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'sv'))[0]?.[0] ?? null,
  })).sort((x, y) => y.count - x.count || x.name.localeCompare(y.name, 'sv'));
  return { areas, unknown };
}
