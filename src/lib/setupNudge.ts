// What a signed-in visitor on the website still lacks to get notifications, and so to come back:
// an area to watch (a kommun or a place), then notifications on this device, or on an iPhone in
// Safari the app (Safari gives no notifications outside the home screen). Accounts with an area
// and notifications came back three times as often in their second week (17 % against 59 %).
// The reminder can be put away for a week. New accounts are sent once to the notification page.

export type Nudge = 'area' | 'push' | 'app';

/** What the browser says about notifications: 'unsupported' when it has none */
export type PushPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export function chooseNudge({ hasArea, iphone, standalone, permission }: {
  hasArea: boolean;
  iphone: boolean;
  standalone: boolean;
  permission: PushPermission;
}): Nudge | null {
  if (!hasArea) return 'area';
  if (iphone && !standalone) return 'app';
  if (permission === 'default') return 'push';
  return null;
}

const DAY = 24 * 60 * 60 * 1000;
/** A reminder put away stays away this long */
export const NUDGE_PAUSE_MS = 7 * DAY;
/** An account this new is sent to the notification page, once, if it has no area */
export const NEW_ACCOUNT_MS = DAY;

const pauseKey = (nudge: Nudge) => `ca-nudge-${nudge}`;
const firstStepsKey = (userId: string) => `ca-first-steps-${userId}`;

export function isPaused(nudge: Nudge, now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(pauseKey(nudge)));
    return Number.isFinite(at) && at > 0 && now - at < NUDGE_PAUSE_MS;
  } catch {
    return false;
  }
}

export function pauseNudge(nudge: Nudge, now = Date.now()) {
  try { localStorage.setItem(pauseKey(nudge), String(now)); } catch { /* private mode */ }
}

/** Whether a new account should be taken to the notification page now (it is at most once) */
export function dueForFirstSteps({ userId, createdAt, path, now = Date.now() }: {
  userId: string;
  createdAt: string | undefined;
  path: string;
  now?: number;
}): boolean {
  if (path !== '/' && path !== '/karta') return false;
  const made = createdAt ? Date.parse(createdAt) : NaN;
  if (!Number.isFinite(made) || now - made > NEW_ACCOUNT_MS) return false;
  try {
    return !localStorage.getItem(firstStepsKey(userId));
  } catch {
    return false;
  }
}

export function markFirstSteps(userId: string, now = Date.now()) {
  try { localStorage.setItem(firstStepsKey(userId), String(now)); } catch { /* private mode */ }
}

export const NUDGE_TEXT: Record<Nudge, { title: string; text: string; cta: string }> = {
  area: { title: 'Välj ditt område', text: 'Då får du en notis när något händer nära dig.', cta: 'Välj område' },
  push: { title: 'Slå på notiser', text: 'Så missar du inget som händer i dina områden.', cta: 'Slå på' },
  app: { title: 'Hämta appen', text: 'I appen får du en notis i mobilen när något händer nära dig.', cta: 'Hämta appen' },
};
