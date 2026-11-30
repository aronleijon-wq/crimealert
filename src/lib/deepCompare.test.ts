import { describe, expect, it } from 'vitest';
import { kommunOfArea, kommunRates, peerRates, perCapita, similarKommuner, textFacts } from './deepCompare';

const population = { Nacka: 100_000, Solna: 50_000, Malmö: 350_000 };
const ev = (area: string, category: string | null = 'Inbrott', description = '') => ({ area, category, description });

describe('a kommun against Sverige', () => {
  it('counts per 10 000 inhabitants, against all kommuner together, with its place', () => {
    const events = [
      ...Array.from({ length: 10 }, () => ev('Nacka')),
      ...Array.from({ length: 10 }, () => ev('Solna')),
      ...Array.from({ length: 30 }, () => ev('Malmö')),
      ev('Stockholms län'), // a county is no kommun
      ev('Nacka', 'Rån'),
    ];
    const c = perCapita(events, 'Nacka', 'Inbrott', population)!;
    expect(c.count).toBe(10);
    expect(c.rate).toBeCloseTo(1);
    expect(c.swedenRate).toBeCloseTo(50 / 500_000 * 10_000);
    expect(c.diff).toBeCloseTo(0);
    expect(c.rank).toBe(2); // Solna has 2 per 10 000
    expect(c.ranked).toBe(3);
    expect(perCapita(events, 'Nacka', null, population)!.count).toBe(11);
    expect(perCapita(events, 'Okänd', null, population)).toBeNull();
  });

  it('finds the kommun in however the area is written, and none in a county', () => {
    const of = kommunOfArea();
    expect(of('Nacka')).toBe('Nacka');
    expect(of('Stockholms län')).toBeNull();
    expect(of('')).toBeNull();
  });
});

describe('what the descriptions say', () => {
  it('counts mentions of a weapon, an arrest and someone hurt, here and in Sverige', () => {
    const local = [
      'En man har knivhuggits och förts till sjukhus.',
      'Två personer greps efter rånet. Ingen skadades.',
      'Skott har avlossats mot en port.',
      ...Array.from({ length: 7 }, () => 'Polisen är på plats.'),
    ];
    const facts = textFacts(local, Array.from({ length: 20 }, (_, i) => (i < 2 ? 'En person greps.' : 'Lugnt.')));
    const by = Object.fromEntries(facts.map((f) => [f.key, f]));
    expect(by.weapon.share).toBeCloseTo(0.2);
    expect(by.arrest.share).toBeCloseTo(0.1);
    expect(by.arrest.swedenShare).toBeCloseTo(0.1);
    // "Ingen skadades" is not someone hurt
    expect(by.injury.share).toBeCloseTo(0.1);
    // "vapenlagen" is a weapon; "kniviga" and "skottår" are not
    expect(textFacts([...Array.from({ length: 9 }, () => 'Inget.'), 'Brott mot vapenlagen.'], null)[0].share).toBeCloseTo(0.1);
    expect(textFacts([...Array.from({ length: 9 }, () => 'Inget.'), 'Ett kniviga skottår.'], null)[0].share).toBe(0);
  });

  it('says nothing with fewer than ten descriptions', () => {
    expect(textFacts(['En kniv.'], null)).toEqual([]);
  });
});

describe('against other kommuner', () => {
  const people = { Nacka: 100_000, Solna: 50_000, Malmö: 350_000, Täby: 75_000, Lidingö: 48_000 };
  const events = [
    ...Array.from({ length: 10 }, () => ev('Nacka')),
    ...Array.from({ length: 10 }, () => ev('Solna')),
    ...Array.from({ length: 7 }, () => ev('Malmö')),
  ];

  it('finds kommuner of about the same size', () => {
    expect(similarKommuner('Nacka', 2, people)).toEqual(['Täby', 'Solna']);
    expect(similarKommuner('Okänd', 2, people)).toEqual([]);
  });

  it('lists the kommun with its neighbours, those of its size and those added, most per inhabitant first, each once', () => {
    const rates = kommunRates(events, 'Inbrott', people);
    const peers = peerRates('Nacka', ['Solna', 'Lidingö'], ['Täby', 'Solna'], ['Malmö', 'Okänd'], rates);
    expect(peers.map((p) => [p.name, p.kind])).toEqual([
      ['Solna', 'granne'], ['Nacka', 'vald'], ['Malmö', 'tillagd'], ['Lidingö', 'granne'], ['Täby', 'lika stor'],
    ]);
    expect(peers[0].rate).toBeCloseTo(2);
  });
});

