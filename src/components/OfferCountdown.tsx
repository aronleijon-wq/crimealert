import { useEffect, useState } from 'react';
import { BLACK_WEEK_ENDS } from '@/components/account/plans';

/** Under this much time left the strip counts down in hours, minutes and seconds */
export const COUNTDOWN_FROM_MS = 48 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/** "05:09:03" for the time left; "00:00:00" once it is over */
export function clockLeft(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** What the strip says about the time left: whole days until the last 48 hours, then a clock */
export function timeLeftLabel(now: number, end = BLACK_WEEK_ENDS): { clock: boolean; text: string } {
  const ms = end - now;
  if (ms <= COUNTDOWN_FROM_MS) return { clock: true, text: clockLeft(ms) };
  return { clock: false, text: `${Math.ceil(ms / 86_400_000)} dagar kvar` };
}

/**
 * The time left of the offer (components/BlackWeekBanner, BlackWeekPill). It ticks on its own,
 * once a second in the last 48 hours, so only the strip renders again, not the page around it.
 */
export function useTimeLeft(start = Date.now(), end = BLACK_WEEK_ENDS) {
  const [now, setNow] = useState(start);
  const ticking = end - now <= COUNTDOWN_FROM_MS && now < end;
  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ticking]);
  return timeLeftLabel(now, end);
}
