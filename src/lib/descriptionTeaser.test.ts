import { describe, expect, it } from 'vitest';
import { readHiddenTopics, teaserLine } from './descriptionTeaser';

describe('the line about the rest of the text', () => {
  it('tells what the rest says, in plain Swedish', () => {
    expect(teaserLine(['om någon har gripits'])).toBe('Hela texten berättar om någon har gripits.');
    expect(teaserLine(['om någon har gripits', 'hur det gick för de inblandade', 'vad polisen hittade']))
      .toBe('Hela texten berättar om någon har gripits, hur det gick för de inblandade och vad polisen hittade.');
    expect(teaserLine(undefined)).toBeNull();
    expect(teaserLine([])).toBeNull();
  });

  it('takes only a few short strings from the server', () => {
    expect(readHiddenTopics(['a', 2, '', 'b', 'c', 'd'])).toEqual(['a', 'b', 'c']);
    expect(readHiddenTopics('a')).toBeUndefined();
    expect(readHiddenTopics([])).toBeUndefined();
  });
});
