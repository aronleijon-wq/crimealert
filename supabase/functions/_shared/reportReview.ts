// Before a citizen report is shown (submit-community-report): a limit per person, new accounts
// waiting for an admin, quick checks for things that point out a person, and a short AI check of
// the words. A report that does not pass is kept as "pending": hidden from everyone but its author
// and admins until an admin approves it in the admin page's queue (PendingReports).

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
 * Shown at once, or waiting for an admin, and why. A new account always waits; so does anything
 * the quick checks or the AI stop. When the AI could not answer, an established account is
 * trusted, as before this check existed.
 */
export function decideStatus(input: { newAccount: boolean; flags: string[]; verdict: Verdict | null }): { status: ReviewStatus; reason: string | null } {
  if (input.flags.length) return { status: 'pending', reason: `Innehåller ${input.flags.join(', ')}` };
  if (input.verdict && !input.verdict.ok) return { status: 'pending', reason: input.verdict.reason || 'Stoppad av AI-granskningen' };
  if (input.newAccount) return { status: 'pending', reason: 'Nytt konto (yngre än ett dygn)' };
  return { status: 'open', reason: null };
}
