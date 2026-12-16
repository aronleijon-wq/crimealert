// The line under a cut police description for a visitor without Pro: what the rest of Polisen's
// text tells, from the server (_shared/descriptionPreview.hiddenTopics), so they know what they
// would read with Pro. Built only from what the hidden part says.

/** The topics as the server sent them: a few short strings, nothing else */
export function readHiddenTopics(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const topics = value.filter((t): t is string => typeof t === 'string' && t.length > 0 && t.length <= 60).slice(0, 3);
  return topics.length ? topics : undefined;
}

const joinSwedish = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} och ${items[items.length - 1]}`;

/** "Hela texten berättar om någon har gripits och vad polisen hittade.", or null */
export function teaserLine(topics: string[] | undefined): string | null {
  return topics?.length ? `Hela texten berättar ${joinSwedish(topics)}.` : null;
}
