import { describe, expect, it } from 'vitest';
import { descriptionPreview, PREVIEW_MAX_CHARS } from "../../supabase/functions/_shared/descriptionPreview";

describe('descriptionPreview', () => {
  it('shows the first sentence, and says there is more', () => {
    const text = 'Polis larmas till en bostad på Hageby efter larm om bråk. På plats finns två personer. Den ena förs till sjukhus. Utredning pågår.';
    expect(descriptionPreview(text)).toEqual({
      text: 'Polis larmas till en bostad på Hageby efter larm om bråk.',
      truncated: true,
      hidden: ['hur det gick för de inblandade', 'hur polisen arbetar vidare'],
    });
  });

  it('cuts a text of one sentence at a word, so even it has more to read', () => {
    const text = 'En personbil och en lastbil har kolliderat på E4 norr om trafikplats Sörmjöle, och räddningstjänst och ambulans är på väg.';
    const { text: preview, truncated } = descriptionPreview(text);
    expect(truncated).toBe(true);
    expect(preview.endsWith('…')).toBe(true);
    expect(text.startsWith(preview.slice(0, -1))).toBe(true);
    expect(preview.length).toBeLessThan(text.length * 0.5);
    expect(preview).not.toMatch(/[\s,]…$/);
  });

  it('shows a very short text whole, with nothing more to read', () => {
    expect(descriptionPreview('Brand i bil på parkering.')).toEqual({ text: 'Brand i bil på parkering.', truncated: false, hidden: [] });
    expect(descriptionPreview('')).toEqual({ text: '', truncated: false, hidden: [] });
    expect(descriptionPreview(null)).toEqual({ text: '', truncated: false, hidden: [] });
  });

  it('does not end a sentence at an abbreviation', () => {
    const text = 'Kl. 14 larmas polis till centrum där ca. tio personer bråkar utanför en butik. Flera patruller skickas dit och personerna skingras efter en stund. Ingen är skadad enligt uppgift och ingen har gripits.';
    expect(descriptionPreview(text).text).toBe('Kl. 14 larmas polis till centrum där ca. tio personer bråkar utanför en butik.');
  });

  it('never shows more than the limit of a long text', () => {
    const sentence = 'Polisen har under kvällen genomfört en insats i området där flera personer greps. ';
    const { text, truncated } = descriptionPreview(sentence.repeat(12));
    expect(truncated).toBe(true);
    expect(text.length).toBeLessThanOrEqual(PREVIEW_MAX_CHARS + 1);
  });

  it('never shows more than one sentence, and cuts a long first sentence', () => {
    const text = 'Brand i ett radhus på Ekvägen. Räddningstjänsten släcker. En person förs till sjukhus med rökskador. Polisen utreder orsaken.';
    expect(descriptionPreview(text).text).toBe('Brand i ett radhus på Ekvägen.');
    const long = 'Under natten larmades polis och räddningstjänst till ett flerfamiljshus på Storgatan efter att flera boende hade ringt om rök i trapphuset och höga ljud från en lägenhet. Ingen skadades.';
    const { text: preview } = descriptionPreview(long);
    expect(preview.endsWith('…')).toBe(true);
    expect(preview.length).toBeLessThan(long.length * 0.45);
  });

  it('joins lines, so the preview reads as one paragraph', () => {
    expect(descriptionPreview('Brand i lägenhet på andra våningen.\nRäddningstjänsten är på plats.\nIngen skadad enligt uppgift.').text)
      .toBe('Brand i lägenhet på andra våningen.');
  });
});

describe('what the hidden part tells', async () => {
  const { hiddenTopics } = await import('../../supabase/functions/_shared/descriptionPreview');

  it('names what the rest says, most enticing first, at most three', () => {
    const text = 'En man har knivhuggits i centrala Uppsala. Han fördes till sjukhus med livshotande skador. En person har gripits misstänkt för mordförsök. Polisen hittade en kniv på Kungsgatan och söker vittnen.';
    const { text: preview, hidden } = descriptionPreview(text);
    expect(preview).toBe('En man har knivhuggits i centrala Uppsala.');
    expect(hidden).toEqual(['om någon har gripits', 'hur det gick för de inblandade', 'vad polisen vet om den misstänkte']);
  });

  it('only says what the hidden part itself says', () => {
    // "kniv" is in the shown sentence, not in the rest
    expect(hiddenTopics(' Ärendet utreds som misshandel.')).toEqual(['hur polisen arbetar vidare']);
    expect(hiddenTopics(' Polisen fanns på Storgatan i en timme.')).toEqual(['exakt var det hände']);
    expect(hiddenTopics(' Mer information kommer.')).toEqual(['vad som hände sedan']);
    expect(hiddenTopics('')).toEqual([]);
  });

  it('gives nothing for a text shown whole', () => {
    expect(descriptionPreview('Brand i bil på parkering.').hidden).toEqual([]);
  });
});
