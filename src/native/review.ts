// When the iPhone app asks for a rating, with Apple's own prompt (CrimeAlertStorePlugin.review).
// Someone is asked at a happy moment: on their second day with the app or later after opening a
// few events, when they come in from a notification on a day after their first, or as soon as
// they close the welcome to Pro. At most every four months. iOS itself shows the prompt at most
// three times a year, and not at all to someone who turned it off. Apple never tells the app who
// has rated, so each phone is asked at most twice in all, and then never again.
import { nativeStore } from '@/lib/appStore';

const KEY = 'ca-review';
const DAY = 24 * 60 * 60 * 1000;
export const MIN_DAYS = 2;
export const MIN_MOMENTS = 3;
export const ASK_EVERY_MS = 120 * DAY;
/** Times a phone is asked, ever */
export const MAX_ASKS = 2;

export interface ReviewState {
  /** Days the app was used, "2026-11-07", the latest few */
  days: string[];
  /** Times something useful happened: an event or a kommun opened, a notification tapped */
  moments: number;
  askedAt: number | null;
  /** Times asked so far */
  asks: number;
}

const empty = (): ReviewState => ({ days: [], moments: 0, askedAt: null, asks: 0 });
const today = (now: number) => new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });

function read(): ReviewState {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ReviewState> | null;
    return saved ? { ...empty(), ...saved } : empty();
  } catch {
    return empty();
  }
}

function write(state: ReviewState) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* asked again another time */ }
}

export function withUse(state: ReviewState, now: number): ReviewState {
  const day = today(now);
  return state.days.includes(day) ? state : { ...state, days: [...state.days, day].slice(-10) };
}

/** The happiest moments: Pro just started; a notification tapped (by someone not on their first day) */
export type Highlight = 'pro' | 'push';

// Asked before this count existed: that ask counts as one
const asked = (state: ReviewState) => Math.max(state.asks ?? 0, state.askedAt === null ? 0 : 1);
const askedLongAgo = (state: ReviewState, now: number) =>
  asked(state) < MAX_ASKS && (state.askedAt === null || now - state.askedAt >= ASK_EVERY_MS);

export function shouldAsk(state: ReviewState, now: number, highlight?: Highlight): boolean {
  if (highlight === 'pro') return askedLongAgo(state, now);
  if (highlight === 'push') return state.days.length >= MIN_DAYS && askedLongAgo(state, now);
  if (state.days.length < MIN_DAYS || state.moments < MIN_MOMENTS) return false;
  return askedLongAgo(state, now);
}

/** Notes that the app was opened today */
export function recordUse(now = Date.now()) {
  write(withUse(read(), now));
}

/**
 * Notes a good moment, and asks for a rating if it is time. The prompt waits a moment, so it
 * comes after the page has opened rather than over the tap.
 */
export function recordMoment(now = Date.now(), highlight?: Highlight) {
  const state = withUse(read(), now);
  state.moments += 1;
  const ask = shouldAsk(state, now, highlight);
  if (ask) {
    state.asks = asked(state) + 1;
    state.askedAt = now;
  }
  write(state);
  if (!ask) return;
  setTimeout(() => {
    nativeStore()
      .then((store) => store?.review())
      // App versions without the prompt (before 1.2) answer that it isn't there
      .catch(() => {});
  }, 2500);
}
