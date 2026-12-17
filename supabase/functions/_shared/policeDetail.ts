// The full text of an event on polisen.se (police-events fetches the page; the API only has the
// summary). The text sits in <div class="text-body editorial-html">, and an updated event has
// more blocks inside it ("Uppdatering klockan 10:00"), so the box is read to its own closing tag,
// counting the boxes inside, not to the first </div>. The lead paragraph above it (preamble) is
// kept first when the box doesn't start with it.

const ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  auml: 'ä', ouml: 'ö', aring: 'å', Auml: 'Ä', Ouml: 'Ö', Aring: 'Å', eacute: 'é', Eacute: 'É', uuml: 'ü', Uuml: 'Ü',
  ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
};

/** HTML as plain text: paragraphs and headings on lines of their own */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|li|div)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name] ?? m)
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The inside of the first <div> whose class holds every one of `classes`, to its own </div> */
export function divContent(html: string, classes: string[]): string | null {
  const opening = /<div\b[^>]*\bclass\s*=\s*["']([^"']*)["'][^>]*>/gi;
  for (let m = opening.exec(html); m; m = opening.exec(html)) {
    const own = m[1].split(/\s+/);
    if (!classes.every((c) => own.includes(c))) continue;
    const start = m.index + m[0].length;
    const tags = /<(\/?)div\b[^>]*>/gi;
    tags.lastIndex = start;
    let depth = 1;
    for (let t = tags.exec(html); t; t = tags.exec(html)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) return html.slice(start, t.index);
    }
    return html.slice(start);
  }
  return null;
}

/** The lead paragraph (<p class="preamble">), when the page has one */
function preamble(html: string): string | null {
  const m = html.match(/<(p|div)\b[^>]*\bclass\s*=\s*["'][^"']*\bpreamble\b[^"']*["'][^>]*>([\s\S]*?)<\/\1>/i);
  return m ? htmlToText(m[2]) || null : null;
}

/** An event page's full text, or null when the page has none */
export function eventDetailText(html: string): string | null {
  const body = divContent(html, ['text-body', 'editorial-html']) ?? divContent(html, ['text-body']);
  const text = body === null ? '' : htmlToText(body);
  const lead = preamble(html);
  if (lead && !text.startsWith(lead.slice(0, 40))) return text ? `${lead}\n\n${text}` : lead;
  return text || null;
}
