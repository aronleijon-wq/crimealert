// Before a citizen report is shown (submit-community-report): a limit per person, quick checks for
// things that point out a person, and a short AI check of the words. Every report is kept as
// "pending": hidden from everyone but its author and admins until an admin approves it in the
// admin page's queue (PendingReports). The owner gets a mail for each (pendingAlert).

/** Reports a person may send per hour; per day is REPORTS_PER_DAY in reportCategories */
export const REPORTS_PER_HOUR = 3;
/** Accounts younger than this always wait for an admin */
export const NEW_ACCOUNT_MS = 24 * 60 * 60 * 1000;
/** The model that reads each report: the quick, cheap one */
export const REVIEW_MODEL = 'claude-haiku-5-5';

export type ReviewStatus = 'open' | 'pending';

/** The words for the person when a limit is reached, else null */
export function rateLimitMessage(lastHour: number, lastDay: number, perDay: number): string | null {
  if (lastDay >= perDay) return `Du har skickat ${perDay} rapporter det senaste dygnet. Försök igen senare.`;
  if (lastHour >= REPORTS_PER_HOUR) return `Du har skickat ${REPORTS_PER_HOUR} rapporter den senaste timmen. Försök igen om en stund.`;
  return null;
}

export const isNewAccount = (createdAt: string | null | undefined, now: number) =>
  !createdAt || !Number.isFinite(Date.parse(createdAt)) || now - Date.parse(createdAt) < NEW_ACCOUNT_MS;

/** What in the text points straight at a person or leads away from the report, found without AI */
export function quickFlags(text: string): string[] {
  const flags: string[] = [];
  if (/\b(19|20)?\d{6}[-+]?\d{4}\b/.test(text)) flags.push('personnummer');
  if (/(\+46|\b0)\s?7\d[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b|\b0\d{1,3}[\s-]\d{5,8}\b/.test(text)) flags.push('telefonnummer');
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(text)) flags.push('e-postadress');
  if (/https?:\/\/|www\./i.test(text)) flags.push('länk');
  return flags;
}

export const REVIEW_SYSTEM = `Du granskar medborgarrapporter i appen CrimeAlert innan de visas för alla. En rapport är det någon själv ser just nu: brott, brand, olycka, polisinsats, misstänkt beteende, störning, trafik eller liknande.

Godkänn rapporten om den beskriver något som händer, även om den är kort, saknar text eller har stavfel. Gatunamn, platser, butiker och allmänna beskrivningar som "en man i svart jacka" är tillåtna.

Stoppa rapporten om den:
- namnger eller pekar ut en privatperson (för- eller efternamn, smeknamn, var någon bor, registreringsnummer, sociala medier)
- anklagar en namngiven person eller grupp för brott
- innehåller hot, hat, trakasserier eller kränkningar
- är skämt, trams, reklam, spam eller nonsens
- inte handlar om en händelse, till exempel en personlig konflikt eller en åsikt

Svara bara med JSON på en rad, utan annan text: {"ok":true} eller {"ok":false,"reason":"<kort förklaring på svenska, högst 12 ord>"}.`;

/** The report as the reviewer reads it */
export const reviewInput = (r: { category: string; title: string; description: string; area: string | null }) =>
  `Kategori: ${r.category}\nRubrik: ${r.title}\nPlats: ${r.area ?? '-'}\nText: ${r.description || '-'}`;

export interface Verdict {
  ok: boolean;
  reason: string;
}

/** The reviewer's answer, or null when it is not the JSON asked for */
export function parseVerdict(text: string): Verdict | null {
  const json = text.match(/\{[^{}]*\}/)?.[0];
  if (!json) return null;
  try {
    const v = JSON.parse(json) as { ok?: unknown; reason?: unknown };
    if (typeof v.ok !== 'boolean') return null;
    return { ok: v.ok, reason: typeof v.reason === 'string' ? v.reason.slice(0, 200) : '' };
  } catch {
    return null;
  }
}

/**
 * Every report waits for an admin before it is shown, so jokes and pranks never reach the map.
 * The reason tells the admin what to look at: what the quick checks or the AI stopped, a new
 * account, or that the AI let it through (or could not answer). An admin's own report is shown
 * at once.
 */
export function decideStatus(input: { admin?: boolean; newAccount: boolean; flags: string[]; verdict: Verdict | null }): { status: ReviewStatus; reason: string | null } {
  if (input.admin) return { status: 'open', reason: null };
  if (input.flags.length) return { status: 'pending', reason: `Innehåller ${input.flags.join(', ')}` };
  if (input.verdict && !input.verdict.ok) return { status: 'pending', reason: input.verdict.reason || 'Stoppad av AI-granskningen' };
  if (input.newAccount) return { status: 'pending', reason: 'Nytt konto (yngre än ett dygn)' };
  return { status: 'pending', reason: input.verdict ? 'AI-granskningen godkände den' : 'AI-granskningen svarade inte' };
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The mail to the owner when a report waits: what it says and where to approve it */
export function pendingAlert(report: { category: string; title: string; description: string; area: string | null; hasImage: boolean }, reason: string, adminUrl: string) {
  const rows: [string, string][] = [
    ['Rubrik', report.title],
    ['Kategori', report.category],
    ['Plats', report.area ?? '-'],
    ['Text', report.description || '-'],
    ['Bild', report.hasImage ? 'Ja' : 'Nej'],
    ['Varför den väntar', reason],
  ];
  const subject = `Rapport att granska: ${report.title}`.slice(0, 120);
  const text = `${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nGodkänn eller ta bort den här: ${adminUrl}`;
  const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.5;color:#111">
<p style="margin:0 0 12px">En ny rapport väntar på granskning. Den syns inte förrän du godkänner den.</p>
<table style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666;vertical-align:top">${escapeHtml(k)}</td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`).join('')}</table>
<p style="margin:16px 0 0"><a href="${escapeHtml(adminUrl)}" style="color:#c8102e;font-weight:600">Granska på adminsidan</a></p>
</div>`;
  return { subject, text, html };
}
