// "120 m från dig": how far an event is from the visitor. The position is only one the browser
// already has (the map's locate button, or location allowed earlier); nothing asks for it here.
// It stays in this tab: never stored on a server or sent anywhere.

export interface Spot { lat: number; lng: number }
interface Known extends Spot { at: number }

const KEY = 'ca-near-me';
/** After this the visitor may well have moved */
export const NEAR_ME_MAX_AGE_MS = 30 * 60 * 1000;

let memory: Known | null = null;
const listeners = new Set<() => void>();

export function rememberPosition(p: Spot, now = Date.now()) {
  memory = { lat: p.lat, lng: p.lng, at: now };
  try { sessionStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* still in memory */ }
  listeners.forEach((f) => f());
}

export function knownPosition(now = Date.now()): Spot | null {
  if (!memory) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Known | null;
      if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lng) && Number.isFinite(saved.at)) memory = saved;
    } catch { /* none */ }
  }
  return memory && now - memory.at < NEAR_ME_MAX_AGE_MS ? { lat: memory.lat, lng: memory.lng } : null;
}

export function onPositionChange(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

/** For tests */
export function forgetPosition() {
  memory = null;
  try { sessionStorage.removeItem(KEY); } catch { /* none */ }
  listeners.forEach((f) => f());
}

export function distanceMeters(a: Spot, b: Spot): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const km = (m: number, digits: number) => (m / 1000).toLocaleString('sv-SE', { maximumFractionDigits: digits });

/**
 * "120 m", "2,4 km", "ca 15 km", or null. Polisen often places an event only by its stadsdel or
 * kommun: then only a rough figure, and nothing when it is close, where the point could be anywhere
 * around the visitor.
 */
export function distanceLabel(meters: number, precise: boolean): string | null {
  if (!Number.isFinite(meters)) return null;
  if (precise) {
    if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
    return `${km(meters, meters < 10_000 ? 1 : 0)} km`;
  }
  if (meters < 5000) return null;
  return `ca ${km(meters, 0)} km`;
}

/** The label for an event at lat/lng, from where the visitor is; null when either is unknown */
export function distanceFrom(me: Spot | null, at: { lat: number | null; lng: number | null }, precise: boolean): string | null {
  if (!me || at.lat === null || at.lng === null || (at.lat === 0 && at.lng === 0)) return null;
  return distanceLabel(distanceMeters(me, { lat: at.lat, lng: at.lng }), precise);
}
