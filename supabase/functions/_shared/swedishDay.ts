// Days as people in Sweden count them: from midnight in Stockholm, winter and summer time.
// No imports, so both the website and the edge functions can use it.

const parts = (ms: number) => {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute'), s: get('second') };
};

/** How far Stockholm's clock is ahead of UTC at `ms`, in ms (1 or 2 hours) */
const offsetAt = (ms: number) => {
  const t = parts(ms);
  return Date.UTC(t.y, t.m - 1, t.d, t.h, t.min, t.s) - Math.floor(ms / 1000) * 1000;
};

/** The moment today began in Sweden (00:00 Stockholm time), in ms */
export function swedishMidnight(now = Date.now()): number {
  const t = parts(now);
  const wall = Date.UTC(t.y, t.m - 1, t.d);
  // The offset at midnight can differ from now's on the days the clocks change
  const guess = wall - offsetAt(now);
  return wall - offsetAt(guess);
}

/** Today's date in Sweden, "2026-12-09", as page_stats keeps its days */
export const swedishDayKey = (now = Date.now()) => {
  const t = parts(now);
  return `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`;
};
