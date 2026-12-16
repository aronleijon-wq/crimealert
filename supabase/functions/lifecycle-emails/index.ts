// The e-mails to new accounts (_shared/lifecycleEmails): run every hour by the schedule in the
// migration lifecycle_emails. Each due e-mail is claimed in lifecycle_email_log before it is sent,
// so two runs never send the same one; a failed send gives the claim back for the next run.
// ?optout=<token> (the link in every e-mail, and the one-click List-Unsubscribe) stops them all.
// Everyone who starts Pro gets a welcome to Pro, once (pro_status says who has Pro; the first run
// only notes those who already have it, so existing members get nothing).
// { preview: true } from a signed-in admin (the admin page's button) sends all five, marked
// [Test], to the admin's own address, with a real week from their kommun, and logs nothing.
// { monthly: { count | preview | start | stop: true, month? } } from a signed-in admin is the
// month's reported crimes (_shared/monthlyCrimes) to every account: count says to how many,
// preview sends the three versions to the admin, start puts the month in line (ingest_state
// monthly-email:YYYY-MM) and the hourly run sends a little a day, under Resend's free 100 a day,
// until all have it; stop takes it out of line. Each is logged as monthly:YYYY-MM, so nobody gets two.
// Last in each hourly run, the Gratis and Pro segments in Resend are brought in line with who has
// Pro (_shared/newsletterSegments), so a broadcast to Gratis never reaches someone who pays.
//
// Needs RESEND_API_KEY (as admin-alerts); LIFECYCLE_FROM picks the sender, else
// CrimeAlert <hej@crimealert.se>. Without the key it does nothing.
import { createClient } from 'npm:@supabase/supabase-js@2.97.0';
import { listable, newsletterEnv, RESEND_API } from '../_shared/newsletter.ts';
import { segmentEnv, syncSegments } from '../_shared/newsletterSegments.ts';
import Stripe from 'https://esm.sh/stripe@18.5.0';
import {
  FREE_PREMIUM_EMAILS, lookupProUntil, needsRenewalCheck, proUntilActive, rememberProStatus, type ProStatusRow,
} from '../_shared/premium.ts';
import { kommunSlug } from '../_shared/kommunSlug.ts';
import { MONTH_DAYS, summarizeKommun, summarizeMonth, type SummaryEvent } from '../_shared/weeklySummary.ts';
import {
  dueEmail, lifecycleEmail, logKind, monthlyEmail, optOutToken, readOptOutToken, type Candidate, type KommunWeekLite, type LifecycleKind,
} from '../_shared/lifecycleEmails.ts';
import {
  monthFacts, monthRange, newestWholeMonth, previousMonth, publishedPerKommun, WHOLE_MONTH_DAYS,
  dayStart, daysLeft, inSendingHours, monthlyBudget, MONTHLY_PER_DAY,
  type ArchiveEvent, type DayRow, type MonthFacts, type SumRow,
} from '../_shared/monthlyCrimes.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(SUPABASE_URL, SECRET);
const FN_URL = `${SUPABASE_URL}/functions/v1/lifecycle-emails`;
const DAY = 24 * 60 * 60 * 1000;
/** Resend takes a couple of requests a second; a run sends at most this many */
const MAX_PER_RUN = 150;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
/** The site, where the opt-out link ends (pages/Avregistrerad) */
const SITE_URL = 'https://crimealert.se';

async function readAll<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await fetchPage(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

const chunks = <T,>(list: T[], size = 200) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

async function optOut(token: string | null): Promise<boolean> {
  const userId = await readOptOutToken(token, SECRET);
  if (!userId) return false;
  const { error } = await db.from('email_optouts').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return true;
}

// Apple's private relay addresses (@privaterelay.appleid.com) get the e-mails too: crimealert.se and
// send.crimealert.se are registered with Apple (Sign in with Apple for Email Communication)
const fromAddress = () => Deno.env.get('LIFECYCLE_FROM') || 'CrimeAlert <hej@crimealert.se>';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** "Avregistrera dig" in the e-mail: a page on the site (pages/Avregistrera) that hands the token on to this function */
const unsubscribeFor = async (userId: string) => `${SITE_URL}/avregistrera?optout=${encodeURIComponent(await optOutToken(userId, SECRET))}`;
/** Mail apps' one-click unsubscribe posts straight here: the same token, at this function */
const oneClickFor = (unsubscribeUrl: string) => unsubscribeUrl.replace(`${SITE_URL}/avregistrera`, FN_URL);

type Mail = { subject: string; html: string; text: string };
type Kind = LifecycleKind | 'monthly';

const mailBody = (to: string, kind: Kind, mail: Mail, unsubscribeUrl: string) => ({
  from: fromAddress(), to: [to], reply_to: 'kontakt@crimealert.se', subject: mail.subject, html: mail.html, text: mail.text,
  headers: { 'List-Unsubscribe': `<${oneClickFor(unsubscribeUrl)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  tags: [{ name: 'lifecycle', value: kind }],
});

/** One e-mail through Resend; true when it was taken */
async function sendMail(resendKey: string, to: string, kind: Kind, mail: Mail, unsubscribeUrl: string): Promise<boolean> {
  const res = await fetch(`${RESEND_API}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(mailBody(to, kind, mail, unsubscribeUrl)),
  });
  if (!res.ok) console.error('[lifecycle-emails] Resend', res.status, (await res.text()).slice(0, 300));
  return res.ok;
}

/** Up to 100 e-mails in one request to Resend; for each, whether it was taken */
async function sendBatch(resendKey: string, kind: Kind, mails: { to: string; mail: Mail; unsubscribeUrl: string }[]): Promise<boolean[]> {
  const res = await fetch(`${RESEND_API}/emails/batch`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(mails.map((m) => mailBody(m.to, kind, m.mail, m.unsubscribeUrl))),
  });
  if (res.ok) return mails.map(() => true);
  console.error('[lifecycle-emails] Resend batch', res.status, (await res.text()).slice(0, 300));
  // Too many, or Resend is down: try again later
  if (res.status === 429 || res.status >= 500) return mails.map(() => false);
  // One address Resend does not take stops the whole batch: then one at a time
  const taken: boolean[] = [];
  for (const m of mails) {
    taken.push(await sendMail(resendKey, m.to, kind, m.mail, m.unsubscribeUrl));
    await wait(550);
  }
  return taken;
}

type ReportedMonth = NonNullable<KommunWeekLite['reported']>;

/**
 * The newest whole month of Polisen's list of reported crimes in each kommun, against the events
 * Polisen published there the same month, for the e-mails about the week. None when that month is
 * older than the one before last: old numbers would mislead. Never throws: the e-mails go without.
 */
async function reportedMonths(kommuner: string[], now: number): Promise<Map<string, ReportedMonth>> {
  const out = new Map<string, ReportedMonth>();
  if (!kommuner.length) return out;
  try {
    const days = await readAll<DayRow>((f, t) => db.from('reported_crime_month_days').select('month, days').order('month').range(f, t));
    const month = newestWholeMonth(days);
    if (!month || month < previousMonth(previousMonth(new Date(now).toISOString().slice(0, 7)))) return out;
    const sums = await readAll<SumRow>((f, t) => db.from('reported_crime_month_sums').select('month, kommun, category, reports')
      .eq('month', `${month}-01`).in('kommun', kommuner).order('kommun').order('category').range(f, t));
    const { from, to } = monthRange(month);
    const events = await readAll<ArchiveEvent>((f, t) => db.from('police_events_archive').select('area, original_type')
      .gte('time', from).lt('time', to).order('id').range(f, t));
    const published = publishedPerKommun(events, kommuner);
    for (const k of kommuner) {
      const reports = sums.filter((r) => r.kommun === k).reduce((n, r) => n + r.reports, 0);
      if (reports > 0) out.set(k, { month, reports, published: published.get(k) ?? 0 });
    }
  } catch (e) {
    console.error('[lifecycle-emails] reported month', e);
  }
  return out;
}

/** Polisen's last 30 days: the week, the week before, and the month for a quiet week */
const lastMonth = (now: number) => readAll<SummaryEvent>((f, t) => db.from('police_events_archive').select('area, original_type, time')
  .gte('time', new Date(now - MONTH_DAYS * DAY).toISOString()).order('time', { ascending: false }).range(f, t));

/** The welcome to Pro for those who got Pro since the last run; returns how many were sent */
async function proWelcomes(resendKey: string, now: number): Promise<number> {
  const STATE = 'lifecycle-pro-welcome';
  const { data: state } = await db.from('ingest_state').select('last_run_at').eq('key', STATE).maybeSingle();
  // 'infinity' (Pro for good) is later than any date too
  const pros = await readAll<{ user_id: string }>((f, t) => db.from('pro_status').select('user_id').gt('pro_until', new Date(now).toISOString()).range(f, t));
  const ids = [...new Set(pros.map((p) => p.user_id))];
  const welcomed = new Set((await Promise.all(chunks(ids).map((part) =>
    readAll<{ user_id: string }>((f, t) => db.from('lifecycle_email_log').select('user_id').eq('kind', 'pro_welcome').in('user_id', part).range(f, t))))).flat().map((r) => r.user_id));
  const fresh = ids.filter((id) => !welcomed.has(id));

  if (!state) {
    // First run: those who have Pro already are noted, not welcomed
    for (const part of chunks(fresh)) {
      const { error } = await db.from('lifecycle_email_log').upsert(part.map((user_id) => ({ user_id, kind: 'pro_welcome' })), { onConflict: 'user_id,kind', ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
    await db.from('ingest_state').upsert({ key: STATE, last_run_at: new Date(now).toISOString() }, { onConflict: 'key' });
    return 0;
  }

  const opted = new Set((await Promise.all(chunks(fresh).map((part) =>
    readAll<{ user_id: string }>((f, t) => db.from('email_optouts').select('user_id').in('user_id', part).range(f, t))))).flat().map((r) => r.user_id));
  let sent = 0;
  for (const id of fresh.slice(0, 50)) {
    if (opted.has(id)) continue;
    const { data: claimed, error } = await db.from('lifecycle_email_log')
      .upsert({ user_id: id, kind: 'pro_welcome' }, { onConflict: 'user_id,kind', ignoreDuplicates: true }).select('user_id');
    if (error) throw new Error(error.message);
    if (!claimed?.length) continue;
    const email = (await db.auth.admin.getUserById(id)).data.user?.email;
    if (!email) continue;
    const unsubscribeUrl = await unsubscribeFor(id);
    const mail = lifecycleEmail('pro_welcome', { now, week: null, unsubscribeUrl });
    if (await sendMail(resendKey, email, 'pro_welcome', mail, unsubscribeUrl)) sent++;
    else await db.from('lifecycle_email_log').delete().eq('user_id', id).eq('kind', 'pro_welcome');
    await wait(550);
  }
  await db.from('ingest_state').upsert({ key: STATE, last_run_at: new Date(now).toISOString() }, { onConflict: 'key' });
  return sent;
}

/** The signed-in admin who called, or the answer that says why not */
async function adminOf(req: Request): Promise<{ id: string; email: string } | Response> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user?.email) return json({ error: 'Inte inloggad' }, 401);
  const { data: role } = await db.from('user_roles').select('role').eq('user_id', user.id).eq('role', 'admin').maybeSingle();
  if (!role) return json({ error: 'Bara för admin' }, 403);
  return { id: user.id, email: user.email };
}

/** The first kommun an account watches, or null */
async function firstKommun(userId: string): Promise<string | null> {
  const { data: pref } = await db.from('notification_preferences').select('kommun').eq('user_id', userId).order('created_at').limit(1).maybeSingle();
  return (pref as { kommun?: string } | null)?.kommun || null;
}

/** All five e-mails to the admin who asked, as a new account in their kommun would get them */
async function preview(req: Request, now: number): Promise<Response> {
  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!resendKey) return json({ error: 'RESEND_API_KEY saknas' }, 503);
  const user = await adminOf(req);
  if (user instanceof Response) return user;

  const kommun = (await firstKommun(user.id)) ?? 'Stockholm';
  const reported = (await reportedMonths([kommun], now)).get(kommun) ?? null;
  const events = await lastMonth(now);
  const week = { ...summarizeKommun(events, kommun, now), month: summarizeMonth(events, kommun, now), slug: kommunSlug(kommun), reported };
  const unsubscribeUrl = await unsubscribeFor(user.id);
  const sent: string[] = [];
  for (const kind of ['welcome', 'day3', 'day7', 'comeback', 'pro_welcome'] as const) {
    const mail = lifecycleEmail(kind, { now, week, unsubscribeUrl });
    if (await sendMail(resendKey, user.email, kind, { ...mail, subject: `[Test] ${mail.subject}` }, unsubscribeUrl)) sent.push(kind);
    await wait(550);
  }
  return json({ sent: sent.length, to: user.email, kommun });
}

// ── The month's reported crimes ──

/** E-mails in one request to Resend, at most 100 */
const MONTHLY_BATCH = 100;
/** The month waiting to go out, in ingest_state */
const QUEUE = 'monthly-email:';

/** The month's numbers: the sums of the month and the month before, and Polisen's published events */
async function monthData(asked: unknown) {
  const days = await readAll<DayRow>((f, t) => db.from('reported_crime_month_days').select('month, days').order('month').range(f, t));
  const uploaded = new Set(days.map((d) => d.month.slice(0, 7)));
  const month = typeof asked === 'string' && uploaded.has(asked) ? asked : newestWholeMonth(days);
  if (!month) return null;
  const previous = previousMonth(month);
  const sums = await readAll<SumRow>((f, t) => db.from('reported_crime_month_sums').select('month, kommun, category, reports')
    .in('month', [`${month}-01`, `${previous}-01`]).order('month').order('kommun').order('category').range(f, t));
  const { from, to } = monthRange(month);
  const events = await readAll<ArchiveEvent>((f, t) => db.from('police_events_archive').select('area, original_type')
    .gte('time', from).lt('time', to).order('id').range(f, t));
  const whole = new Set(days.filter((d) => d.days >= WHOLE_MONTH_DAYS).map((d) => d.month.slice(0, 7)));
  return { month, sums, events, whole };
}

/** Each place's facts, worked out once: a kommun, or '' for the whole country */
function factsOf(data: NonNullable<Awaited<ReturnType<typeof monthData>>>, kommuner: string[]) {
  const published = publishedPerKommun(data.events, kommuner);
  const cache = new Map<string, MonthFacts>();
  return (kommun: string | null): MonthFacts => {
    const key = kommun ?? '';
    if (!cache.has(key)) cache.set(key, monthFacts(data.sums, data.month, kommun, published, data.whole));
    return cache.get(key)!;
  };
}

interface Recipient { id: string; email: string; kommun: string | null; pro: boolean }

/** At most this many ended Pro periods are checked with Stripe in a run; the rest wait an hour */
const RENEWAL_CHECKS_PER_RUN = 25;

/**
 * pro_status with each Pro that ran out unchecked (needsRenewalCheck) asked of Stripe again, so a
 * trial that turned paid, or a renewal, counts as Pro without the user opening the app
 */
async function renewalChecked(rows: ProStatusRow[], users: { id: string; email?: string | null }[], now: number): Promise<ProStatusRow[]> {
  const due = rows.filter((r) => needsRenewalCheck(r, now)).slice(0, RENEWAL_CHECKS_PER_RUN);
  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  if (!due.length || !stripeKey) return rows;
  const stripe = new Stripe(stripeKey, { apiVersion: '2025-08-27.basil' });
  const emailOf = new Map(users.map((u) => [u.id, u.email]));
  const fresh = new Map<string, string | null>();
  for (const r of due) {
    const email = emailOf.get(r.user_id);
    if (!email) continue;
    try {
      fresh.set(r.user_id, await rememberProStatus(db, r.user_id, await lookupProUntil(stripe, email, now)));
    } catch (e) {
      console.warn('[lifecycle-emails] renewal check', e instanceof Error ? e.message : e);
    }
  }
  return rows.map((r) => (fresh.has(r.user_id) ? { ...r, pro_until: fresh.get(r.user_id)! } : r));
}

/** Every account with a confirmed address, and whether it has Pro now (Stripe, Apple, an invite or the free list) */
async function accountsWithPro(now: number): Promise<{ id: string; email: string; pro: boolean }[]> {
  const users: { id: string; email?: string | null; email_confirmed_at?: string | null }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    users.push(...data.users);
    if (data.users.length < 1000) break;
  }
  const at = new Date(now).toISOString();
  const [stored, apple, invites] = await Promise.all([
    readAll<ProStatusRow>((f, t) => db.from('pro_status').select('user_id, pro_until, checked_at').order('user_id').range(f, t)),
    readAll<{ user_id: string | null }>((f, t) => db.from('apple_subscriptions').select('user_id').gt('expires_at', at).order('original_transaction_id').range(f, t)),
    readAll<{ user_id: string }>((f, t) => db.from('invite_codes').select('user_id').gt('pro_until', at).order('user_id').range(f, t)),
  ]);
  const pros = await renewalChecked(stored, users, now);
  const pro = new Set([
    ...pros.filter((p) => proUntilActive(p.pro_until, now)).map((p) => p.user_id),
    ...apple.map((a) => a.user_id).filter((id): id is string => !!id),
    ...invites.map((i) => i.user_id),
  ]);
  return users.filter(listable).map((u) => ({
    id: u.id, email: u.email!, pro: pro.has(u.id) || FREE_PREMIUM_EMAILS.includes(u.email!.toLowerCase()),
  }));
}

/** Everyone who should get the month's e-mail and has not yet; and how many already have */
async function monthlyRecipients(month: string, now: number): Promise<{ todo: Recipient[]; done: number }> {
  const [accounts, optouts, logs, prefs] = await Promise.all([
    accountsWithPro(now),
    readAll<{ user_id: string }>((f, t) => db.from('email_optouts').select('user_id').order('user_id').range(f, t)),
    readAll<{ user_id: string }>((f, t) => db.from('lifecycle_email_log').select('user_id').eq('kind', `monthly:${month}`).order('user_id').range(f, t)),
    readAll<{ user_id: string; kommun: string }>((f, t) => db.from('notification_preferences').select('user_id, kommun').order('created_at').order('user_id').order('kommun').range(f, t)),
  ]);
  const opted = new Set(optouts.map((o) => o.user_id));
  const sent = new Set(logs.map((l) => l.user_id));
  const kommunOf = new Map<string, string>();
  for (const p of prefs) if (!kommunOf.has(p.user_id)) kommunOf.set(p.user_id, p.kommun);

  const todo: Recipient[] = [];
  let done = 0;
  for (const a of accounts) {
    if (opted.has(a.id)) continue;
    if (sent.has(a.id)) { done++; continue; }
    todo.push({ id: a.id, email: a.email, kommun: kommunOf.get(a.id) ?? null, pro: a.pro });
  }
  return { todo, done };
}

/** E-mails sent today: in all (the welcome e-mails too) and of the month's */
async function sentToday(now: number): Promise<{ all: number; monthly: number }> {
  const since = dayStart(now);
  const [all, monthly] = await Promise.all([
    db.from('lifecycle_email_log').select('user_id', { count: 'exact', head: true }).gte('sent_at', since),
    db.from('lifecycle_email_log').select('user_id', { count: 'exact', head: true }).gte('sent_at', since).like('kind', 'monthly:%'),
  ]);
  if (all.error || monthly.error) throw new Error((all.error ?? monthly.error)!.message);
  return { all: all.count ?? 0, monthly: monthly.count ?? 0 };
}

/** The month in line to go out, or null */
async function queuedMonth(): Promise<string | null> {
  const { data } = await db.from('ingest_state').select('key').like('key', `${QUEUE}%`).order('key', { ascending: false }).limit(1);
  return (data as { key: string }[] | null)?.[0]?.key.slice(QUEUE.length) ?? null;
}

/** Up to `limit` of the month's e-mails, claimed first so two runs never send the same one */
async function sendMonthly(resendKey: string, data: NonNullable<Awaited<ReturnType<typeof monthData>>>, now: number, limit: number) {
  const { month } = data;
  const { todo, done } = await monthlyRecipients(month, now);
  const kommuner = [...new Set(todo.map((r) => r.kommun).filter((k): k is string => !!k))];
  const facts = factsOf(data, kommuner);
  // A kommun without a single reported crime is a name Polisen's list does not use: the country then
  const factsFor = (r: Recipient) => (r.kommun && facts(r.kommun).reports > 0 ? facts(r.kommun) : facts(null));

  const kind = `monthly:${month}`;
  let sent = 0;
  let failed = 0;
  let taken = 0;
  for (let i = 0; i < Math.min(todo.length, limit); i += MONTHLY_BATCH) {
    const part = todo.slice(i, Math.min(i + MONTHLY_BATCH, limit));
    const { data: claimed, error } = await db.from('lifecycle_email_log')
      .upsert(part.map((r) => ({ user_id: r.id, kind })), { onConflict: 'user_id,kind', ignoreDuplicates: true }).select('user_id');
    if (error) throw new Error(error.message);
    const ours = new Set((claimed ?? []).map((c: { user_id: string }) => c.user_id));
    taken += part.length - ours.size;
    const batch = part.filter((r) => ours.has(r.id));
    if (!batch.length) continue;

    const mails = await Promise.all(batch.map(async (r) => {
      const unsubscribeUrl = await unsubscribeFor(r.id);
      return { to: r.email, mail: monthlyEmail({ now, facts: factsFor(r), pro: r.pro, unsubscribeUrl }), unsubscribeUrl };
    }));
    const results = await sendBatch(resendKey, 'monthly', mails);
    const lost = batch.filter((_, j) => !results[j]).map((r) => r.id);
    sent += batch.length - lost.length;
    failed += lost.length;
    // A claim whose e-mail was not taken is given back, for the next run
    for (const ids of chunks(lost)) await db.from('lifecycle_email_log').delete().eq('kind', kind).in('user_id', ids);
    if (lost.length === batch.length) break;
    await wait(600);
  }
  return { month, sent, failed, left: Math.max(0, todo.length - sent - taken), done: done + sent + taken };
}

/** The month in line, as much as today allows; out of line when everyone has it */
async function monthlyDrip(resendKey: string, now: number, force = false) {
  const month = await queuedMonth();
  if (!month) return null;
  if (!force && !inSendingHours(now)) return { month, sent: 0, reason: 'night' };
  const today = await sentToday(now);
  const limit = monthlyBudget(today.all, today.monthly);
  const data = await monthData(month);
  if (!data || data.month !== month) {
    await db.from('ingest_state').delete().eq('key', `${QUEUE}${month}`);
    return { month, sent: 0, reason: 'month_gone' };
  }
  const result = limit > 0 ? await sendMonthly(resendKey, data, now, limit) : null;
  if (result && result.left === 0) await db.from('ingest_state').delete().eq('key', `${QUEUE}${month}`);
  return result ?? { month, sent: 0, reason: 'daily_limit' };
}

async function monthly(req: Request, body: { month?: unknown; count?: boolean; preview?: boolean; start?: boolean; stop?: boolean }, now: number): Promise<Response> {
  const user = await adminOf(req);
  if (user instanceof Response) return user;
  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!resendKey && (body.preview || body.start)) return json({ error: 'RESEND_API_KEY saknas' }, 503);

  if (body.stop) {
    const { error } = await db.from('ingest_state').delete().like('key', `${QUEUE}%`);
    if (error) throw new Error(error.message);
    return json({ stopped: true });
  }

  const data = await monthData(body.month);
  if (!data) return json({ error: 'Ingen hel månad är uppladdad' }, 409);
  const { month } = data;

  if (body.preview) {
    const kommun = (await firstKommun(user.id)) ?? 'Stockholm';
    const facts = factsOf(data, [kommun]);
    const unsubscribeUrl = await unsubscribeFor(user.id);
    const versions = [
      { label: 'Pro', facts: facts(kommun), pro: true },
      { label: 'Utan Pro', facts: facts(kommun), pro: false },
      { label: 'Utan kommun', facts: facts(null), pro: false },
    ];
    let sent = 0;
    for (const v of versions) {
      const mail = monthlyEmail({ now, facts: v.facts, pro: v.pro, unsubscribeUrl });
      if (await sendMail(resendKey!, user.email, 'monthly', { ...mail, subject: `[Test, ${v.label}] ${mail.subject}` }, unsubscribeUrl)) sent++;
      await wait(550);
    }
    return json({ month, sent, to: user.email, kommun });
  }

  if (body.start) {
    // One month at a time in line: a new month replaces the old
    await db.from('ingest_state').delete().like('key', `${QUEUE}%`);
    const { error } = await db.from('ingest_state').upsert({ key: `${QUEUE}${month}`, last_run_at: new Date(now).toISOString() }, { onConflict: 'key' });
    if (error) throw new Error(error.message);
    // The first ones now, whatever the hour: the admin is awake
    const first = await monthlyDrip(resendKey!, now, true);
    return json({ month, queued: true, sent: first?.sent ?? 0 });
  }

  const { todo, done } = await monthlyRecipients(month, now);
  const queued = (await queuedMonth()) === month;
  return json({
    month, recipients: todo.length, done, pro: todo.filter((r) => r.pro).length, withKommun: todo.filter((r) => r.kommun).length,
    queued, perDay: MONTHLY_PER_DAY, days: daysLeft(todo.length),
  });
}

/** The Gratis and Pro segments get what time is left; they stop this long after the run began */
const SEGMENTS_STOP_MS = 120_000;
const SEGMENTS_MAX_MS = 60_000;

/**
 * Every hour: the e-mails to new accounts first, then the month's e-mail with what room is left,
 * then the Gratis and Pro segments in Resend (_shared/newsletterSegments)
 */
async function run(now: number) {
  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!resendKey) return { sent: 0, reason: 'RESEND_API_KEY saknas' };
  const result = await runLifecycle(resendKey, now);
  const monthly = await monthlyDrip(resendKey, now).catch((e) => { console.error('[lifecycle-emails] monthly', e); return null; });
  const deadline = Math.min(now + SEGMENTS_STOP_MS, Date.now() + SEGMENTS_MAX_MS);
  const segments = await accountsWithPro(now)
    .then((accounts) => syncSegments(segmentEnv(newsletterEnv()), accounts, deadline))
    .catch((e) => { console.error('[lifecycle-emails] segments', e); return null; });
  return { ...result, monthly, segments };
}

async function runLifecycle(resendKey: string, now: number) {

  // The welcome to Pro first: it is about something that just happened
  const proWelcomed = await proWelcomes(resendKey, now).catch((e) => { console.error('[lifecycle-emails] pro welcome', e); return 0; });

  const { data: rows, error } = await db.rpc('lifecycle_candidates');
  if (error) return { sent: 0, proWelcomed, reason: `lifecycle_candidates: ${error.message}` };
  const accounts = ((rows ?? []) as { id: string; email: string; created_at: string; last_used: string | null }[])
    .filter((r) => r.email);
  if (!accounts.length) return { sent: 0, proWelcomed, reason: 'nothing_due' };
  const ids = accounts.map((a) => a.id);

  const [logs, optouts, pros, prefs] = await Promise.all([
    Promise.all(chunks(ids).map((part) => readAll<{ user_id: string; kind: string; sent_at: string }>((f, t) => db.from('lifecycle_email_log').select('user_id, kind, sent_at').in('user_id', part).range(f, t)))).then((p) => p.flat()),
    Promise.all(chunks(ids).map((part) => readAll<{ user_id: string }>((f, t) => db.from('email_optouts').select('user_id').in('user_id', part).range(f, t)))).then((p) => p.flat()),
    Promise.all(chunks(ids).map((part) => readAll<{ user_id: string; pro_until: string | null }>((f, t) => db.from('pro_status').select('user_id, pro_until').in('user_id', part).range(f, t)))).then((p) => p.flat()),
    Promise.all(chunks(ids).map((part) => readAll<{ user_id: string; kommun: string; created_at: string }>((f, t) => db.from('notification_preferences').select('user_id, kommun, created_at').in('user_id', part).order('created_at').range(f, t)))).then((p) => p.flat()),
  ]);
  const sentOf = new Map<string, { kind: string; at: number }[]>();
  for (const l of logs) sentOf.set(l.user_id, [...(sentOf.get(l.user_id) ?? []), { kind: l.kind, at: Date.parse(l.sent_at) }]);
  const opted = new Set(optouts.map((o) => o.user_id));
  const pro = new Set(pros.filter((p) => proUntilActive(p.pro_until, now)).map((p) => p.user_id));
  const kommunOf = new Map<string, string>();
  for (const p of prefs) if (!kommunOf.has(p.user_id)) kommunOf.set(p.user_id, p.kommun);

  const due: { id: string; email: string; kind: LifecycleKind }[] = [];
  for (const a of accounts) {
    const c: Candidate = {
      createdAt: Date.parse(a.created_at),
      lastUsedAt: a.last_used ? Date.parse(a.last_used) : null,
      pro: pro.has(a.id),
      optedOut: opted.has(a.id),
      sent: sentOf.get(a.id) ?? [],
    };
    const kind = dueEmail(c, now);
    if (kind) due.push({ id: a.id, email: a.email, kind });
  }
  if (!due.length) return { sent: 0, proWelcomed, reason: 'nothing_due' };

  // Polisen's last 30 days, for the e-mails that tell what happened in a kommun
  const needsWeek = due.some((d) => (d.kind === 'day3' || d.kind === 'comeback') && kommunOf.has(d.id));
  const events = needsWeek ? await lastMonth(now) : [];
  // And the last whole month of all reported crimes there
  const weekKommuner = [...new Set(due.filter((d) => d.kind === 'day3' || d.kind === 'comeback').map((d) => kommunOf.get(d.id)).filter((k): k is string => !!k))];
  const reported = needsWeek ? await reportedMonths(weekKommuner, now) : new Map<string, ReportedMonth>();
  const weeks = new Map<string, KommunWeekLite>();
  const weekOf = (kommun: string | undefined): KommunWeekLite | null => {
    if (!kommun) return null;
    if (!weeks.has(kommun)) weeks.set(kommun, { ...summarizeKommun(events, kommun, now), month: summarizeMonth(events, kommun, now), slug: kommunSlug(kommun), reported: reported.get(kommun) ?? null });
    return weeks.get(kommun)!;
  };

  let sent = 0;
  const failed: string[] = [];
  for (const d of due.slice(0, MAX_PER_RUN)) {
    const key = logKind(d.kind, now);
    const { data: claimed, error: claimError } = await db.from('lifecycle_email_log')
      .upsert({ user_id: d.id, kind: key }, { onConflict: 'user_id,kind', ignoreDuplicates: true }).select('user_id');
    if (claimError) throw new Error(claimError.message);
    if (!claimed?.length) continue;

    const unsubscribeUrl = await unsubscribeFor(d.id);
    const mail = lifecycleEmail(d.kind, { now, week: weekOf(kommunOf.get(d.id)), unsubscribeUrl, pro: pro.has(d.id) });
    if (await sendMail(resendKey, d.email, d.kind, mail, unsubscribeUrl)) {
      sent++;
    } else {
      failed.push(d.kind);
      await db.from('lifecycle_email_log').delete().eq('user_id', d.id).eq('kind', key);
    }
    await wait(550);
  }
  const byKind = due.reduce<Record<string, number>>((acc, d) => ({ ...acc, [d.kind]: (acc[d.kind] ?? 0) + 1 }), {});
  return { sent, proWelcomed, due: byKind, failed: failed.length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  try {
    const url = new URL(req.url);
    const token = url.searchParams.get('optout');
    if (token !== null) {
      const ok = await optOut(token);
      // Mail apps' one-click unsubscribe posts here and only needs the status
      if (req.method === 'POST') return new Response(null, { status: ok ? 200 : 400 });
      // Supabase shows a function's HTML as plain text, so the answer is a page on the site (pages/Avregistrerad)
      return new Response(null, { status: 303, headers: { Location: `${SITE_URL}/avregistrerad${ok ? '' : '?fel=1'}` } });
    }
    if (req.method !== 'POST') return json({ error: 'POST' }, 405);
    const body = await req.clone().json().catch(() => ({}));
    if (body?.preview === true) return await preview(req, Date.now());
    if (body?.monthly && typeof body.monthly === 'object') return await monthly(req, body.monthly, Date.now());
    return json(await run(Date.now()));
  } catch (e) {
    console.error('[lifecycle-emails]', e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
