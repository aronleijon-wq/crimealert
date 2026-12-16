// Keeps two segments in Resend true to the database: everyone without Pro is in "Gratis", everyone
// with Pro is in "Pro", and nobody is in both. Run every hour by lifecycle-emails, so someone who
// gets Pro leaves the free list within the hour, and someone whose Pro ends goes back to it.
//
// The segments are found by name ("gratis" in the name, or "pro" as a word); RESEND_SEGMENT_GRATIS
// and RESEND_SEGMENT_PRO can name them by id instead. A segment that is missing is made. Adding
// someone to a segment never re-subscribes an address that unsubscribed: Resend keeps that.
// Contacts in a segment that are not accounts (added by hand) are left alone.
//
// A segment named "ALLA" (or RESEND_SEGMENT_ALLA) is for every account, free or Pro: anyone missing
// is added, nobody is taken out. Without it, nothing is made. Contacts this sync makes first never
// got into it at sign-in (newsletter.ts leaves an existing contact as it is), so this fills it.

import { RESEND_API, type NewsletterEnv } from './newsletter.ts';

type Fetch = typeof fetch;

export type Tier = 'gratis' | 'pro';
/** The tiers' segments, and the one for every account when there is one */
export type SegmentIds = Record<Tier, string> & { alla?: string };
export type SegmentKey = Tier | 'alla';

export const SEGMENT_NAMES: Record<Tier, string> = { gratis: 'Gratis användare', pro: 'Pro-användare' };

/** Resend takes about two requests a second */
export const SEGMENT_GAP_MS = 550;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface SegmentEnv extends NewsletterEnv {
  gratisId?: string;
  proId?: string;
  allaId?: string;
}

export const segmentEnv = (base: NewsletterEnv): SegmentEnv => ({
  ...base,
  gratisId: Deno.env.get('RESEND_SEGMENT_GRATIS') || undefined,
  proId: Deno.env.get('RESEND_SEGMENT_PRO') || undefined,
  allaId: Deno.env.get('RESEND_SEGMENT_ALLA') || undefined,
});

/** The segment for every account: "ALLA", "Alla användare" */
export const isAllaName = (name: string) => /^alla([^a-zåäö]|$)/i.test(name.trim());

/** Which tier a segment's name is about, if any */
export function tierOfName(name: string): Tier | null {
  const n = name.toLowerCase();
  if (n.includes('gratis')) return 'gratis';
  if (/(^|[^a-zåäö])pro([^a-zåäö]|$)/.test(n)) return 'pro';
  return null;
}

export interface Change { email: string; tier: SegmentKey; op: 'add' | 'remove' }

/**
 * What to change so each account is in its own tier's segment and not the other one. Those who
 * got Pro come first (so they stop getting the free list's e-mails), then new free accounts, then
 * those whose Pro ended, and last those missing from ALLA.
 */
export function segmentChanges(
  accounts: { email: string; pro: boolean }[],
  members: Record<Tier, Set<string>> & { alla?: Set<string> },
): Change[] {
  const toPro: Change[] = [];
  const toGratis: Change[] = [];
  const fromPro: Change[] = [];
  const toAlla: Change[] = [];
  const seen = new Set<string>();
  for (const a of accounts) {
    const email = a.email.toLowerCase();
    if (seen.has(email)) continue;
    seen.add(email);
    if (a.pro) {
      if (members.gratis.has(email)) toPro.push({ email, tier: 'gratis', op: 'remove' });
      if (!members.pro.has(email)) toPro.push({ email, tier: 'pro', op: 'add' });
    } else {
      if (!members.gratis.has(email)) toGratis.push({ email, tier: 'gratis', op: 'add' });
      if (members.pro.has(email)) fromPro.push({ email, tier: 'pro', op: 'remove' });
    }
    if (members.alla && !members.alla.has(email)) toAlla.push({ email, tier: 'alla', op: 'add' });
  }
  return [...toPro, ...toGratis, ...fromPro, ...toAlla];
}

const auth = (env: NewsletterEnv) => ({ Authorization: `Bearer ${env.apiKey}` });
const jsonAuth = (env: NewsletterEnv) => ({ ...auth(env), 'Content-Type': 'application/json' });

async function readJson<T>(res: Response, what: string): Promise<T> {
  if (!res.ok) throw new Error(`Resend ${what}: ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return await res.json() as T;
}

/** The segments' ids: from the secrets, else by name; Gratis and Pro are made when missing, ALLA is not */
export async function findSegments(env: SegmentEnv, fetcher: Fetch = fetch, wait = sleep): Promise<SegmentIds> {
  if (env.gratisId && env.proId && env.allaId) return { gratis: env.gratisId, pro: env.proId, alla: env.allaId };
  const list = await readJson<{ data: { id: string; name: string }[] }>(
    await fetcher(`${RESEND_API}/segments?limit=100`, { headers: auth(env) }), 'segments');
  const found: Partial<SegmentIds> = { gratis: env.gratisId, pro: env.proId };
  const alla = env.allaId ?? (list.data ?? []).find((s) => isAllaName(s.name))?.id;
  if (alla) found.alla = alla;
  for (const s of list.data ?? []) {
    const tier = tierOfName(s.name);
    if (tier && !found[tier]) found[tier] = s.id;
  }
  for (const tier of ['gratis', 'pro'] as const) {
    if (found[tier]) continue;
    await wait(SEGMENT_GAP_MS);
    const made = await readJson<{ id: string }>(await fetcher(`${RESEND_API}/segments`, {
      method: 'POST', headers: jsonAuth(env), body: JSON.stringify({ name: SEGMENT_NAMES[tier] }),
    }), 'create segment');
    found[tier] = made.id;
  }
  return found as SegmentIds;
}

/** Every address in a segment, lowercased */
export async function segmentMembers(env: NewsletterEnv, segmentId: string, fetcher: Fetch = fetch, wait = sleep): Promise<Set<string>> {
  const emails = new Set<string>();
  let after: string | undefined;
  for (let page = 0; page < 500; page++) {
    if (page > 0) await wait(SEGMENT_GAP_MS);
    const query = new URLSearchParams({ limit: '100' });
    if (after) query.set('after', after);
    const body = await readJson<{ data: { id: string; email: string }[]; has_more?: boolean }>(
      await fetcher(`${RESEND_API}/segments/${encodeURIComponent(segmentId)}/contacts?${query}`, { headers: auth(env) }), 'segment contacts');
    const rows = body.data ?? [];
    for (const c of rows) if (c.email) emails.add(c.email.toLowerCase());
    if (!body.has_more || !rows.length) break;
    after = rows[rows.length - 1].id;
  }
  return emails;
}

/** Puts an address in a segment; makes the contact first when Resend doesn't have it */
export async function addToSegment(env: NewsletterEnv, email: string, segmentId: string, fetcher: Fetch = fetch): Promise<boolean> {
  const url = `${RESEND_API}/contacts/${encodeURIComponent(email)}/segments/${encodeURIComponent(segmentId)}`;
  const res = await fetcher(url, { method: 'POST', headers: auth(env) });
  if (res.ok) return true;
  if (res.status !== 404) {
    console.warn('[segments] add said', res.status, (await res.text().catch(() => '')).slice(0, 200));
    return false;
  }
  const made = await fetcher(`${RESEND_API}/contacts`, {
    method: 'POST', headers: jsonAuth(env), body: JSON.stringify({ email, segments: [{ id: segmentId }] }),
  });
  if (!made.ok) console.warn('[segments] create said', made.status, (await made.text().catch(() => '')).slice(0, 200));
  return made.ok;
}

export async function removeFromSegment(env: NewsletterEnv, email: string, segmentId: string, fetcher: Fetch = fetch): Promise<boolean> {
  const url = `${RESEND_API}/contacts/${encodeURIComponent(email)}/segments/${encodeURIComponent(segmentId)}`;
  const res = await fetcher(url, { method: 'DELETE', headers: auth(env) });
  return res.ok || res.status === 404;
}

export interface SegmentSyncResult { added: number; removed: number; failed: number; left: number }

/**
 * Brings both segments in line with the accounts, until `deadline` (ms since epoch). What is not
 * done is done by the next run. Never throws.
 */
export async function syncSegments(
  env: SegmentEnv,
  accounts: { email: string; pro: boolean }[],
  deadline: number,
  fetcher: Fetch = fetch,
  wait = sleep,
  clock: () => number = Date.now,
): Promise<SegmentSyncResult | { skipped: string }> {
  if (!env.apiKey) return { skipped: 'RESEND_API_KEY saknas' };
  try {
    const ids = await findSegments(env, fetcher, wait);
    await wait(SEGMENT_GAP_MS);
    const gratis = await segmentMembers(env, ids.gratis, fetcher, wait);
    await wait(SEGMENT_GAP_MS);
    const pro = await segmentMembers(env, ids.pro, fetcher, wait);
    let alla: Set<string> | undefined;
    if (ids.alla) {
      await wait(SEGMENT_GAP_MS);
      alla = await segmentMembers(env, ids.alla, fetcher, wait);
    }
    const changes = segmentChanges(accounts, { gratis, pro, alla });
    const result: SegmentSyncResult = { added: 0, removed: 0, failed: 0, left: 0 };
    for (let i = 0; i < changes.length; i++) {
      if (clock() + SEGMENT_GAP_MS > deadline) { result.left = changes.length - i; break; }
      await wait(SEGMENT_GAP_MS);
      const c = changes[i];
      const ok = c.op === 'add'
        ? await addToSegment(env, c.email, ids[c.tier]!, fetcher)
        : await removeFromSegment(env, c.email, ids[c.tier]!, fetcher);
      if (!ok) result.failed++;
      else if (c.op === 'add') result.added++;
      else result.removed++;
    }
    return result;
  } catch (error) {
    console.warn('[segments] sync failed:', error instanceof Error ? error.message : error);
    return { skipped: error instanceof Error ? error.message : String(error) };
  }
}
