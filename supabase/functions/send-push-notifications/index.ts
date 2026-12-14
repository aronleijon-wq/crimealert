import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@18.5.0';
import { isFresh, lookupProUntil, proUntilActive, readProStatus, rememberProStatus, type ServiceClient } from '../_shared/premium.ts';
import { buildWeeklyMessage, inSummaryWindow, summarizeKommun, weekKey, type SummaryEvent } from '../_shared/weeklySummary.ts';
import {
  buildPushMessage,
  FREE_PLACES,
  freeMayNotify,
  inQuietHours,
  nearEvent,
  placeForEvent,
  placeFromRow,
  placesInUse,
  safeAppPath,
  settingsFromRow,
  wantsEvent,
  watchedKommunFor,
  type NotifySettings,
  type PushEvent,
  type SettingsRow,
  type WatchPlace,
  type WatchPlaceRow,
} from '../_shared/notifications.ts';
import { parseApnsEndpoint, reusableApnsJwt, sendApns, type ApnsKey, type ApnsTokenStore, type PushResult } from '../_shared/apns.ts';
import { followLogKey, followMessage, followRecipients, KOMMUN_THREAD, mentionedUsers, replyMessage, replyRecipients, threadPath, threadPlace, type ThreadComment } from '../_shared/replies.ts';
import { isSummaryPart } from '../_shared/summaryEvents.ts';
import { findLiveHappenings, happeningOf, LIVE_WINDOW_MS, liveLogKey, liveMessage, type LiveHappening } from '../_shared/liveNow.ts';
import { chatLogKey, chatMessage, extrasFromRow, reportMessage, reportPath, type ExtrasRow, type NotifyExtras } from '../_shared/notifyExtras.ts';
import { SWEDISH_MUNICIPALITIES } from '../_shared/data/municipalities.ts';
import { kommunSlug } from '../_shared/kommunSlug.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

type PushSubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

type EventRow = PushEvent;

const apnsKey: ApnsKey | null = (() => {
  const keyId = Deno.env.get('APNS_KEY_ID');
  const teamId = Deno.env.get('APNS_TEAM_ID');
  const privateKey = Deno.env.get('APNS_PRIVATE_KEY');
  return keyId && teamId && privateKey ? { keyId, teamId, privateKey } : null;
})();

// The Apple token kept between runs (migration 20261125100000_apns_provider_token); set per request
let apnsStore: ApnsTokenStore | undefined;
function tokenStore(supabase: ServiceClient): ApnsTokenStore {
  return {
    async load(keyId) {
      const { data, error } = await supabase.from('apns_provider_token').select('issued_at, token').eq('key_id', keyId).maybeSingle();
      if (error || !data) return null;
      return { issuedAt: Number(data.issued_at), token: String(data.token) };
    },
    async save(keyId, t) {
      const { error } = await supabase.from('apns_provider_token').upsert({ key_id: keyId, issued_at: t.issuedAt, token: t.token, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
    },
  };
}

/** One notification to one device: the iPhone app's through Apple, the rest as web push. */
async function sendPush(subscription: PushSubscriptionRow, payload: string, vapidPublicKey: string, vapidPrivateKey: string): Promise<PushResult> {
  const apns = parseApnsEndpoint(subscription.endpoint);
  if (!apns) return sendWebPush(subscription, payload, vapidPublicKey, vapidPrivateKey, 'mailto:kontakt@crimealert.se');
  // Without the key the app's tokens are kept, for when it is added
  if (!apnsKey) return { ok: false, status: null, expired: false, error: 'APNS_KEY_ID, APNS_TEAM_ID eller APNS_PRIVATE_KEY saknas.' };
  try {
    const now = Date.now();
    const result = await sendApns(apns, payload, await reusableApnsJwt(apnsKey, now, apnsStore), Deno.env.get('APNS_BUNDLE_ID') ?? 'se.crimealert.app', now);
    if (!result.ok) console.warn('APNs returned non-OK status', { status: result.status, reason: result.error, expired: result.expired });
    return result;
  } catch (error) {
    console.error('APNs send error:', error);
    return { ok: false, status: null, expired: false, error: error instanceof Error ? error.message : 'Unknown APNs error' };
  }
}

async function sendWebPush(
  subscription: { endpoint: string; p256dh: string; auth: string },
  payload: string,
  vapidPublicKey: string,
  vapidPrivateKey: string,
  vapidSubject: string
): Promise<{ ok: boolean; status: number | null; expired: boolean; error?: string }> {
  try {
    const vapidJwt = await createVapidJwt(subscription.endpoint, vapidPublicKey, vapidPrivateKey, vapidSubject);
    const p256dhBytes = base64urlToUint8Array(subscription.p256dh);
    const authBytes = base64urlToUint8Array(subscription.auth);

    const localKeyPair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits']
    );

    const localPublicKeyRaw = await crypto.subtle.exportKey('raw', localKeyPair.publicKey);

    const subscriberPublicKey = await crypto.subtle.importKey(
      'raw',
      p256dhBytes,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );

    const sharedSecret = await crypto.subtle.deriveBits(
      { name: 'ECDH', public: subscriberPublicKey },
      localKeyPair.privateKey,
      256
    );

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const ikm = await deriveIKM(new Uint8Array(sharedSecret), authBytes, new Uint8Array(localPublicKeyRaw), p256dhBytes);
    const contentEncryptionKey = await deriveKey(ikm, salt, 'Content-Encoding: aes128gcm\0', 16);
    const nonce = await deriveKey(ikm, salt, 'Content-Encoding: nonce\0', 12);

    const payloadBytes = new TextEncoder().encode(payload);
    const paddedPayload = new Uint8Array(payloadBytes.length + 2);
    paddedPayload.set(payloadBytes);
    paddedPayload[payloadBytes.length] = 2;

    const encryptionKey = await crypto.subtle.importKey('raw', contentEncryptionKey, { name: 'AES-GCM' }, false, ['encrypt']);
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, tagLength: 128 },
      encryptionKey,
      paddedPayload
    );

    const recordSize = new Uint8Array(4);
    new DataView(recordSize.buffer).setUint32(0, encrypted.byteLength + 86);

    const localPubKeyArray = new Uint8Array(localPublicKeyRaw);
    const header = new Uint8Array(86 + encrypted.byteLength);
    header.set(salt, 0);
    header.set(recordSize, 16);
    header[20] = 65;
    header.set(localPubKeyArray, 21);
    header.set(new Uint8Array(encrypted), 86);

    const response = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'aes128gcm',
        TTL: '86400',
        Authorization: `vapid t=${vapidJwt}, k=${vapidPublicKey}`,
      },
      body: header,
    });

    const responseText = await response.text();
    // 404/410 = gone. Apple returns 400 with VapidPkHashMismatch/BadJwtToken when the
    // subscription was created with an older VAPID key — also unrecoverable, so prune it.
    const invalidKey =
      response.status === 400 && /VapidPkHashMismatch|BadJwtToken|InvalidJwt/i.test(responseText);
    const expired = response.status === 404 || response.status === 410 || invalidKey;

    if (!response.ok) {
      console.warn('Push provider returned non-OK status', { provider: pushProvider(subscription.endpoint), status: response.status, expired, responseText });
    }

    return {
      ok: response.ok,
      status: response.status,
      expired,
      error: response.ok ? undefined : responseText || `HTTP ${response.status}`,
    };
  } catch (error) {
    console.error('Push send error:', error);
    return {
      ok: false,
      status: null,
      expired: false,
      error: error instanceof Error ? error.message : 'Unknown push error',
    };
  }
}

async function deriveIKM(
  sharedSecret: Uint8Array<ArrayBuffer>,
  authSecret: Uint8Array<ArrayBuffer>,
  localPublicKey: Uint8Array<ArrayBuffer>,
  subscriberPublicKey: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  const keyInfo = concatBuffers(
    new TextEncoder().encode('WebPush: info\0'),
    subscriberPublicKey,
    localPublicKey
  );

  const prk = await hmacSha256(authSecret, sharedSecret);
  const result = await hmacSha256(prk, concatBuffers(keyInfo, new Uint8Array([1])));
  return new Uint8Array(result.slice(0, 32));
}

async function deriveKey(
  ikm: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  info: string,
  length: number
): Promise<Uint8Array<ArrayBuffer>> {
  const prk = await hmacSha256(salt, ikm);
  const infoBytes = new TextEncoder().encode(info);
  const result = await hmacSha256(prk, concatBuffers(infoBytes, new Uint8Array([1])));
  return new Uint8Array(result.slice(0, length));
}

async function hmacSha256(key: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, data);
  return new Uint8Array(sig);
}

function concatBuffers(...buffers: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const totalLength = buffers.reduce((sum, b) => sum + b.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;

  for (const buf of buffers) {
    result.set(buf, offset);
    offset += buf.length;
  }

  return result;
}

async function createVapidJwt(endpoint: string, publicKey: string, privateKey: string, subject: string): Promise<string> {
  const audience = new URL(endpoint).origin;
  const expiry = Math.floor(Date.now() / 1000) + 12 * 3600;
  const header = base64urlEncode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payload = base64urlEncode(JSON.stringify({ aud: audience, exp: expiry, sub: subject }));
  const unsignedToken = `${header}.${payload}`;

  const privateKeyBytes = base64urlToUint8Array(privateKey);
  const publicKeyBytes = base64urlToUint8Array(publicKey);

  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: uint8ArrayToBase64url(publicKeyBytes.slice(1, 33)),
    y: uint8ArrayToBase64url(publicKeyBytes.slice(33, 65)),
    d: uint8ArrayToBase64url(privateKeyBytes),
  };

  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsignedToken));
  const sigBytes = new Uint8Array(signature);
  const rawSig = sigBytes.length === 64 ? sigBytes : derToRaw(sigBytes);

  return `${unsignedToken}.${uint8ArrayToBase64url(rawSig)}`;
}

function derToRaw(der: Uint8Array): Uint8Array {
  if (der.length === 64) return der;

  const raw = new Uint8Array(64);
  let offset = 2;
  if (der[offset] !== 0x02) return der;

  offset++;
  let rLen = der[offset++];
  let rStart = offset;
  if (rLen === 33 && der[rStart] === 0) {
    rStart++;
    rLen--;
  }
  raw.set(der.slice(rStart, rStart + Math.min(rLen, 32)), 32 - Math.min(rLen, 32));

  offset = 2 + 2 + der[3];
  if (der[offset] !== 0x02) return der;
  offset++;
  let sLen = der[offset++];
  let sStart = offset;
  if (sLen === 33 && der[sStart] === 0) {
    sStart++;
    sLen--;
  }
  raw.set(der.slice(sStart, sStart + Math.min(sLen, 32)), 64 - Math.min(sLen, 32));

  return raw;
}

/** Which push service a device uses (apns, fcm, mozilla…), for the logs: never the address itself */
const pushProvider = (endpoint: string) => endpoint.startsWith('apns:') ? endpoint.split(':').slice(0, 2).join(':') : (() => { try { return new URL(endpoint).hostname; } catch { return 'unknown'; } })();

function base64urlToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4;
  const padded = pad ? base64 + '='.repeat(4 - pad) : base64;
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function base64urlEncode(str: string): string {
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function uint8ArrayToBase64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  return authHeader.replace('Bearer ', '');
}

type AdminClient = ServiceClient & {
  auth: { admin: { getUserById(id: string): Promise<{ data: { user: { email?: string } | null }; error: unknown }> } };
};

// Stripe lookups per run for accounts without a recent stored answer; the rest wait for the next run
const MAX_STRIPE_LOOKUPS = 20;

/** Which of these users have Pro now. */
async function findProUsers(supabase: AdminClient, userIds: string[], now: number): Promise<Set<string>> {
  const pro = new Set<string>();
  if (!userIds.length) return pro;
  const stored = await readProStatus(supabase, userIds);
  const stale: string[] = [];
  for (const userId of userIds) {
    const row = stored.get(userId);
    if (row && isFresh(row, now)) {
      if (proUntilActive(row.pro_until, now)) pro.add(userId);
    } else {
      // Until Stripe has been asked, an older stored answer is better than none
      if (row && proUntilActive(row.pro_until, now)) pro.add(userId);
      stale.push(userId);
    }
  }

  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  const stripe = stripeKey ? new Stripe(stripeKey, { apiVersion: '2025-08-27.basil' }) : null;
  for (const userId of stale.slice(0, MAX_STRIPE_LOOKUPS)) {
    try {
      const { data, error } = await supabase.auth.admin.getUserById(userId);
      if (error || !data.user?.email) continue;
      // Stored together with Pro bought through Apple, which is what counts
      const proUntil = await rememberProStatus(supabase, userId, await lookupProUntil(stripe, data.user.email, now));
      if (proUntilActive(proUntil, now)) pro.add(userId);
      else pro.delete(userId);
    } catch (error) {
      console.warn('Pro lookup failed for', userId, error);
    }
  }
  return pro;
}

const STALE_AFTER_MS = 30 * 60 * 1000;
const ALERT_AGAIN_AFTER_MS = 6 * 60 * 60 * 1000;

/**
 * Tells the admins when fetching from Polisen has stopped (no answer for 30 minutes, again at
 * most every 6 hours) and when it works again. It decides from ingest_state itself, so it is
 * safe for anyone to call.
 */
async function sendHealthAlert(supabase: ServiceClient, vapidPublicKey: string, vapidPrivateKey: string, now: number) {
  const { data: rows, error } = await supabase.from('ingest_state').select('key, last_run_at').in('key', ['police', 'police-alert', 'police-recovered']);
  if (error) return { sent: 0, reason: 'not_ready' };
  const at = (key: string) => {
    const row = (rows ?? []).find((r: { key: string }) => r.key === key) as { last_run_at: string } | undefined;
    return row ? Date.parse(row.last_run_at) : null;
  };
  const fetched = at('police');
  const alerted = at('police-alert');
  const recovered = at('police-recovered');
  if (fetched === null) return { sent: 0, reason: 'never_fetched' };

  const stale = now - fetched > STALE_AFTER_MS;
  const alertOpen = alerted !== null && (recovered === null || recovered < alerted);
  let message: { title: string; body: string; key: string } | null = null;
  const clock = new Date(fetched).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' });
  if (stale && (alerted === null || now - alerted > ALERT_AGAIN_AFTER_MS)) {
    const minutes = Math.round((now - fetched) / 60000);
    message = {
      title: '⚠️ Hämtningen från Polisen har stannat',
      body: `Inget svar sedan ${clock} (${minutes} min). Kartan visar senast kända händelser.`,
      key: 'police-alert',
    };
  } else if (!stale && alertOpen) {
    message = { title: '✅ Hämtningen från Polisen fungerar igen', body: `Senast hämtat ${clock}.`, key: 'police-recovered' };
  }
  if (!message) return { sent: 0, reason: stale ? 'already_alerted' : 'healthy' };

  // Recorded first, so overlapping runs send it once
  await supabase.from('ingest_state').upsert({ key: message.key, last_run_at: new Date(now).toISOString() }, { onConflict: 'key' });

  const { data: admins } = await supabase.from('user_roles').select('user_id').eq('role', 'admin');
  const adminIds = (admins ?? []).map((a: { user_id: string }) => a.user_id);
  if (!adminIds.length) return { sent: 0, reason: 'no_admins' };
  const { data: subs } = await supabase.from('push_subscriptions').select('*').in('user_id', adminIds);
  const payload = JSON.stringify({ title: message.title, body: message.body, icon: '/pwa-192x192.png', badge: '/pwa-192x192.png', tag: 'crimealert-health', data: { url: '/admin' }, requireInteraction: true });
  let sent = 0;
  for (const sub of (subs ?? []) as PushSubscriptionRow[]) {
    const result = await sendPush(sub, payload, vapidPublicKey, vapidPrivateKey);
    if (result.ok) sent++;
  }
  console.log('Health alert', JSON.stringify({ kind: message.key, sent }));
  return { sent, kind: message.key };
}

/** Reads every row of a query, a thousand at a time. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

/** The Sunday evening summary of the last week in each user's kommuner. */
async function sendWeeklySummaries(supabase: ServiceClient, vapidPublicKey: string, vapidPrivateKey: string, now: number) {
  if (!inSummaryWindow(now)) return { sent: 0, reason: 'outside_window' };
  const week = weekKey(now);

  const subscriptions = await readAll<PushSubscriptionRow>((from, to) => supabase.from('push_subscriptions').select('*').range(from, to));
  const withPush = [...new Set(subscriptions.map((s) => s.user_id))];
  if (!withPush.length) return { sent: 0, reason: 'no_push_subs' };

  // Both need this feature's migration; without it nothing can be sent safely
  const { data: settingsRows, error: settingsError } = await supabase
    .from('notification_settings')
    .select('user_id, weekly_summary')
    .in('user_id', withPush);
  const { data: sentRows, error: logError } = await supabase.from('weekly_summary_log').select('user_id').eq('week', week);
  if (settingsError || logError) {
    console.warn('Weekly summary not ready', settingsError?.message, logError?.message);
    return { sent: 0, reason: 'not_ready' };
  }
  const optedOut = new Set((settingsRows ?? []).filter((r: { weekly_summary: boolean }) => r.weekly_summary === false).map((r: { user_id: string }) => r.user_id));
  const alreadySent = new Set((sentRows ?? []).map((r: { user_id: string }) => r.user_id));

  const prefs = await readAll<{ user_id: string; kommun: string }>((from, to) =>
    supabase.from('notification_preferences').select('user_id, kommun').in('user_id', withPush).range(from, to));
  const kommunerOf = new Map<string, string[]>();
  for (const pref of prefs) {
    if (optedOut.has(pref.user_id) || alreadySent.has(pref.user_id)) continue;
    kommunerOf.set(pref.user_id, [...(kommunerOf.get(pref.user_id) ?? []), pref.kommun]);
  }
  if (!kommunerOf.size) return { sent: 0, reason: 'nothing_due', week };

  // Claim the users first, so a second run at the same time can't send them a summary too
  const { data: claimed, error: claimError } = await supabase
    .from('weekly_summary_log')
    .upsert([...kommunerOf.keys()].map((user_id) => ({ user_id, week })), { onConflict: 'user_id,week', ignoreDuplicates: true })
    .select('user_id');
  if (claimError) throw claimError;
  const claimedUsers = new Set((claimed ?? []).map((r: { user_id: string }) => r.user_id));

  const since = new Date(now - 14 * 24 * 60 * 60 * 1000).toISOString();
  const events = await readAll<SummaryEvent>((from, to) =>
    supabase.from('police_events_archive').select('area, original_type, time').gte('time', since).order('time', { ascending: false }).range(from, to));

  let sent = 0;
  const expiredEndpoints: string[] = [];
  for (const [userId, kommuner] of kommunerOf) {
    if (!claimedUsers.has(userId)) continue;
    const message = buildWeeklyMessage([...new Set(kommuner)].map((k) => summarizeKommun(events, k, now)));
    const payload = JSON.stringify({
      title: message.title,
      body: message.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: message.tag,
      data: { url: message.url },
      requireInteraction: false,
    });
    for (const sub of subscriptions.filter((s) => s.user_id === userId)) {
      const result = await sendPush(sub, payload, vapidPublicKey, vapidPrivateKey);
      if (result.ok) sent++;
      else if (result.expired) expiredEndpoints.push(sub.endpoint);
    }
  }
  if (expiredEndpoints.length > 0) {
    await supabase.from('push_subscriptions').delete().in('endpoint', expiredEndpoints);
  }
  console.log('Weekly summary', JSON.stringify({ week, users: claimedUsers.size, sent }));
  return { sent, users: claimedUsers.size, week, expired_cleaned: expiredEndpoints.length };
}

// Who watches what: kommuner, settings, places and the wider choices (notifyExtras). Each part is
// empty when it can't be read (before its migration has run), so the rest keeps working.
interface Watching {
  userKommuner: Record<string, string[]>;
  userSettings: Record<string, NotifySettings>;
  userPlaces: Record<string, WatchPlace[]>;
  userExtras: Record<string, NotifyExtras>;
}

async function loadWatching(supabase: ServiceClient & AdminClient, now: number): Promise<Watching> {
  const { data: prefs, error: prefsError } = await supabase.from('notification_preferences').select('user_id, kommun');
  if (prefsError) throw prefsError;
  const userKommuner: Record<string, string[]> = {};
  for (const pref of prefs ?? []) (userKommuner[pref.user_id] ??= []).push(pref.kommun);

  // No row means everything. Before the newer columns' migration has run, the older ones are read
  const userSettings: Record<string, NotifySettings> = {};
  let settingsRows: (SettingsRow & { user_id: string })[] | null = null;
  const full = await supabase
    .from('notification_settings')
    .select('user_id, types, min_risk, themes, quiet_start, quiet_end, near_lat, near_lng, near_radius_km');
  if (full.error) {
    const basic = await supabase.from('notification_settings').select('user_id, types, min_risk');
    if (basic.error) console.warn('Could not read notification settings, using defaults', basic.error.message);
    settingsRows = basic.data;
  } else {
    settingsRows = full.data;
  }
  for (const row of settingsRows ?? []) userSettings[row.user_id] = settingsFromRow(row);

  const userExtras: Record<string, NotifyExtras> = {};
  const extras = await supabase.from('notification_settings').select('user_id, all_sweden, kommun_chat, nearby_reports');
  if (extras.error) console.warn('Could not read the wider notification choices', extras.error.message);
  for (const row of (extras.data ?? []) as (ExtrasRow & { user_id: string })[]) userExtras[row.user_id] = extrasFromRow(row);

  // Mina platser: free accounts are notified about their first place, Pro about up to five
  const userPlaces: Record<string, WatchPlace[]> = {};
  const placesRead = await supabase.from('watch_places').select('id, user_id, label, kind, lat, lng, radius_km, created_at');
  if (placesRead.error) console.warn('Could not read watch places', placesRead.error.message);
  for (const row of (placesRead.data ?? []) as (WatchPlaceRow & { user_id: string })[]) {
    const place = placeFromRow(row);
    if (place) (userPlaces[row.user_id] ??= []).push(place);
  }
  const placesPro = await findProUsers(supabase, Object.keys(userPlaces).filter((id) => userPlaces[id].length > FREE_PLACES), now);
  for (const userId of Object.keys(userPlaces)) userPlaces[userId] = placesInUse(userPlaces[userId], placesPro.has(userId));

  return { userKommuner, userSettings, userPlaces, userExtras };
}

const extrasOf = (w: Watching, userId: string) => w.userExtras[userId] ?? extrasFromRow(null);
const settingsOf = (w: Watching, userId: string) => w.userSettings[userId] ?? settingsFromRow(null);

/** Sends one payload to these users' devices; drops the ones that expired. Returns users reached. */
async function pushToUsers(supabase: ServiceClient, userIds: string[], payload: string, vapidPublicKey: string, vapidPrivateKey: string): Promise<Set<string>> {
  const reached = new Set<string>();
  if (!userIds.length) return reached;
  const { data: subscriptions } = await supabase.from('push_subscriptions').select('*').in('user_id', userIds);
  const expired: string[] = [];
  for (const sub of (subscriptions ?? []) as PushSubscriptionRow[]) {
    const result = await sendPush(sub, payload, vapidPublicKey, vapidPrivateKey);
    if (result.ok) reached.add(sub.user_id);
    if (result.expired) expired.push(sub.endpoint);
  }
  if (expired.length) await supabase.from('push_subscriptions').delete().in('endpoint', expired);
  return reached;
}

/**
 * A new post in a kommun's discussion, to those who watch the kommun and asked for it, besides
 * those already told as a reply. At most once per ten minutes per person and discussion.
 */
async function sendKommunChat(
  supabase: ServiceClient & AdminClient,
  comment: { id: string; incident_id: string; user_id: string; text: string },
  author: string,
  skip: Set<string>,
  vapidPublicKey: string,
  vapidPrivateKey: string,
) {
  const slug = comment.incident_id.slice(KOMMUN_THREAD.length);
  const kommun = SWEDISH_MUNICIPALITIES.find((m) => kommunSlug(m.name) === slug)?.name;
  if (!kommun) return 0;
  const now = Date.now();
  const w = await loadWatching(supabase, now);
  const wanting = Object.entries(w.userKommuner)
    .filter(([userId, ks]) => !skip.has(userId) && ks.some((k) => kommunSlug(k) === slug) && extrasOf(w, userId).kommunChat && !inQuietHours(settingsOf(w, userId), now))
    .map(([userId]) => userId);
  if (!wanting.length) return 0;
  const key = chatLogKey(comment.incident_id, now);
  const { data: told } = await supabase.from('sent_push_log').select('user_id').eq('event_id', key).in('user_id', wanting);
  const toldSet = new Set((told ?? []).map((r: { user_id: string }) => r.user_id));
  const recipients = wanting.filter((id) => !toldSet.has(id));
  if (!recipients.length) return 0;
  const { title, body } = chatMessage({ author, text: comment.text, kommun });
  const reached = await pushToUsers(supabase, recipients, JSON.stringify({
    title, body, icon: '/pwa-192x192.png', badge: '/pwa-192x192.png',
    tag: `chat-${comment.incident_id}`,
    data: { url: safeAppPath(threadPath(comment.incident_id)) },
  }), vapidPublicKey, vapidPrivateKey);
  if (reached.size) await supabase.from('sent_push_log').insert([...reached].map((user_id) => ({ event_id: key, user_id })));
  return reached.size;
}

// A report's notifications are sent once: by its author shortly after it was made, or by an admin
// who approves it (PendingReports) while it is still news
const reportsSent = new Set<string>();
/** How old an approved report may be and still be told to those nearby */
const APPROVED_REPORT_WINDOW_MS = 3 * 60 * 60 * 1000;

/** A new report from someone on the spot, to those who watch the place and want reports */
async function sendReportNotifications(supabase: ServiceClient & AdminClient, requesterId: string, isAdmin: boolean, reportId: unknown, vapidPublicKey: string, vapidPrivateKey: string) {
  if (typeof reportId !== 'string' || !/^[0-9a-f-]{36}$/i.test(reportId)) return { sent: 0, reason: 'bad_request' };
  if (reportsSent.has(reportId)) return { sent: 0, reason: 'already_sent' };
  const { data: report } = await supabase
    .from('community_reports').select('id, user_id, category, area, lat, lng, event_id, created_at, status').eq('id', reportId).maybeSingle();
  if (!report || (report.user_id !== requesterId && !isAdmin)) return { sent: 0, reason: 'not_found' };
  const authorId: string = report.user_id;
  // A report waiting for an admin (_shared/reportReview) is not shown, so nobody is told of it
  if (report.status === 'pending') return { sent: 0, reason: 'pending' };
  if (Date.now() - Date.parse(report.created_at) > (isAdmin ? APPROVED_REPORT_WINDOW_MS : REPLY_WINDOW_MS)) return { sent: 0, reason: 'too_old' };
  reportsSent.add(reportId);

  const now = Date.now();
  // Is it now one of several reports from the same place ("Pågår nu", _shared/liveNow)?
  const { data: recent } = await supabase.from('community_reports')
    .select('id, user_id, category, area, lat, lng, event_id, created_at')
    .gte('created_at', new Date(now - LIVE_WINDOW_MS).toISOString()).not('lat', 'is', null).neq('status', 'pending').limit(500);
  const live: LiveHappening | null = happeningOf(findLiveHappenings((recent ?? []).map((r: { id: string; user_id: string; category: string | null; area: string | null; lat: number; lng: number; event_id: string | null; created_at: string }) => ({
    id: r.id, category: r.category, area: r.area, lat: r.lat, lng: r.lng, at: Date.parse(r.created_at), reporter: r.user_id, eventId: r.event_id,
  })), now), report.id);
  const reporters = new Set((live?.reports ?? []).map((r) => String(r.reporter)));
  const w = await loadWatching(supabase, now);
  const { data: blocks } = await supabase.from('user_blocks').select('blocker_id').eq('blocked_id', authorId);
  const blocked = new Set<string>((blocks ?? []).map((b: { blocker_id: string }) => b.blocker_id));
  const users = new Set([...Object.keys(w.userKommuner), ...Object.keys(w.userSettings), ...Object.keys(w.userPlaces), ...Object.keys(w.userExtras)]);
  const recipients: string[] = [];
  for (const userId of users) {
    if (userId === authorId || blocked.has(userId) || reporters.has(userId)) continue;
    const extras = extrasOf(w, userId); const settings = settingsOf(w, userId);
    if (!extras.reports || inQuietHours(settings, now)) continue;
    const here = placeForEvent(w.userPlaces[userId] ?? [], report) !== null
      || watchedKommunFor(report.area, w.userKommuner[userId] ?? []) !== null
      || nearEvent(settings, report);
    if (here) recipients.push(userId);
  }
  // Those who reported it earlier hear that more are there now: it is their news too
  let toReporters = 0;
  if (live) {
    const others = [...reporters].filter((id) => id !== authorId && !blocked.has(id));
    const growKey = `${liveLogKey(live.id)}:${live.people}`;
    const { data: heard } = others.length ? await supabase.from('sent_push_log').select('user_id').eq('event_id', growKey).in('user_id', others) : { data: [] };
    const heardSet = new Set((heard ?? []).map((r: { user_id: string }) => r.user_id));
    const told = await pushToUsers(supabase, others.filter((id) => !heardSet.has(id)), JSON.stringify({
      title: `🔴 Nu ${live.people} personer på plats`,
      body: `Fler ser samma sak${live.place ? ` i ${live.place}` : ''}. Det du rapporterade är nu Pågår nu.`,
      icon: '/pwa-192x192.png', badge: '/pwa-192x192.png', tag: `live-${live.id}`,
      data: { url: safeAppPath(`/flode?pagar=${live.id}`) },
    }), vapidPublicKey, vapidPrivateKey);
    if (told.size) await supabase.from('sent_push_log').insert([...told].map((user_id) => ({ event_id: growKey, user_id })));
    toReporters = told.size;
  }

  // Once it is "Pågår nu", those nearby hear of the happening (once each), not of each report
  const key = live ? liveLogKey(live.id) : `report:${report.id}`;
  const { data: told } = recipients.length
    ? await supabase.from('sent_push_log').select('user_id').eq('event_id', key).in('user_id', recipients)
    : { data: [] };
  const toldSet = new Set((told ?? []).map((r: { user_id: string }) => r.user_id));
  const fresh = recipients.filter((id) => !toldSet.has(id));
  if (!fresh.length) return { sent: 0, toReporters, live: !!live, reason: 'no_recipients' };
  const { title, body } = live ? liveMessage(live) : reportMessage({ category: report.category, area: report.area });
  const reached = await pushToUsers(supabase, fresh, JSON.stringify({
    title, body, icon: '/pwa-192x192.png', badge: '/pwa-192x192.png',
    tag: live ? `live-${live.id}` : `report-${report.id}`,
    data: { url: safeAppPath(live ? `/flode?pagar=${live.id}` : reportPath(report.event_id)) },
  }), vapidPublicKey, vapidPrivateKey);
  if (reached.size) await supabase.from('sent_push_log').insert([...reached].map((user_id) => ({ event_id: key, user_id })));
  return { sent: reached.size, recipients: fresh.length, toReporters, live: !!live };
}

// A comment's notifications are sent once, shortly after it was written, and only by its author
const REPLY_WINDOW_MS = 5 * 60 * 1000;
const repliesSent = new Set<string>();

async function sendReplyNotifications(supabase: ServiceClient & AdminClient, authorId: string, commentId: unknown, vapidPublicKey: string, vapidPrivateKey: string) {
  if (typeof commentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(commentId)) return { sent: 0, reason: 'bad_request' };
  if (repliesSent.has(commentId)) return { sent: 0, reason: 'already_sent' };
  const { data: comment } = await supabase
    .from('incident_comments').select('id, incident_id, user_id, text, created_at').eq('id', commentId).maybeSingle();
  if (!comment || comment.user_id !== authorId) return { sent: 0, reason: 'not_found' };
  if (Date.now() - Date.parse(comment.created_at) > REPLY_WINDOW_MS) return { sent: 0, reason: 'too_old' };
  repliesSent.add(commentId);

  const [{ data: thread }, { data: blocks }] = await Promise.all([
    supabase.from('incident_comments').select('id, user_id, created_at').eq('incident_id', comment.incident_id).order('created_at').limit(500),
    supabase.from('user_blocks').select('blocker_id').eq('blocked_id', authorId),
  ]);
  const blocked = new Set<string>((blocks ?? []).map((b: { blocker_id: string }) => b.blocker_id));
  const participants = [...new Set(((thread ?? []) as ThreadComment[]).map((c) => c.user_id))];
  const { data: profiles } = await supabase.from('profiles').select('id, display_name').in('id', participants);
  const names: Record<string, string> = {};
  for (const p of (profiles ?? []) as { id: string; display_name: string | null }[]) names[p.id] = p.display_name ?? '';
  // Whoever the comment answers (@Name) hears of it every time; the others once per round
  const answered = mentionedUsers(comment.text, names).filter((id) => id !== authorId && !blocked.has(id));
  const recipients = [...new Set([...answered, ...replyRecipients((thread ?? []) as ThreadComment[], comment, blocked)])];
  // Those who watch the kommun and asked for its discussion hear of new posts too
  const chat = comment.incident_id.startsWith(KOMMUN_THREAD)
    ? await sendKommunChat(supabase, comment, names[authorId] ?? '', new Set([authorId, ...blocked, ...recipients]), vapidPublicKey, vapidPrivateKey)
      .catch((e) => { console.warn('Kommun chat notifications failed', e instanceof Error ? e.message : e); return 0; })
    : 0;
  // Those who follow the thread (Följ händelse) without being answered here
  const followed = await sendFollowers(supabase, comment, names[authorId] ?? '', new Set([authorId, ...blocked, ...recipients]), vapidPublicKey, vapidPrivateKey)
    .catch((e) => { console.warn('Follow notifications failed', e instanceof Error ? e.message : e); return 0; });
  if (!recipients.length) return { sent: 0, chat, followed, reason: 'no_recipients' };

  const [{ data: event }, { data: subscriptions }] = await Promise.all([
    comment.incident_id.startsWith('kommun:')
      ? Promise.resolve({ data: null })
      : supabase.from('police_events_archive').select('title').eq('id', comment.incident_id).maybeSingle(),
    supabase.from('push_subscriptions').select('*').in('user_id', recipients),
  ]);
  const { title, body } = replyMessage({
    author: names[authorId] ?? '',
    text: comment.text,
    place: threadPlace(comment.incident_id, event?.title ?? null),
  });
  const payload = JSON.stringify({
    title,
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: `reply-${comment.incident_id}`,
    data: { url: safeAppPath(threadPath(comment.incident_id)) },
  });

  let sent = 0;
  const expired: string[] = [];
  for (const sub of (subscriptions ?? []) as PushSubscriptionRow[]) {
    const result = await sendPush(sub, payload, vapidPublicKey, vapidPrivateKey);
    if (result.ok) sent++;
    if (result.expired) expired.push(sub.endpoint);
  }
  if (expired.length) await supabase.from('push_subscriptions').delete().in('endpoint', expired);
  return { sent, chat, followed, recipients: recipients.length };
}

/**
 * A new comment, to those who follow the thread (event_follows) and aren't told otherwise. At most
 * once per quarter of an hour per person and thread (FOLLOW_GAP_MS), so a busy thread doesn't
 * buzz their phone for every message.
 */
async function sendFollowers(
  supabase: ServiceClient & AdminClient,
  comment: { id: string; incident_id: string; user_id: string; text: string },
  author: string,
  skip: Set<string>,
  vapidPublicKey: string,
  vapidPrivateKey: string,
) {
  const { data: follows, error } = await supabase.from('event_follows').select('user_id').eq('incident_id', comment.incident_id).limit(2000);
  // Before the migration has run there are no follows to find
  if (error || !follows?.length) return 0;
  const wanting = followRecipients((follows as { user_id: string }[]).map((f) => f.user_id), comment.user_id, skip);
  if (!wanting.length) return 0;
  const key = followLogKey(comment.incident_id, Date.now());
  const { data: told } = await supabase.from('sent_push_log').select('user_id').eq('event_id', key).in('user_id', wanting);
  const toldSet = new Set((told ?? []).map((r: { user_id: string }) => r.user_id));
  const fresh = wanting.filter((id) => !toldSet.has(id));
  if (!fresh.length) return 0;
  const { data: event } = comment.incident_id.startsWith(KOMMUN_THREAD)
    ? { data: null }
    : await supabase.from('police_events_archive').select('title').eq('id', comment.incident_id).maybeSingle();
  const { title, body } = followMessage({ author, text: comment.text, place: threadPlace(comment.incident_id, event?.title ?? null) });
  const reached = await pushToUsers(supabase, fresh, JSON.stringify({
    title, body, icon: '/pwa-192x192.png', badge: '/pwa-192x192.png',
    tag: `follow-${comment.incident_id}`,
    data: { url: safeAppPath(threadPath(comment.incident_id)) },
  }), vapidPublicKey, vapidPrivateKey);
  if (reached.size) await supabase.from('sent_push_log').insert([...reached].map((user_id) => ({ event_id: key, user_id })));
  return reached.size;
}

async function getRequestBody(req: Request) {
  const raw = await req.text();
  if (!raw) return {} as Record<string, unknown>;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error('Request body måste vara giltig JSON.');
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY');
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY');

    if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
      throw new Error('Saknade miljövariabler för push-flödet.');
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    apnsStore = tokenStore(supabase);
    const body = await getRequestBody(req);
    const mode = body.mode === 'test' ? 'test' : body.mode === 'weekly' ? 'weekly' : body.mode === 'health' ? 'health' : body.mode === 'reply' ? 'reply' : body.mode === 'report' ? 'report' : 'live';
    const token = getBearerToken(req);
    const isInternalCall = token === serviceRoleKey;

    // The weekly summary is started by the Sunday schedule with the public key. Anyone could call
    // it, but it only sends on Sunday evenings and to each user once a week.
    // The fetch-health check is started by a schedule when Polisen has gone quiet, or is back
    if (mode === 'health') {
      const result = await sendHealthAlert(supabase, vapidPublicKey, vapidPrivateKey, Date.now());
      return new Response(JSON.stringify(result), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (mode === 'weekly') {
      const result = await sendWeeklySummaries(supabase, vapidPublicKey, vapidPrivateKey, Date.now());
      return new Response(JSON.stringify(result), {
        status: result.reason === 'not_ready' ? 503 : 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let requestUserId: string | null = null;
    if (!isInternalCall && token) {
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data.user) {
        return new Response(JSON.stringify({ error: 'Ogiltig användarsession.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      requestUserId = data.user.id;
    }

    // Someone wrote in a thread: the others who have written there hear of it (_shared/replies)
    if (mode === 'reply') {
      if (!requestUserId) {
        return new Response(JSON.stringify({ error: 'Inte inloggad.' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const result = await sendReplyNotifications(supabase, requestUserId, body.commentId, vapidPublicKey, vapidPrivateKey);
      return new Response(JSON.stringify(result), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // A report someone just made on the spot (submit-community-report), sent by its author
    if (mode === 'report') {
      if (!requestUserId) {
        return new Response(JSON.stringify({ error: 'Inte inloggad.' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const { data: role } = await supabase.from('user_roles').select('role').eq('user_id', requestUserId).eq('role', 'admin').maybeSingle();
      const result = await sendReportNotifications(supabase, requestUserId, !!role, body.reportId, vapidPublicKey, vapidPrivateKey);
      return new Response(JSON.stringify(result), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Live broadcasts may only be triggered internally (service role key).
    if (mode !== 'test' && !isInternalCall) {
      return new Response(JSON.stringify({ error: 'Ej behörig.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (mode === 'test') {
      if (!requestUserId) {
        return new Response(JSON.stringify({ error: 'Du måste vara inloggad för att skicka testnotis.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: subscriptions, error: subscriptionsError } = await supabase
        .from('push_subscriptions')
        .select('*')
        .eq('user_id', requestUserId);

      if (subscriptionsError) throw subscriptionsError;
      if (!subscriptions || subscriptions.length === 0) {
        return new Response(JSON.stringify({ sent: 0, subscriptionCount: 0, results: [], error: 'Ingen sparad push subscription hittades.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const payload = JSON.stringify({
        title: '✅ Notiser fungerar',
        body: 'Så här ser det ut när något händer i dina bevakade områden.',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: 'crimealert-test',
        data: { url: safeAppPath(body.url) },
        requireInteraction: true,
      });

      const results = [];
      const expiredEndpoints: string[] = [];

      for (const sub of subscriptions as PushSubscriptionRow[]) {
        const result = await sendPush(sub, payload, vapidPublicKey, vapidPrivateKey);
        results.push({ endpoint: sub.endpoint, ...result });
        if (result.expired) expiredEndpoints.push(sub.endpoint);
      }

      if (expiredEndpoints.length > 0) {
        await supabase.from('push_subscriptions').delete().in('endpoint', expiredEndpoints);
      }

      const sent = results.filter((result) => result.ok).length;
      console.log('Push test result', JSON.stringify({ requestUserId, sent, subscriptionCount: subscriptions.length, results }));

      return new Response(JSON.stringify({ sent, subscriptionCount: subscriptions.length, expired_cleaned: expiredEndpoints.length, results }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Events archived in the last hour: new ones for Pro, and ones free accounts get after the delay
    const now = Date.now();
    const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    const { data: archivedEvents, error: eventsError } = await supabase
      .from('police_events_archive')
      .select('id, title, area, lat, lng, type, risk, time, original_type, location_precision, description')
      .gte('created_at', hourAgo)
      .not('original_type', 'ilike', '%sammanfattning%');

    if (eventsError) throw eventsError;
    // The events found in Polisen's summaries are hours old when the summary comes: not news
    const recentEvents = (archivedEvents ?? []).filter((event) => !isSummaryPart(event.id));
    if (recentEvents.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: 'no_new_events' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const watching = await loadWatching(supabase, now);
    const { userKommuner, userSettings, userPlaces } = watching;

    // Those who watch kommuner, a circle around a place, places of their own, or all of Sweden
    const watchers = new Set([
      ...Object.keys(userKommuner),
      ...Object.entries(userSettings).filter(([, s]) => s.near).map(([id]) => id),
      ...Object.keys(userPlaces),
      ...Object.entries(watching.userExtras).filter(([, e]) => e.allSweden).map(([id]) => id),
    ]);
    if (watchers.size === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: 'no_watchers' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userNotifications: Record<string, EventRow[]> = {};
    for (const event of recentEvents as EventRow[]) {
      for (const userId of watchers) {
        const settings = userSettings[userId] ?? settingsFromRow(null);
        const near = placeForEvent(userPlaces[userId] ?? [], event);
        const inArea = near !== null || watchedKommunFor(event.area, userKommuner[userId] ?? []) !== null || nearEvent(settings, event)
          || extrasOf(watching, userId).allSweden;
        if (!inArea || !wantsEvent(settings, event)) continue;
        if (!userNotifications[userId]) userNotifications[userId] = [];
        // Each user's own copy, saying which of their places it is near
        userNotifications[userId].push(near ? { ...event, near } : event);
      }
    }

    const userIds = Object.keys(userNotifications);
    if (userIds.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: 'no_matches' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const allEventIds = (recentEvents as EventRow[]).map((event) => event.id);
    const { data: alreadySent } = await supabase
      .from('sent_push_log')
      .select('event_id, user_id')
      .in('event_id', allEventIds)
      .in('user_id', userIds);

    const sentSet = new Set((alreadySent || []).map((row) => `${row.event_id}:${row.user_id}`));

    for (const [userId, events] of Object.entries(userNotifications)) {
      userNotifications[userId] = events.filter((event) => !sentSet.has(`${event.id}:${userId}`));
    }

    // Quiet hours: what happens then is not sent, now or when they end, so the morning doesn't
    // start with a pile of old events
    const quietLog: { event_id: string; user_id: string }[] = [];
    for (const [userId, events] of Object.entries(userNotifications)) {
      if (!events.length || !inQuietHours(userSettings[userId] ?? settingsFromRow(null), now)) continue;
      for (const event of events) quietLog.push({ event_id: event.id, user_id: userId });
      userNotifications[userId] = [];
    }
    if (quietLog.length) {
      const { error } = await supabase.from('sent_push_log').insert(quietLog);
      if (error) console.warn('Could not note events kept quiet', error.message);
    }

    // Free accounts hear about an event when it reaches their map, 15 minutes after it happened;
    // Pro at once. Pro status comes from what check-subscription stored, or Stripe if that is old.
    const waitingUsers = Object.entries(userNotifications)
      .filter(([, events]) => events.some((event) => !freeMayNotify(event.time, now)))
      .map(([userId]) => userId);
    const proUsers = await findProUsers(supabase, waitingUsers, now);
    for (const userId of waitingUsers) {
      if (!proUsers.has(userId)) {
        userNotifications[userId] = userNotifications[userId].filter((event) => freeMayNotify(event.time, now));
      }
    }

    for (const userId of Object.keys(userNotifications)) {
      if (userNotifications[userId].length === 0) {
        delete userNotifications[userId];
      }
    }

    const filteredUserIds = Object.keys(userNotifications);
    if (filteredUserIds.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: 'already_sent' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: subscriptions, error: subsError } = await supabase
      .from('push_subscriptions')
      .select('*')
      .in('user_id', filteredUserIds);

    if (subsError) throw subsError;
    if (!subscriptions || subscriptions.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: 'no_push_subs' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let sentCount = 0;
    const expiredEndpoints: string[] = [];

    for (const sub of subscriptions as PushSubscriptionRow[]) {
      const events = userNotifications[sub.user_id];
      if (!events?.length) continue;

      const message = buildPushMessage(events);
      const payload = JSON.stringify({
        title: message.title,
        body: message.body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: message.tag,
        data: { url: message.url, incidentId: message.incidentId },
        requireInteraction: true,
      });

      const result = await sendPush(sub, payload, vapidPublicKey, vapidPrivateKey);
      console.log('Push live result', JSON.stringify({ userId: sub.user_id, provider: pushProvider(sub.endpoint), eventCount: events.length, result }));

      if (result.ok) {
        sentCount++;
        const logEntries = events.map((event) => ({ event_id: event.id, user_id: sub.user_id }));
        await supabase.from('sent_push_log').insert(logEntries);
      } else if (result.expired) {
        expiredEndpoints.push(sub.endpoint);
      }
    }

    if (expiredEndpoints.length > 0) {
      await supabase.from('push_subscriptions').delete().in('endpoint', expiredEndpoints);
    }

    return new Response(JSON.stringify({ sent: sentCount, expired_cleaned: expiredEndpoints.length, subscriptionCount: subscriptions.length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Push notification error:', error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
