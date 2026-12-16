// What a visitor without Pro reads of Polisen's description: the start, stopped like a
// cliffhanger right before what happened ("…har kört över en…"), then a line on what the rest
// tells and "Läs mer med Pro". Cut on the server (police-events), so the rest never reaches them.
//
// The cut is made after a small word that promises more (en, ett, flera, i, på, mot, över…),
// as late as it can be in the middle part of the text, so the visitor knows what kind of event it
// is but not how it turned out.

/** Texts this short are shown whole: there is nothing to hold back in "Brand i bil." */
export const PREVIEW_MIN_CHARS = 40;
/** The cut falls in this part of the text */
const WINDOW_FROM = 0.35;
const WINDOW_TO = 0.7;
/** Where to look when the middle part has no word to stop after */
const WINDOW_FROM_WIDE = 0.2;
/** And never later than this many characters */
export const PREVIEW_MAX_CHARS = 110;
/** At least this much is left to read after the cut */
const MIN_REST_CHARS = 8;

// Words to stop after, by how much they promise: a number or "en/ett" (what?), a place or a
// direction (where? at whom?), a joint (and then?)
const HOOK_WORDS: Record<string, number> = Object.fromEntries([
  ...['en', 'ett', 'flera', 'två', 'tre', 'fyra', 'några', 'någon', 'något', 'ytterligare', 'den', 'det', 'de'].map((w) => [w, 3]),
  ...['i', 'på', 'mot', 'med', 'över', 'till', 'av', 'vid', 'från', 'efter', 'under', 'in', 'ut', 'ner', 'utanför', 'bakom', 'genom', 'om'].map((w) => [w, 2]),
  ...['att', 'som', 'och', 'men', 'då', 'när', 'där'].map((w) => [w, 1]),
]);

/**
 * Where to stop: after the most promising hook word in the window, the later the better, else at
 * a word near the end of the window. Returns the number of characters shown.
 */
export function cliffhangerCut(full: string): number {
  const to = Math.min(PREVIEW_MAX_CHARS, Math.round(full.length * WINDOW_TO), full.length - MIN_REST_CHARS);
  const words = [...full.matchAll(/\S+/g)].map((m) => ({ word: m[0], end: (m.index ?? 0) + m[0].length }));
  /** The most promising hook word ending between from and to, the later the better */
  const hookIn = (from: number) => {
    let best = -1;
    let bestScore = 0;
    for (const { word, end } of words) {
      if (end > to) break;
      if (end < from) continue;
      // A word with a stop or comma after it ends a thought, so it promises nothing
      const weight = /[.,;:!?)]$/.test(word) ? 0 : HOOK_WORDS[word.toLowerCase()] ?? 0;
      const score = weight ? weight + end / full.length : 0;
      if (score > bestScore) { best = end; bestScore = score; }
    }
    return best;
  };
  const hook = hookIn(Math.round(full.length * WINDOW_FROM));
  if (hook > 0) return hook;
  // None in the middle part: look a little earlier
  const earlier = hookIn(Math.round(full.length * WINDOW_FROM_WIDE));
  if (earlier > 0) return earlier;
  // No hook at all: the last word in the window that doesn't end a sentence, else the last word
  const inWindow = words.filter((w) => w.end <= to);
  const open = inWindow.filter((w) => !/[.!?]$/.test(w.word)).pop();
  if (open && open.end >= full.length * WINDOW_FROM_WIDE) return open.end;
  if (inWindow.length) return inWindow[inWindow.length - 1].end;
  // One very long word: cut inside it
  return Math.max(1, to);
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
 * The start of a description for a visitor without Pro, stopped like a cliffhanger
 * (cliffhangerCut) and ended with "…". truncated says whether there is more to read with Pro;
 * hidden says what that rest is about (hiddenTopics).
 */
export function descriptionPreview(text: string | null | undefined): { text: string; truncated: boolean; hidden: string[] } {
  const full = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!full) return { text: '', truncated: false, hidden: [] };
  if (full.length <= PREVIEW_MIN_CHARS) return { text: full, truncated: false, hidden: [] };
  const cut = cliffhangerCut(full);
  // "…rapporteras.…" reads as a typo: the stop goes, the ellipsis says the text goes on
  const shown = full.slice(0, cut).replace(/[\s,;:.!?–-]+$/, '');
  return { text: `${shown}…`, truncated: true, hidden: hiddenTopics(full.slice(cut)) };
}
