import { describe, it, expect } from 'vitest';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { countryConclusions, daysCovered, kommunConclusions } from './reportedConclusions';
import type { KommunMonthRow, MonthInfo } from './reportedCrimeSummary';

const total = (g: Record<string, number>) => Object.values(g).reduce((a, b) => a + b, 0);
const row = (kommun: string, categories: Record<string, number>, previous = 0): KommunMonthRow => ({
  kommun, reports: total(categories), previous, last_year: 0, categories, previous_categories: {}, last_year_categories: {},
});

/** Every municipality at the same rate per inhabitant, times `times` for the everyday crimes */
const usual = (kommun: string, times = 1, extra: Record<string, number> = {}) => {
  const p = KOMMUN_POPULATION[kommun];
  return row(kommun, {
    Stöld: Math.round(p * 0.003 * times),
    Våld: Math.round(p * 0.001 * times),
    'Hot och ofredande': Math.round(p * 0.0007 * times),
    Inbrott: Math.round(p * 0.0006 * times),
    Skadegörelse: Math.round(p * 0.0008 * times),
    Bedrägeri: Math.round(p * 0.002),
    Narkotika: Math.round(p * 0.0004),
    Övrigt: Math.round(p * 0.003),
    ...extra,
  });
};
const sweden = (...own: KommunMonthRow[]) => [
  ...Object.keys(KOMMUN_POPULATION).filter((k) => !own.some((r) => r.kommun === k)).map((k) => usual(k)),
  ...own,
];
const november: MonthInfo = { month: '2026-11-01', days: 30, first_day: '2026-11-01', last_day: '2026-11-30' };
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

describe('Slutsatser for a municipality', () => {
  it('calls a place with half the everyday crimes one of the calmer places to live', () => {
    const c = kommunConclusions(sweden(usual('Lomma', 0.5)), 'Lomma', '2026-11', november, null)!;
    expect(c.verdict).toMatchObject({ tone: 'good', title: 'Lugnare än de flesta kommuner' });
    expect(c.verdict!.text).toMatch(/Lomma en av de lugnare platserna att bo på i Sverige/);
    expect(c.verdict!.text).toContain('Färre än i 100 % av Sveriges kommuner.');
    expect(c.facts.map((f) => f.label)).toEqual(['Per dag', 'Våld och hot', 'Inbrott', 'Vanligast']);
    expect(c.facts[2]).toEqual({ label: 'Inbrott', value: '7', note: 'i november' });
    // Too few burglaries to call it fewer
    expect(c.points.some((p) => /Inbrott: 7 under månaden, ungefär lika många som i riket per invånare/.test(p))).toBe(true);
    // Not few, and not busy: no caveat about either
    expect(c.caveats.some((t) => /få anmälningar|pendlare/.test(t))).toBe(false);
  });

  it('still calls it calm when one crime stands out, and says that Polisen finds that one itself', () => {
    const c = kommunConclusions(sweden(usual('Lomma', 0.5, { Narkotika: 60 })), 'Lomma', '2026-11', november, null)!;
    expect(c.verdict!.tone).toBe('good');
    expect(c.verdict!.text).toContain('Även om narkotikabrott sticker ut är det i stort en lugn plats att bo på.');
    const standout = c.points.find((p) => p.startsWith('Det som sticker ut mest'));
    expect(standout).toMatch(/narkotikabrott: .* gånger riket per invånare\. Det upptäcks oftast när Polisen själv letar/);
  });

  it('says plainly when a place has more crime, and that it gathers in some areas', () => {
    const c = kommunConclusions(sweden(usual('Stockholm', 1.6)), 'Stockholm', '2026-11', november, null)!;
    expect(c.verdict).toMatchObject({ tone: 'bad', title: 'Mer brott än de flesta kommuner' });
    expect(c.verdict!.text).toMatch(/Brotten brukar samlas i vissa områden, så det kan vara lugnt där du bor/);
    expect(c.caveats.some((t) => /pendlare/.test(t))).toBe(true);
  });

  it('calls a place like the rest of Sweden average', () => {
    const c = kommunConclusions(sweden(), 'Nacka', '2026-11', november, null)!;
    expect(c.verdict).toMatchObject({ tone: 'neutral', title: 'Ungefär som snittet i Sverige' });
    expect(c.verdict!.text).toMatch(/varken lugnare eller oroligare/);
    expect(c.points.some((p) => p.startsWith('Det som sticker ut mest'))).toBe(false);
  });

  it('does not call a small place busier on a few reports', () => {
    const c = kommunConclusions(sweden(usual('Bjurholm', 1.5)), 'Bjurholm', '2026-11', november, null)!;
    expect(c.verdict).toMatchObject({ tone: 'neutral' });
    expect(c.verdict!.text).toMatch(/^Bjurholm har lite fler anmälda vardagsbrott per invånare.*kan vara slump\.$/);
    expect(c.caveats[0]).toMatch(/få anmälningar/);
  });

  it('says how the month compares with the one before, per day', () => {
    const nacka = { ...usual('Nacka'), previous: 2000 };
    const c = kommunConclusions(sweden(nacka), 'Nacka', '2026-11', november, { kind: 'month', month: '2026-10', dayRatio: 30 / 31 })!;
    expect(plain(c.points.at(-1)!)).toMatch(/^Jämfört med oktober 2026: −\d+ %, räknat per dag\. En tydlig minskning\.$/);
  });

  it('gives nothing for a municipality without numbers', () => {
    expect(kommunConclusions(sweden(), 'Okänd', '2026-11', november, null)).toBeNull();
  });
});

describe('Slutsatser for the whole country', () => {
  it('has no verdict, and points to choosing a municipality', () => {
    const c = countryConclusions(sweden(), '2026-11', november, null);
    expect(c.verdict).toBeNull();
    expect(c.facts.map((f) => f.label)).toEqual(['Per dag', 'Våld och hot', 'Inbrott', 'Vanligast']);
    expect(c.facts[3].value).toBe('Stöld');
    expect(c.points.some((p) => /^Ungefär var \d+:[ae] anmälan gäller våld/.test(p))).toBe(true);
    expect(c.points.at(-1)).toBe('Välj en kommun överst för att se om den är lugnare eller oroligare än snittet.');
  });

  it('counts per day over the days the lists cover', () => {
    expect(daysCovered('2026-11', november)).toBe(30);
    expect(daysCovered('2026-11', { ...november, days: 15, last_day: '2026-11-15' })).toBe(15);
    expect(daysCovered('2026-11', undefined)).toBe(30);
  });
});
