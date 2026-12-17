import { describe, expect, it } from 'vitest';
import { divContent, eventDetailText, htmlToText } from '../../supabase/functions/_shared/policeDetail';

const page = (body: string, lead = '') => `<html><body><main><h1>17 december 05.20, Rån väpnat, Tyresö</h1>
${lead}<div class="text-body editorial-html">${body}</div><div class="related">Läs mer</div></main></body></html>`;

describe('the full text of an event on polisen.se', () => {
  it('reads an updated event to its end, past the boxes inside it', () => {
    const html = page(
      '<p>En man och en kvinna har tillfogats allvarliga skador.</p><p>De är båda förda i ambulans till sjukhus.</p>'
      + '<div class="update"><h2>Uppdatering klockan 10:00</h2><p>Läget med de båda målsägarna är stabilt.</p></div>'
      + '<p>Brottsplatsundersökning pågår fortsatt.</p>',
    );
    const text = eventDetailText(html)!;
    expect(text).toContain('De är båda förda i ambulans till sjukhus.');
    expect(text).toContain('Uppdatering klockan 10:00\nLäget med de båda målsägarna är stabilt.');
    expect(text.endsWith('Brottsplatsundersökning pågår fortsatt.')).toBe(true);
    expect(text).not.toContain('Läs mer');
  });

  it('finds the box whatever order its classes are in, and keeps the lead first', () => {
    const html = `<p class="preamble">En man har rånats i Fornudden.</p><div class="editorial-html text-body"><p>Polisen söker vittnen.</p></div>`;
    expect(eventDetailText(html)).toBe('En man har rånats i Fornudden.\n\nPolisen söker vittnen.');
  });

  it('does not repeat a lead the box already starts with', () => {
    const html = page('<p>En man har rånats i Fornudden. Polisen söker vittnen.</p>', '<p class="preamble">En man har rånats i Fornudden.</p>');
    expect(eventDetailText(html)).toBe('En man har rånats i Fornudden. Polisen söker vittnen.');
  });

  it('turns entities and line breaks into plain text', () => {
    expect(htmlToText('<p>Brand i r&auml;dhus&nbsp;p&aring; &#214;sterg&#x00e5;tan<br>Ingen skadad</p>')).toBe('Brand i rädhus på Östergåtan\nIngen skadad');
  });

  it('gives nothing for a page without the text', () => {
    expect(eventDetailText('<html><body><p>Sidan finns inte</p></body></html>')).toBeNull();
    expect(divContent('<div class="a"><div class="b">x</div></div>', ['b'])).toBe('x');
  });
});
