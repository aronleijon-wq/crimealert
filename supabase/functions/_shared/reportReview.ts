// Before a citizen report is shown (submit-community-report): a limit per person, quick checks for
// things that point out a person, and an AI check of the words. Nobody approves reports by hand:
// what passes is shown at once, what does not is turned away with the reason, so the person can
// write it again. When the AI cannot answer, the report is not saved and the person tries again.

/** Reports a person may send per hour; per day is REPORTS_PER_DAY in reportCategories */
export const REPORTS_PER_HOUR = 3;
/** The model that reads each report: the most careful one, as it alone decides what is shown */
export const REVIEW_MODEL = 'claude-opus-5-5';

/** The words for the person when a limit is reached, else null */
export function rateLimitMessage(lastHour: number, lastDay: number, perDay: number): string | null {
  if (lastDay >= perDay) return `Du har skickat ${perDay} rapporter det senaste dygnet. Försök igen senare.`;
  if (lastHour >= REPORTS_PER_HOUR) return `Du har skickat ${REPORTS_PER_HOUR} rapporter den senaste timmen. Försök igen om en stund.`;
  return null;
}

/** What in the text points straight at a person or leads away from the report, found without AI */
export function quickFlags(text: string): string[] {
  const flags: string[] = [];
  if (/\b(19|20)?\d{6}[-+]?\d{4}\b/.test(text)) flags.push('personnummer');
  if (/(\+46|\b0)\s?7\d[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b|\b0\d{1,3}[\s-]\d{5,8}\b/.test(text)) flags.push('telefonnummer');
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(text)) flags.push('e-postadress');
  if (/https?:\/\/|www\./i.test(text)) flags.push('länk');
  return flags;
}

export const REVIEW_SYSTEM = `Du granskar medborgarrapporter i appen CrimeAlert. Ingen människa läser dem efter dig: det du godkänner visas direkt på kartan för alla i närheten. En rapport ska vara något någon själv ser just nu och som grannar har nytta av att veta: brott, brand, olycka, polisinsats, misstänkt beteende, störning, trafik eller liknande.

Godkänn rapporten om den på allvar beskriver en sådan händelse, även om den är kort, saknar text eller har stavfel. Gatunamn, platser, butiker och allmänna beskrivningar som "en man i svart jacka" är tillåtna. En rapport med bara en kategori och en plats är tillåten.

Stoppa rapporten om den:
- namnger eller pekar ut en privatperson: för- eller efternamn, smeknamn, "hos X", "X:s hus", var någon bor, registreringsnummer eller konton i sociala medier
- anklagar en namngiven person eller grupp för brott
- innehåller hot, hat, trakasserier eller kränkningar
- är skämt, trams, ironi, slang om fest eller fylla, reklam, spam eller nonsens
- inte handlar om en händelse som grannar behöver veta om, till exempel en fest, en personlig konflikt, en åsikt eller en hälsning
- har en bild där en person går att känna igen (ansikte i närbild), med nakenhet eller grovt våld, eller en bild som inte visar händelsen (selfie, meme, skärmdump)

Människor långt bort, i en folkmassa eller bakifrån är tillåtna på bilden. Bilar, blåljus, rök och platser är tillåtna.

Exempel som ska stoppas: "Sjukt pregame", "Fest hos Kalle", "Svensson casa", "lol", "Min granne är dum". Exempel som ska godkännas: "Rök från soprum", "Två bilar krockade vid rondellen", "Många polisbilar vid Centrum", "Brand".

Är du osäker på om rapporten är allvarligt menad, stoppa den.

Svara bara med JSON på en rad, utan annan text: {"ok":true} eller {"ok":false,"reason":"<kort förklaring till den som skrev, på svenska, högst 12 ord>"}.`;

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

export type Decision =
  | { status: 'open' }
  | { status: 'rejected'; message: string }
  | { status: 'retry'; message: string };

/**
 * Shown at once, or turned away with what to change. What the quick checks find is turned away
 * without asking the AI; so is what the AI stops. When the AI gave no answer, nothing is saved and
 * the person tries again, so no report is shown unread. An admin's own report is shown at once.
 */
export function decideReport(input: { admin?: boolean; flags: string[]; verdict: Verdict | null }): Decision {
  if (input.admin) return { status: 'open' };
  if (input.flags.length) {
    return { status: 'rejected', message: `Rapporten kan inte visas eftersom den innehåller ${joinSwedish(input.flags)}. Ta bort det och skicka igen.` };
  }
  if (!input.verdict) return { status: 'retry', message: 'Vi kunde inte granska rapporten just nu. Försök igen om en stund.' };
  if (!input.verdict.ok) {
    const why = input.verdict.reason.trim().replace(/\.$/, '');
    return { status: 'rejected', message: `Rapporten kan inte visas${why ? `: ${why}` : ''}. Skriv bara vad som händer, utan namn.` };
  }
  return { status: 'open' };
}

const joinSwedish = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} och ${items[items.length - 1]}`;
