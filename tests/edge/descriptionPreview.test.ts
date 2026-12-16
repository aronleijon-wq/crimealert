import { describe, expect, it } from 'vitest';
import { descriptionPreview, hiddenTopics, PREVIEW_MAX_CHARS } from "../../supabase/functions/_shared/descriptionPreview";

describe('the free preview, stopped like a cliffhanger', () => {
  it('stops right before what happened', () => {
    expect(descriptionPreview('SOS-alarm meddelar att en bilist har kört över en rondell och ner i ett dike.')).toEqual({
      text: 'SOS-alarm meddelar att en bilist har kört över en…', truncated: true, hidden: ['vad som hände sedan'],
    });
    expect(descriptionPreview('Rån mot butik i centrum. Gärningspersonen hotade personalen med kniv och flydde till fots.').text)
      .toBe('Rån mot butik i centrum. Gärningspersonen hotade personalen med…');
  });

  it('stops after a word that promises more, never after a stop or a comma', () => {
    const { text } = descriptionPreview('En personbil och en lastbil har kolliderat på E4 norr om trafikplats Sörmjöle, och räddningstjänst och ambulans är på väg.');
    expect(text).toBe('En personbil och en lastbil har kolliderat på E4 norr om…');
    expect(text).not.toMatch(/[.,]…$/);
  });

  it('never shows more than the limit of a long text', () => {
    const sentence = 'Polisen har under kvällen genomfört en insats i området där flera personer greps. ';
    const { text, truncated } = descriptionPreview(sentence.repeat(12));
    expect(truncated).toBe(true);
    expect(text.length).toBeLessThanOrEqual(PREVIEW_MAX_CHARS + 1);
  });

  it('leaves something to read, and cuts even a text without small words', () => {
    const { text, truncated } = descriptionPreview('Trafikolycka Storgatan Kungsgatan korsningen personbil lastbil skadade ambulans räddningstjänst');
    expect(truncated).toBe(true);
    expect(text.endsWith('…')).toBe(true);
    expect(text.length).toBeLessThan(80);
  });

  it('shows a very short text whole, with nothing more to read', () => {
    expect(descriptionPreview('Brand i bil på parkering.')).toEqual({ text: 'Brand i bil på parkering.', truncated: false, hidden: [] });
    expect(descriptionPreview('')).toEqual({ text: '', truncated: false, hidden: [] });
    expect(descriptionPreview(null)).toEqual({ text: '', truncated: false, hidden: [] });
  });

  it('joins lines, so the preview reads as one paragraph', () => {
    expect(descriptionPreview('Brand i lägenhet på andra våningen.\nRäddningstjänsten är på plats.\nIngen skadad enligt uppgift.').text)
      .toBe('Brand i lägenhet på andra våningen. Räddningstjänsten är på…');
  });
});

describe('what the hidden part tells', () => {
  it('names what the rest says, most enticing first, at most three', () => {
    const text = 'En man har knivhuggits i centrala Uppsala. Han fördes till sjukhus med livshotande skador. En person har gripits misstänkt för mordförsök. Polisen hittade en kniv på Kungsgatan och söker vittnen.';
    expect(descriptionPreview(text).hidden).toEqual(['om någon har gripits', 'vad polisen vet om den misstänkte', 'vad polisen hittade']);
  });

  it('only says what the hidden part itself says', () => {
    expect(hiddenTopics(' Ärendet utreds som misshandel.')).toEqual(['hur polisen arbetar vidare']);
    expect(hiddenTopics(' Polisen fanns på Storgatan i en timme.')).toEqual(['exakt var det hände']);
    expect(hiddenTopics(' Mer information kommer.')).toEqual(['vad som hände sedan']);
    expect(hiddenTopics('')).toEqual([]);
  });
});

describe('a text with no small word in the middle', () => {
  it('looks a little earlier, and never ends with a stop before the dots', () => {
    const text = '15.38 Sollefteå: Olycka med personbil och två renar på riksväg 90, Junsele. Inga personskador rapporteras. Vägen är avstängd i båda riktningar i väntan på bärgning och viltspårare.';
    const { text: preview } = descriptionPreview(text);
    expect(preview).not.toMatch(/[.!?]…$/);
    expect(preview.endsWith('…')).toBe(true);
    expect(text.startsWith(preview.slice(0, -1))).toBe(true);
  });
});
