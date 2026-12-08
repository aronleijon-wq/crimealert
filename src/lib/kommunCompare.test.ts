import { describe, expect, it } from 'vitest';
import { compareKommun, standOut } from './kommunCompare';

// Four kommuner of 10 000, 20 000, 30 000 and 40 000 people; A and B in the same län
const population = { Lund: 10_000, Malmö: 20_000, Eslöv: 30_000, Kiruna: 40_000 };
const stats = [
  { kommun: 'Lund', category: 'Narkotika', reports: 40 },
  { kommun: 'Lund', category: 'Stöld', reports: 10 },
  { kommun: 'Malmö', category: 'Narkotika', reports: 20 },
  { kommun: 'Malmö', category: 'Stöld', reports: 40 },
  { kommun: 'Eslöv', category: 'Stöld', reports: 30 },
  { kommun: 'Kiruna', category: 'Stöld', reports: 40 },
  { kommun: null, category: 'Stöld', reports: 500 },
];

describe('kommunCompare', () => {
  it('compares a kommun with similar ones, its län and the country per 10 000 people', () => {
    const c = compareKommun(stats, 'Lund', ['Narkotika', 'Stöld'], population)!;
    expect(c.lan).toBe('Skåne län');
    expect(c.similar).toEqual(['Malmö', 'Eslöv', 'Kiruna']);
    // Lund 50 per 10 000; the country 180 crimes on 100 000 people = 18; unknown kommun left out
    expect(c.total).toMatchObject({ reports: 50, here: 50, riket: 18, index: 2.8 });
    expect(c.groups[0]).toMatchObject({ category: 'Narkotika', here: 40, riket: 6, index: 6.7 });
    // Län without Lund: Malmö and Eslöv, 20 narkotika on 50 000
    expect(c.groups[0].lan).toBe(4);
    expect([c.rank, c.ranked]).toEqual([1, 4]);
    expect(standOut(c).above.map((g) => g.category)).toEqual(['Narkotika']);
  });

  it('gives nothing for a kommun without people or crimes', () => {
    expect(compareKommun(stats, 'Okänd', [], population)).toBeNull();
    expect(compareKommun([], 'Lund', [], population)).toBeNull();
  });
});
