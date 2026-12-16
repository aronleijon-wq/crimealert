// What a visitor without Pro reads of Polisen's description: about the first sentence, then "Läs
// mer med Pro". Cut on the server (police-events), so the rest of the text never reaches them.
//
// Most of Polisen's texts are one or two sentences (about 170 characters). The first sentence
// says what happened; what the police did, who was hurt or taken, and exactly where come after.
// So a visitor sees the first sentence, or about a third of a text of one sentence.

/** Texts this short are shown whole: there is nothing to hold back in "Brand i bil." */
export const PREVIEW_MIN_CHARS = 60;
/** About this share of the text is shown */
export const PREVIEW_SHARE = 0.35;
/** And never more than about this many characters */
export const PREVIEW_MAX_CHARS = 140;
/** A first sentence this much longer than the share is still shown whole, rather than cut */
const WHOLE_SENTENCE_SLACK = 1.25;

// A sentence ends at . ! or ? followed by space and a capital letter or digit, but not after the
// abbreviations Polisen writes ("Kl. 14", "ca. tio", "t.ex. Hageby")
const SENTENCE_END = /[.!?]\s+(?=[A-ZÅÄÖÉ0-9"'(–-])/gu;
const ABBREVIATIONS = new Set(['kl', 'ca', 'nr', 'st', 'resp', 'jfr', 'bl.a', 't.ex', 'm.fl', 'm.m', 'p.g.a', 's.k', 'o.s.v', 'f.d', 'dvs', 'tel']);

function sentencesOf(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of text.matchAll(SENTENCE_END)) {
    const end = (m.index ?? 0) + 1;
    const word = text.slice(start, end - 1).split(/\s/).pop()?.toLowerCase() ?? '';
    if (m[0][0] === '.' && ABBREVIATIONS.has(word)) continue;
    out.push(text.slice(start, end).trim());
    start = (m.index ?? 0) + m[0].length;
  }
  out.push(text.slice(start).trim());
  return out.filter(Boolean);
}

/** The text cut at a word before `limit` characters, ending with "…" */
function cutAtWord(text: string, limit: number): string {
  const cut = text.slice(0, limit);
  const space = cut.lastIndexOf(' ');
  const atWord = space > limit * 0.5 ? cut.slice(0, space) : cut;
  return `${atWord.replace(/[\s,;:–-]+$/, '')}…`;
}

// What the hidden part of a text is about, in the order that makes most people want to read on.
// Each is found in the words of the hidden part itself, so the line under the preview never
// promises what the text doesn't say. The phrases finish "Hela texten berättar …" in the app.
const HIDDEN_TOPICS: [RegExp, string][] = [
  [/\b(grip|grep|anhåll|anhöll|frihetsberöv|omhänderta)/i, 'om någon har gripits'],
  [/\b(sjukhus|ambulans|skadad|skador|skadade|skadats|avled|avliden|omkom|livshotande|vård)/i, 'hur det gick för de inblandade'],
  [/\b(misstänkt|gärningsm|gärningsperson|signalement|flydde|flytt|sprang|försvann|efterlys)/i, 'vad polisen vet om den misstänkte'],
  [/\b(hittade|hittats|hittades|påträff|beslag|kniv|pistol|skjutvapen|vapen|hylsor|stöldgods)/i, 'vad polisen hittade'],
  [/\b[A-ZÅÄÖ][a-zåäö]+(gatan|vägen|torget|gränd|allén|parken|plan|leden|stråket)\b/, 'exakt var det hände'],
  [/\b(vittne|vittnen|tips|hör av sig)/i, 'om polisen söker vittnen'],
  [/\b(förundersökning|utreder|utreds|utredning|anmälan|tekniker|avspärr|spärrat)/i, 'hur polisen arbetar vidare'],
];
/** At most this many topics in the line */
export const HIDDEN_TOPICS_MAX = 3;

/** What the rest of a text tells, after the preview: a few phrases, most enticing first */
export function hiddenTopics(rest: string): string[] {
  const topics = HIDDEN_TOPICS.filter(([pattern]) => pattern.test(rest)).map(([, phrase]) => phrase);
  return topics.length ? topics.slice(0, HIDDEN_TOPICS_MAX) : rest.trim() ? ['vad som hände sedan'] : [];
}

/**
 * The start of a description for a visitor without Pro: the first sentence when it is about a
 * third of the text (at most PREVIEW_MAX_CHARS), else the text cut at a word with "…". Never more
 * than one sentence. truncated says whether there is more to read with Pro; hidden says what that
 * rest is about (hiddenTopics).
 */
export function descriptionPreview(text: string | null | undefined): { text: string; truncated: boolean; hidden: string[] } {
  const full = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!full) return { text: '', truncated: false, hidden: [] };
  if (full.length <= PREVIEW_MIN_CHARS) return { text: full, truncated: false, hidden: [] };

  const target = Math.min(PREVIEW_MAX_CHARS, Math.max(PREVIEW_MIN_CHARS, Math.round(full.length * PREVIEW_SHARE)));
  const sentences = sentencesOf(full);
  const first = sentences[0] ?? '';
  const preview = sentences.length > 1 && first.length <= Math.min(PREVIEW_MAX_CHARS, target * WHOLE_SENTENCE_SLACK)
    ? first
    : cutAtWord(full, target);
  const shown = preview.endsWith('…') ? preview.slice(0, -1) : preview;
  const truncated = preview.length < full.length;
  return { text: preview, truncated, hidden: truncated ? hiddenTopics(full.slice(shown.length)) : [] };
}
