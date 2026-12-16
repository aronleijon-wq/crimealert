// The e-mails a new account gets (lifecycle-emails, run every hour): a welcome straight away, what
// happened in your kommun on day 3, Pro on day 7, and a "this is what you missed" after two quiet
// weeks. Each is sent once (lifecycle_email_log), never two within a day, never to someone who
// said no (email_optouts). Pro members get neither the Pro offer nor the "you missed" nudge. Every e-mail has a link
// that stops them all. Prices, the trial and what Pro gives come from planFacts, so the e-mails
// change with the plans.
import { BLACK_WEEK_TRIAL_DAYS, CYBER_MONDAY_STARTS, INVITE_DAYS, INVITE_MAX_FRIENDS, isBlackWeek, MONTHLY_KR, offerName, PRO_FEATURE_TEXTS, trialDays, YEARLY_KR } from './planFacts.ts';

export { trialDays };
/** 'pro_welcome' goes to everyone who starts Pro, once, whenever their account was made */
export type LifecycleKind = 'welcome' | 'day3' | 'day7' | 'comeback' | 'pro_welcome';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const SITE = 'https://crimealert.se';
// Every link in the e-mails points at crimealert.se, the sending domain (mail filters distrust
// mixed addresses). The site sends these on to the App Store (pages/AppLink).
export const APP_STORE_URL = `${SITE}/app`;
/** Opens the App Store straight on writing a review of the app */
export const APP_REVIEW_URL = `${SITE}/app/betyg`;

export interface Candidate {
  createdAt: number;
  /** The last time the account was used (a session refreshed), or null when unknown */
  lastUsedAt: number | null;
  pro: boolean;
  optedOut: boolean;
  /** What was sent before: the log's kinds ("comeback:3") and when */
  sent: { kind: string; at: number }[];
}

/** Each welcome step's window after the account was made: late ones are skipped, not sent late */
const WINDOWS: Record<'welcome' | 'day3' | 'day7', [number, number]> = {
  welcome: [0, 2 * DAY],
  day3: [3 * DAY, 5 * DAY],
  day7: [7 * DAY, 9 * DAY],
};
/** Quiet this long (and no longer than the end) brings the "you missed" e-mail */
export const COMEBACK_AFTER = 14 * DAY;
const COMEBACK_UNTIL = 21 * DAY;
/** At most one "you missed" in this time */
const COMEBACK_EVERY = 90 * DAY;
/** Never two e-mails closer than this */
const MIN_GAP = 20 * HOUR;

/** The log key for an e-mail: the comeback one by its 90-day period, so it can come again */
export const logKind = (kind: LifecycleKind, now: number) => (kind === 'comeback' ? `comeback:${Math.floor(now / COMEBACK_EVERY)}` : kind);

/** The e-mail an account should get now, if any */
export function dueEmail(c: Candidate, now: number): LifecycleKind | null {
  if (c.optedOut) return null;
  if (c.sent.some((s) => now - s.at < MIN_GAP)) return null;
  const had = (kind: string) => c.sent.some((s) => s.kind === kind);
  const age = now - c.createdAt;
  const inWindow = (k: keyof typeof WINDOWS) => age >= WINDOWS[k][0] && age < WINDOWS[k][1];
  if (inWindow('welcome') && !had('welcome')) return 'welcome';
  if (inWindow('day3') && !had('day3')) return 'day3';
  if (inWindow('day7') && !had('day7') && !c.pro) return 'day7';
  const quiet = now - (c.lastUsedAt ?? c.createdAt);
  const lastComeback = Math.max(0, ...c.sent.filter((s) => s.kind.startsWith('comeback')).map((s) => s.at));
  if (!c.pro && age >= COMEBACK_AFTER && quiet >= COMEBACK_AFTER && quiet < COMEBACK_UNTIL && now - lastComeback >= COMEBACK_EVERY) return 'comeback';
  return null;
}

// ── The link that stops them ──

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function sign(userId: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(`lifecycle-optout:${userId}`))).slice(0, 32);
}

/** "<user id>.<signature>": only the server, with its secret, can make one */
export const optOutToken = async (userId: string, secret: string) => `${userId}.${await sign(userId, secret)}`;

/** The user id in a token, or null when it is not one the server made */
export async function readOptOutToken(token: string | null, secret: string): Promise<string | null> {
  const [userId, sig] = (token ?? '').split('.');
  if (!userId || !sig || !/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const want = await sign(userId, secret);
  if (want.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? userId : null;
}

// ── The e-mails ──

export interface KommunWeekLite {
  kommun: string;
  slug: string;
  thisWeek: number;
  lastWeek: number;
  top: { name: string; count: number } | null;
  /** The last 30 days, shown instead of the week when the week had few events */
  month?: { count: number; top: { name: string; count: number } | null } | null;
  /** The newest whole month of Polisen's list of reported crimes there, against its published events */
  reported?: { month: string; reports: number; published: number } | null;
}

const MONTH_NAMES = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

/** Below this many events a week, a change in per cent says more about chance than about the place */
const MIN_FOR_PERCENT = 10;

/** "+40 % mot veckan innan (25)", or with few events just the two numbers */
function weekChange(thisWeek: number, lastWeek: number): string {
  if (thisWeek === lastWeek) return 'Lika många som veckan innan.';
  if (thisWeek < MIN_FOR_PERCENT || lastWeek < MIN_FOR_PERCENT) return `Veckan innan: ${events(lastWeek)}.`;
  const change = Math.round(((thisWeek - lastWeek) / lastWeek) * 100);
  return `${change > 0 ? '+' : '−'}${Math.abs(change)} % mot veckan innan (${nf(lastWeek)}).`;
}

/** The last whole month's reported crimes (Polisen's list comes a month at a time), against the
 *  events Polisen published the same month: many more, and the way to Pro */
const reportedBlock = (r: NonNullable<KommunWeekLite['reported']>, kommun: string, kind: LifecycleKind, pro = false): Block => ({
  p: `<strong>Polisen publicerar bara en liten del.</strong> I ${MONTH_NAMES[Number(r.month.slice(5, 7)) - 1]} anmäldes <strong>${nf(r.reports)} brott</strong> i ${esc(kommun)}, men Polisen publicerade ${events(r.published)} där samma månad. ${pro
    ? `<a href="${url(`/djupanalys?kommun=${encodeURIComponent(kommun)}`, kind)}" style="color:${RED};font-weight:600">Se alla i Djupanalys</a>, vilka brott det var och var de hände.`
    : `<a href="${url('/prisplan', kind)}" style="color:${RED};font-weight:600">Med Pro ser du alla</a>, vilka brott det var och var de hände.`}`,
});

/** Below this many events in a week, the e-mails show the last 30 days instead */
export const FEW_IN_WEEK = 5;

/** What a welcome e-mail shows of a kommun: the last 7 days, or the last 30 when the week was quiet */
function periodOf(w: KommunWeekLite) {
  const month = w.thisWeek < FEW_IN_WEEK && w.month && w.month.count > w.thisWeek ? w.month : null;
  return month
    ? { count: month.count, top: month.top, label: 'Polisens händelser, senaste 30 dagarna', since: 'senaste månaden', kicker: `Månaden i ${w.kommun}`, change: `Senaste veckan: ${events(w.thisWeek)}.` }
    : { count: w.thisWeek, top: w.top, label: 'Polisens händelser, senaste 7 dagarna', since: 'senaste veckan', kicker: `Veckan i ${w.kommun}`, change: weekChange(w.thisWeek, w.lastWeek) };
}

export interface EmailContext {
  now: number;
  /** The first kommun the account watches, with its last week; null when none is chosen */
  week: KommunWeekLite | null;
  unsubscribeUrl: string;
  /** Pro sees the reported crimes already: then a link to them, not to Pro */
  pro?: boolean;
}

export interface Email {
  subject: string;
  /** The line after the subject in the inbox */
  preheader: string;
  html: string;
  text: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const nf = (n: number) => n.toLocaleString('sv-SE');
const events = (n: number) => `${nf(n)} ${n === 1 ? 'händelse' : 'händelser'}`;
/** A link back to the site, marked so the admin page counts it as e-mail */
const url = (path: string, kind: LifecycleKind | 'monthly') => `${SITE}${path}${path.includes('?') ? '&' : '?'}utm_source=mejl&utm_campaign=${kind}`;

type Block =
  | { p: string }
  | { steps: { title: string; text: string }[] }
  | { checks: string[] }
  | { stat: { value: string; label: string; note?: string } }
  | { rows: { label: string; value: string }[] }
  | { small: string };

interface Content {
  subject: string;
  preheader: string;
  kicker: string;
  title: string;
  blocks: Block[];
  cta: { label: string; href: string };
  after?: Block[];
}

const RED = '#E5302A';
/** The ask for a rating, last in the e-mails to those who have come to know the app */
/** Pro for inviting friends (migration 20261107090000_invites.sql), the way to Pro without paying */
const inviteAsk = (kind: LifecycleKind | 'monthly', lead: string): Block => ({
  p: `<strong>${lead}</strong> För varje vän som skapar ett konto med din länk får du <strong>${INVITE_DAYS} dagar Pro gratis</strong>, upp till ${INVITE_DAYS * INVITE_MAX_FRIENDS} dagar. <a href="${url('/bjud-in', kind)}" style="color:${RED};font-weight:600">Hämta din länk</a>`,
});

/** The same, as a small line at the very end (the week in your kommun) */
const inviteLine = (kind: LifecycleKind | 'monthly'): Block => ({
  small: `Bjud in en vän och få ${INVITE_DAYS} dagar Pro gratis, upp till ${INVITE_DAYS * INVITE_MAX_FRIENDS} dagar. <a href="${url('/bjud-in', kind)}" style="color:${RED};font-weight:600">Hämta din länk</a>`,
});

const reviewAsk = (): Block => ({ small: `Använder du iPhone-appen? Ett betyg i App Store hjälper fler att hitta CrimeAlert. <a href="${APP_REVIEW_URL}" style="color:${RED};font-weight:600">Ge ett betyg ⭐</a>` });
const INK = '#0B0B0C';
const TEXT = '#2B2B30';
const MUTED = '#6B6B73';
const LINE = '#ECECEF';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif";

function blockHtml(b: Block): string {
  if ('p' in b) return `<p style="margin:0 0 16px;font:16px/1.6 ${FONT};color:${TEXT}">${b.p}</p>`;
  if ('small' in b) return `<p style="margin:0 0 12px;font:13px/1.5 ${FONT};color:${MUTED}">${b.small}</p>`;
  if ('stat' in b) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border-collapse:separate;background:${INK};border-radius:14px"><tr><td style="padding:22px 24px">
<div style="font:600 11px/1 ${FONT};letter-spacing:.14em;text-transform:uppercase;color:#FF6B63">${esc(b.stat.label)}</div>
<div style="margin-top:10px;font:800 40px/1 ${FONT};color:#FFFFFF;letter-spacing:-.02em">${esc(b.stat.value)}</div>
${b.stat.note ? `<div style="margin-top:10px;font:14px/1.5 ${FONT};color:#C9C9D1">${b.stat.note}</div>` : ''}
</td></tr></table>`;
  }
  if ('rows' in b) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-collapse:collapse">${b.rows.map((r) => `<tr>
<td style="padding:10px 0;border-bottom:1px solid ${LINE};font:16px/1.4 ${FONT};color:${TEXT}">${esc(r.label)}</td>
<td align="right" style="padding:10px 0;border-bottom:1px solid ${LINE};font:700 16px/1.4 ${FONT};color:${INK}">${esc(r.value)}</td>
</tr>`).join('')}</table>`;
  }
  if ('steps' in b) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px">${b.steps.map((s, i) => `<tr>
<td width="40" valign="top" style="padding:0 0 16px"><div style="width:28px;height:28px;border-radius:14px;background:${RED};color:#fff;font:700 14px/28px ${FONT};text-align:center">${i + 1}</div></td>
<td valign="top" style="padding:2px 0 16px"><div style="font:600 16px/1.4 ${FONT};color:${INK}">${esc(s.title)}</div><div style="margin-top:2px;font:15px/1.5 ${FONT};color:${MUTED}">${s.text}</div></td>
</tr>`).join('')}</table>`;
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px">${b.checks.map((c) => `<tr>
<td width="30" valign="top" style="padding:0 0 10px;font:700 16px/1.5 ${FONT};color:#1FA463">✓</td>
<td valign="top" style="padding:0 0 10px;font:16px/1.5 ${FONT};color:${TEXT}">${esc(c)}</td>
</tr>`).join('')}</table>`;
}

function blockText(b: Block): string {
  // A link keeps its address in the plain text: "Ge ett betyg ⭐ (https://…)"
  const strip = (s: string) => s.replace(/<a href="([^"]+)"[^>]*>(.*?)<\/a>/g, '$2 ($1)').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ');
  if ('p' in b) return strip(b.p);
  if ('small' in b) return strip(b.small);
  if ('stat' in b) return `${b.stat.label}: ${b.stat.value}${b.stat.note ? `\n${strip(b.stat.note)}` : ''}`;
  if ('rows' in b) return b.rows.map((r) => `${r.label}: ${r.value}`).join('\n');
  if ('steps' in b) return b.steps.map((s, i) => `${i + 1}. ${s.title}: ${strip(s.text)}`).join('\n');
  return b.checks.map((c) => `✓ ${c}`).join('\n');
}

function layout(c: Content, unsubscribeUrl: string): Pick<Email, 'html' | 'text'> {
  const html = `<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.subject)}</title></head>
<body style="margin:0;padding:0;background:#F4F4F6">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(c.preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F4F6"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:${INK};border-radius:18px 18px 0 0;padding:22px 28px">
<a href="${SITE}" style="text-decoration:none"><img src="${SITE}/logo-mark.png" width="30" height="30" alt="" style="vertical-align:middle;border-radius:7px;border:0">
<span style="vertical-align:middle;margin-left:10px;font:800 16px/1 ${FONT};letter-spacing:.06em;color:#FFFFFF">CRIME<span style="color:${RED}">ALERT</span></span></a>
</td></tr>
<tr><td style="background:#FFFFFF;padding:34px 28px 30px;border-radius:0 0 18px 18px">
<div style="font:700 12px/1 ${FONT};letter-spacing:.14em;text-transform:uppercase;color:${RED}">${esc(c.kicker)}</div>
<h1 style="margin:10px 0 18px;font:800 27px/1.2 ${FONT};letter-spacing:-.01em;color:${INK}">${esc(c.title)}</h1>
${c.blocks.map(blockHtml).join('\n')}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td style="border-radius:999px;background:${RED}">
<a href="${esc(c.cta.href)}" style="display:inline-block;padding:15px 30px;font:700 16px/1 ${FONT};color:#FFFFFF;text-decoration:none;border-radius:999px">${esc(c.cta.label)} &rarr;</a>
</td></tr></table>
${(c.after ?? []).map(blockHtml).join('\n')}
<p style="margin:22px 0 0;padding-top:18px;border-top:1px solid ${LINE};font:15px/1.5 ${FONT};color:${TEXT}">Hälsningar,<br>CrimeAlert</p>
</td></tr>
<tr><td style="padding:20px 28px 0;text-align:center;font:12px/1.6 ${FONT};color:${MUTED}">
Du får det här mejlet för att du har ett konto på <a href="${SITE}" style="color:${MUTED}">crimealert.se</a>.<br>
<a href="${esc(unsubscribeUrl)}" style="color:${MUTED};text-decoration:underline">Avregistrera dig</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
  const text = [
    c.title,
    '',
    ...c.blocks.map(blockText).flatMap((t) => [t, '']),
    `${c.cta.label}: ${c.cta.href}`,
    '',
    ...(c.after ?? []).map(blockText).flatMap((t) => [t, '']),
    'Hälsningar,',
    'CrimeAlert',
    '',
    '—',
    `Du får det här mejlet för att du har ett konto på crimealert.se. Avregistrera dig: ${unsubscribeUrl}`,
  ].join('\n');
  return { html, text };
}

/** Pro in the day 7 e-mail: what the plans say Pro gives, the seven that matter most */
const EMAIL_PRO_FEATURES = (['live', 'push', 'reported', 'kommuner', 'description', 'analysis', 'ask'] as const)
  .map((key) => PRO_FEATURE_TEXTS.find((f) => f.key === key))
  .filter((f): f is (typeof PRO_FEATURE_TEXTS)[number] => !!f)
  .map((f) => f.text.replace(/ \(.*\)$/, ''));

/** Everything Pro gives, as the plans say it, for the welcome to Pro ("(1 fråga per dag utan Pro)" left out) */
export const PRO_WELCOME_FEATURES = PRO_FEATURE_TEXTS.map((f) => f.text.replace(/ \(.*\)$/, ''));

function content(kind: LifecycleKind, ctx: EmailContext): Content {
  if (kind === 'pro_welcome') {
    return {
      subject: 'Välkommen till CrimeAlert Pro',
      preheader: 'Det här har du tillgång till nu.',
      kicker: 'CrimeAlert Pro',
      title: 'Välkommen till Pro!',
      blocks: [
        { p: 'Tack för att du valde Pro. Det här har du tillgång till nu:' },
        { checks: PRO_WELCOME_FEATURES },
        { p: 'Tips: slå på notiser för dina kommuner, så får du veta direkt när något händer.' },
      ],
      cta: { label: 'Öppna CrimeAlert', href: url('/karta', kind) },
      after: [{ small: 'Du hanterar ditt abonnemang under Profil i appen eller på crimealert.se.' }, reviewAsk()],
    };
  }
  const w = ctx.week;
  if (kind === 'welcome') {
    // The offer while it lasts (Black Week, Cyber Monday), after it Pro for inviting friends
    const extra: Block = isBlackWeek(ctx.now)
      ? { p: `<strong>${esc(offerName(ctx.now))}:</strong> ${ctx.now >= CYBER_MONDAY_STARTS ? 'bara idag, till midnatt,' : 'bara till och med 30 november'} får du <strong>${BLACK_WEEK_TRIAL_DAYS} dagar Pro gratis</strong>. <a href="${url('/prisplan', kind)}" style="color:${RED};font-weight:600">Prova Pro gratis</a>` }
      : { p: `<strong>Bjud in dina vänner:</strong> för varje vän som skapar ett konto med din länk får du <strong>${INVITE_DAYS} dagar Pro gratis</strong>, för upp till ${INVITE_MAX_FRIENDS} vänner. <a href="${url('/bjud-in', kind)}" style="color:${RED};font-weight:600">Hämta din länk</a>` };
    return {
      subject: 'Välkommen till CrimeAlert',
      preheader: 'Tre saker som gör CrimeAlert till ditt eget, på två minuter.',
      kicker: 'Välkommen',
      title: 'Kul att du är här!',
      blocks: [
        { p: 'CrimeAlert samlar Polisens händelser, olyckor och räddningsinsatser i hela Sverige på en karta, och placerar dem där de hände. Så här får du ut mest av det:' },
        { steps: [
          { title: 'Välj din kommun', text: 'Då ser du direkt vad som händer där du bor, och kan få en sammanfattning varje vecka.' },
          { title: 'Slå på notiser', text: 'Få veta när något händer nära dig, med en kort beskrivning direkt på låsskärmen.' },
          { title: 'Hämta appen', text: `Allt finns också i <a href="${APP_STORE_URL}" style="color:${RED};font-weight:600">CrimeAlert för iPhone</a>, med widgets på hemskärmen.` },
        ] },
        extra,
      ],
      cta: { label: 'Välj din kommun', href: url('/alerts', kind) },
      after: [{ small: 'Har du frågor eller idéer? Svara på det här mejlet eller skriv till kontakt@crimealert.se. Vi läser allt.' }],
    };
  }
  if (kind === 'day3') {
    if (w) {
      const p = periodOf(w);
      const note = [
        p.change,
        p.top ? `Vanligast: <strong style="color:#FFFFFF">${esc(p.top.name)}</strong> (${nf(p.top.count)}).` : '',
      ].filter(Boolean).join(' ');
      return {
        subject: p.count ? `${events(p.count)} i ${w.kommun} ${p.since}` : `Lugn vecka i ${w.kommun}`,
        preheader: `Så ser det ut där du bor, enligt Polisens händelser.`,
        kicker: p.kicker,
        title: p.count ? `Det här har hänt i ${w.kommun}` : `En lugn vecka i ${w.kommun}`,
        blocks: [
          { stat: { label: p.label, value: events(p.count), note: note || undefined } },
          ...(w.reported?.reports ? [reportedBlock(w.reported, w.kommun, kind, ctx.pro)] : []),
          { p: `På kommunsidan ser du varje händelse på kartan, vad som är vanligast i ${esc(w.kommun)} jämfört med resten av Sverige, och hur det har förändrats.` },
        ],
        cta: { label: `Se allt i ${w.kommun}`, href: url(`/kommun/${w.slug}`, kind) },
        after: [reviewAsk()],
      };
    }
    return {
      subject: 'Vad händer där du bor?',
      preheader: 'Välj din kommun så visar CrimeAlert läget där du bor.',
      kicker: 'Tips',
      title: 'Vad händer där du bor?',
      blocks: [
        { p: 'Du har inte valt någon kommun än. Gör det så får du en egen lägesbild: vad som har hänt den senaste veckan, vad som är vanligast och om det ökar eller minskar.' },
        { checks: ['Veckans händelser i din kommun', 'Jämförelse med resten av Sverige', 'Notiser när något händer nära dig'] },
      ],
      cta: { label: 'Välj din kommun', href: url('/alerts', kind) },
      after: [reviewAsk(), inviteLine(kind)],
    };
  }
  if (kind === 'day7') {
    const days = trialDays(ctx.now);
    // Outside offers Pro has no trial: free Pro comes only from inviting friends
    if (days <= 0) {
      return {
        subject: 'Se allt, direkt när det händer',
        preheader: 'Händelserna direkt, hela beskrivningen och fler frågor till Fråga AI.',
        kicker: 'CrimeAlert Pro',
        title: 'Se allt, direkt när det händer',
        blocks: [
          { p: 'Du har haft CrimeAlert i en vecka. Med Pro får du hela bilden:' },
          { checks: EMAIL_PRO_FEATURES },
          { p: `Pro kostar <strong>${MONTHLY_KR} kr i månaden</strong> eller <strong>${YEARLY_KR} kr om året</strong>. Du avslutar när du vill.` },
        ],
        cta: { label: 'Skaffa Pro', href: url('/prisplan', kind) },
        after: [inviteAsk(kind, 'Vill du ha Pro gratis? Bjud in vänner.')],
      };
    }
    return {
      subject: `Prova Pro gratis i ${days} dagar`,
      preheader: 'Händelserna direkt, hela beskrivningen och fler frågor till Fråga AI.',
      kicker: 'CrimeAlert Pro',
      title: 'Se allt, direkt när det händer',
      blocks: [
        { p: `Du har haft CrimeAlert i en vecka. Med Pro får du hela bilden, och de första ${days} dagarna kostar ingenting:` },
        { checks: EMAIL_PRO_FEATURES },
        { p: `Efter provperioden kostar Pro <strong>${MONTHLY_KR} kr i månaden</strong> eller <strong>${YEARLY_KR} kr om året</strong>. Du avslutar när du vill.` },
      ],
      cta: { label: 'Prova Pro gratis', href: url('/prisplan', kind) },
      after: [inviteAsk(kind, 'Vill du inte betala? Bjud in vänner.'), { small: 'Provperioden gäller om du inte har haft Pro tidigare.' }],
    };
  }
  // comeback
  const p = w ? periodOf(w) : null;
  return w && p && p.count > 0
    ? {
      subject: `${events(p.count)} i ${w.kommun} den ${p.since}`,
      preheader: 'Här är vad som har hänt sedan du var inne senast.',
      kicker: 'Sedan sist',
      title: `Det här har du missat i ${w.kommun}`,
      blocks: [
        { stat: { label: p.label, value: events(p.count), note: p.top ? `Vanligast: <strong style="color:#FFFFFF">${esc(p.top.name)}</strong> (${nf(p.top.count)}).` : undefined } },
        ...(w.reported?.reports ? [reportedBlock(w.reported, w.kommun, kind, ctx.pro)] : []),
        { p: 'Slå på notiser så får du veta direkt när något händer nära dig, utan att behöva leta.' },
      ],
      cta: { label: `Se vad som hänt i ${w.kommun}`, href: url(`/kommun/${w.slug}`, kind) },
      after: [inviteAsk(kind, 'Få Pro gratis.')],
    }
    : {
      subject: 'Det har hänt mycket sedan du var här',
      preheader: 'Polisens händelser i hela Sverige, på kartan, just nu.',
      kicker: 'Sedan sist',
      title: 'Det har hänt mycket sedan du var här',
      blocks: [
        { p: 'Kartan uppdateras hela tiden med Polisens händelser, olyckor och räddningsinsatser i hela Sverige.' },
        { checks: ['Se vad som händer just nu, där det händer', 'Välj din kommun och få en lägesbild', 'Notiser när något händer nära dig'] },
      ],
      cta: { label: 'Öppna kartan', href: url('/karta', kind) },
      after: [inviteAsk(kind, 'Få Pro gratis.')],
    };
}

/** The finished e-mail */
export function lifecycleEmail(kind: LifecycleKind, ctx: EmailContext): Email {
  const c = content(kind, ctx);
  return { subject: c.subject, preheader: c.preheader, ...layout(c, ctx.unsubscribeUrl) };
}

// ── The month's reported crimes (sent from the admin page when a month is uploaded) ──

/** What the monthly e-mail tells: from monthFacts in monthlyCrimes.ts */
export interface MonthlyFacts {
  month: string;
  kommun: string | null;
  reports: number;
  published: number;
  top: { category: string; reports: number }[];
  change: number | null;
  previous: string;
  perTenK: number | null;
  riketPerTenK: number | null;
  rank: number | null;
  ranked: number;
}

export interface MonthlyContext {
  now: number;
  facts: MonthlyFacts;
  /** Pro sees every number; without Pro the total, the published events and the commonest crime */
  pro: boolean;
  unsubscribeUrl: string;
}

const nameOf = (month: string) => MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const decimal = (n: number) => n.toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** "narkotikabrott", "stöld" */
const crimeWord = (category: string) => ({ Vapen: 'vapenbrott', Narkotika: 'narkotikabrott' } as Record<string, string>)[category] ?? category.toLowerCase();

/** What Pro shows of the reported crimes, for the e-mail without Pro */
const MONTHLY_PRO_CHECKS = (place: string) => [
  `Hur många brott av varje slag som anmäldes i ${place}`,
  'Hur din kommun står sig mot andra kommuner, per invånare',
  'Områdena med flest anmälningar',
  'Hur det förändras månad för månad',
];

/** The month's reported crimes in the kommun the account watches, or in Sweden when it watches none */
export function monthlyEmail(ctx: MonthlyContext): Email {
  const f = ctx.facts;
  const kind = 'monthly' as const;
  const name = nameOf(f.month);
  const place = f.kommun ?? 'Sverige';
  const published = `${nf(f.published)} ${f.published === 1 ? 'händelse' : 'händelser'}`;
  const commonest = f.top[0];
  const days = trialDays(ctx.now);

  const note = [
    `Polisen berättade om <strong style="color:#FFFFFF">${published}</strong> ${f.kommun ? `i ${esc(f.kommun)}` : 'i hela landet'} samma månad.`,
    commonest ? `Vanligast bland de anmälda brotten: <strong style="color:#FFFFFF">${esc(crimeWord(commonest.category))}</strong>.` : '',
  ].filter(Boolean).join(' ');
  const stat: Block = { stat: { label: `Anmälda brott i ${name}`, value: nf(f.reports), note } };
  const explain: Block = {
    p: 'Siffran kommer från Polisens lista över alla anmälda brott. De händelser Polisen publicerar på sin webbplats är bara en liten del av dem.',
  };
  const source: Block = { small: 'Anmälda brott är inte alla brott som begås: fler anmälningar kan också betyda att fler anmäler. Förlustanmälningar och liknande räknas inte.' };
  const subject = `${nf(f.reports)} anmälda brott i ${place} i ${name}`;
  const base = { subject, kicker: `${capital(name)} i ${place}`, title: `Så många brott anmäldes i ${place} i ${name}` };

  let c: Content;
  if (ctx.pro) {
    const facts = [
      f.change !== null ? `${f.change > 0 ? '+' : f.change < 0 ? '−' : '±'}${Math.abs(f.change)} % mot ${nameOf(f.previous)}, räknat per dag.` : '',
      f.perTenK !== null && f.riketPerTenK !== null && f.kommun ? `${decimal(f.perTenK)} anmälningar per 10 000 invånare, mot ${decimal(f.riketPerTenK)} i riket.` : '',
      f.rank !== null ? `Plats ${f.rank} av ${f.ranked} kommuner per invånare, där 1 har flest.` : '',
    ].filter(Boolean).join(' ');
    c = {
      ...base,
      preheader: f.top.length ? `Vanligast var ${crimeWord(f.top[0].category)}. Hela månaden finns i Djupanalys.` : 'Hela månaden finns i Djupanalys.',
      blocks: [
        stat,
        ...(f.top.length ? [{ p: '<strong>Vanligast</strong>' } as Block, { rows: f.top.map((t) => ({ label: t.category, value: nf(t.reports) })) } as Block] : []),
        ...(facts ? [{ p: facts } as Block] : []),
        { p: `I Djupanalys ser du alla typer av brott, områdena, trenderna och hur ${esc(place)} står sig mot andra kommuner.` },
      ],
      cta: { label: 'Se allt i Djupanalys', href: url(f.kommun ? `/djupanalys?kommun=${encodeURIComponent(f.kommun)}` : '/djupanalys', kind) },
      after: [source],
    };
  } else if (f.kommun) {
    c = {
      ...base,
      preheader: 'Polisens publicerade händelser visar bara en liten del. Här är resten.',
      blocks: [
        stat,
        explain,
        { p: `<strong>Med Pro ser du allt om brotten i ${esc(f.kommun)}:</strong>` },
        { checks: MONTHLY_PRO_CHECKS(f.kommun) },
        { p: days > 0
          ? `Prova Pro gratis i ${days} dagar. Sedan kostar det <strong>${MONTHLY_KR} kr i månaden</strong> eller <strong>${YEARLY_KR} kr om året</strong>.`
          : `Pro kostar <strong>${MONTHLY_KR} kr i månaden</strong> eller <strong>${YEARLY_KR} kr om året</strong>. Du avslutar när du vill.` },
      ],
      cta: { label: days > 0 ? 'Prova Pro gratis' : 'Skaffa Pro', href: url('/prisplan', kind) },
      after: [inviteAsk(kind, 'Vill du ha Pro gratis? Bjud in vänner.'), source],
    };
  } else {
    c = {
      ...base,
      preheader: 'Välj din kommun, så får du nästa månad siffrorna där du bor.',
      blocks: [
        stat,
        explain,
        { p: 'Välj din kommun, så får du nästa månad siffrorna där du bor. Med Pro ser du dessutom vilka brott som är vanligast där, och hur din kommun står sig mot andra.' },
      ],
      cta: { label: 'Välj din kommun', href: url('/alerts', kind) },
      after: [inviteLine(kind), source],
    };
  }
  return { subject: c.subject, preheader: c.preheader, ...layout(c, ctx.unsubscribeUrl) };
}
