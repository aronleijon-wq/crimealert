import { describe, it, expect } from 'vitest';
import { biggestGap, compareGroups, findInsights, kommunInsights, kommunProfile, monthlyPoints, seasonProfile, zScore, type MonthPoint } from './reportedInsights';
import { baselineFor, type KommunMonthRow, type MonthInfo } from './reportedCrimeSummary';

const whole = (month: string, days = 30): MonthInfo => ({ month: `${month}-01`, days, first_day: `${month}-01`, last_day: `${month}-${days}` });
const row = (kommun: string, now: Record<string, number>, lastYear: Record<string, number>, previous: Record<string, number> = {}): KommunMonthRow => {
  const sum = (g: Record<string, number>) => Object.values(g).reduce((a, b) => a + b, 0);
  return { kommun, reports: sum(now), previous: sum(previous), last_year: sum(lastYear), categories: now, previous_categories: previous, last_year_categories: lastYear };
};

// Fraud up by a third in the big cities, Lund up 40 % in all, and Åre with a lot of theft
const rows = [
  row('Stockholm', { Stöld: 4000, Bedrägeri: 2600, Våld: 1400, Övrigt: 2000 }, { Stöld: 4000, Bedrägeri: 2000, Våld: 1500, Övrigt: 2000 }),
  row('Göteborg', { Stöld: 2400, Bedrägeri: 1560, Våld: 840, Övrigt: 1200 }, { Stöld: 2400, Bedrägeri: 1200, Våld: 900, Övrigt: 1200 }),
  row('Malmö', { Stöld: 1440, Bedrägeri: 936, Våld: 504, Övrigt: 720 }, { Stöld: 1440, Bedrägeri: 720, Våld: 540, Övrigt: 720 }),
  row('Lund', { Stöld: 560, Bedrägeri: 364, Våld: 196, Övrigt: 280 }, { Stöld: 400, Bedrägeri: 260, Våld: 140, Övrigt: 200 }),
  row('Åre', { Stöld: 250, Övrigt: 50 }, { Stöld: 230, Övrigt: 50 }),
];
/** Numbers are grouped with a no-break space */
const plain = (s: string) => s.replace(/\u00a0/g, ' ');
const months = [whole('2026-11'), whole('2026-10', 31), whole('2025-11')];

describe('Upptäckter in the reported crimes', () => {
  it('tests a difference against chance', () => {
    expect(zScore(120, 100, 1)).toBeCloseTo(20 / Math.sqrt(220), 5);
    expect(zScore(100, 100, 1)).toBe(0);
    // 31 days against 30: the same per day is no change
    expect(Math.abs(zScore(310, 300, 31 / 30))).toBeLessThan(0.01);
  });

  it('compares with the same month a year earlier when it is there, else with the month before, and never a partial month', () => {
    expect(baselineFor('2026-11', months)).toEqual({ kind: 'year', month: '2025-11', dayRatio: 1 });
    expect(baselineFor('2026-11', months.slice(0, 2))).toEqual({ kind: 'month', month: '2026-10', dayRatio: 30 / 31 });
    expect(baselineFor('2026-11', [whole('2026-11'), { ...whole('2026-10'), days: 6 }])).toBeNull();
    expect(baselineFor('2026-11', [{ ...whole('2026-11'), days: 6 }, ...months.slice(1)])).toBeNull();
  });

  it('finds what changed in the whole country and what drove it, with numbers, period, size and confidence', () => {
    const found = findInsights(rows, '2026-11', baselineFor('2026-11', months));
    const riket = found.filter((i) => i.group === 'riket');
    expect(riket.map((i) => i.title)).toEqual([
      'Bedrägeri står för det mesta av ökningen',
      'Fler anmälningar om bedrägeri i hela landet',
    ]);
    expect(plain(riket[1].numbers)).toBe('5 460 i november 2026 mot 4 180 i november 2025.');
    expect(riket[1]).toMatchObject({
      period: 'November 2026 mot november 2025',
      size: '+31 %',
      direction: 'up',
      confidence: 'hög',
    });
    expect(riket[1].explanation).toMatch(/samma månad året innan/);
    expect(riket[0].size).toBe('91 % av ökningen');
    // Theft and violence moved too little to say anything
    expect(found.some((i) => i.id === 'riket-Stöld' || i.id === 'riket-Våld')).toBe(false);
  });

  it('finds municipalities far above the country per inhabitant, the largest difference first, one each', () => {
    const level = findInsights(rows, '2026-11', null).filter((i) => i.group === 'nivå');
    expect(level[0]).toMatchObject({ kommun: 'Åre', category: 'Stöld', title: 'Många anmälningar om stöld i Åre' });
    expect(level[0].size).toMatch(/gånger riket$/);
    expect(new Set(level.map((i) => i.kommun)).size).toBe(level.length);
  });

  it('finds a municipality whose change differs from the country, and not one that follows it', () => {
    const changes = findInsights(rows, '2026-11', baselineFor('2026-11', months)).filter((i) => i.group === 'förändring');
    expect(changes.map((i) => i.kommun)).toEqual(['Lund']);
    expect(changes[0]).toMatchObject({ title: 'Anmälningarna ökade i Lund, mer än i riket', size: '+40 %' });
    expect(plain(changes[0].numbers)).toBe('1 400 i november 2026 mot 1 000 i november 2025. Riket: +7 %.');
    expect(kommunInsights(rows, 'Lund', '2026-11', baselineFor('2026-11', months)).map((i) => i.group)).toContain('förändring');
    expect(kommunInsights(rows, 'Stockholm', '2026-11', baselineFor('2026-11', months)).some((i) => i.group === 'förändring')).toBe(false);
  });

  it('notes that drug and traffic crimes are found when Polisen looks for them', () => {
    const drugs = [row('Malmö', { Narkotika: 900, Övrigt: 100 }, { Narkotika: 500, Övrigt: 100 }), row('Stockholm', { Stöld: 2000 }, { Stöld: 2000 })];
    const found = findInsights(drugs, '2026-11', baselineFor('2026-11', months));
    expect(found.find((i) => i.id === 'riket-Narkotika')?.explanation).toMatch(/Polisen själv letar/);
  });

  it('turns the series into calendar months, marking incomplete months and gaps', () => {
    const series = [
      { month: '2026-08-01', category: 'Stöld', reports: 10 },
      { month: '2026-08-01', category: 'Våld', reports: 5 },
      { month: '2026-10-01', category: 'Stöld', reports: 12 },
    ];
    const list = [{ ...whole('2026-10'), days: 6 }, whole('2026-08')];
    expect(monthlyPoints(series, null, list)).toEqual([
      { month: '2026-08', reports: 15, whole: true, uploaded: true },
      { month: '2026-09', reports: 0, whole: false, uploaded: false },
      { month: '2026-10', reports: 12, whole: false, uploaded: true },
    ]);
    expect(monthlyPoints(series, 'Våld', list).map((p) => p.reports)).toEqual([5, 0, 0]);
    expect(monthlyPoints(series, null, [])).toEqual([]);
  });

  it('shows the pattern over the year only with two whole years', () => {
    const points: MonthPoint[] = [];
    for (const year of [2025, 2026]) {
      for (let m = 1; m <= 12; m++) {
        const month = `${year}-${String(m).padStart(2, '0')}`;
        const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
        points.push({ month, reports: days * (m === 7 ? 150 : m === 2 ? 60 : 100), whole: true, uploaded: true });
      }
    }
    const season = seasonProfile(points);
    expect(season).toMatchObject({ highest: 'juli', lowest: 'februari', years: 2 });
    expect(season!.index[6].value).toBeGreaterThan(1.4);
    expect(seasonProfile(points.slice(1))).toBeNull();
  });

  it('compares a few municipalities group by group and names the largest difference', () => {
    const groups = compareGroups(rows, ['Lund', 'Åre', 'Gotland']);
    expect(groups.map((g) => g.category)).toEqual(['Stöld', 'Bedrägeri', 'Våld', 'Övrigt']);
    expect(groups[0].values.map((v) => v.kommun)).toEqual(['Lund', 'Åre', 'Gotland']);
    expect(groups[0].values[2]).toEqual({ kommun: 'Gotland', reports: 0, perTenK: 0 });
    // Gotland has none, so no group counts
    expect(biggestGap(groups)).toBeNull();
    expect(biggestGap(compareGroups(rows, ['Lund', 'Åre']))).toMatchObject({ category: 'Stöld', high: 'Åre', low: 'Lund' });
  });
});

describe('one kommun against the country', () => {
  const peers = () => ['Lund', 'Gotland'];

  it('finds what is clearly more common, with its place and the peers', () => {
    const p = kommunProfile(rows, 'Åre', peers)!;
    const theft = p.groups.find((g) => g.category === 'Stöld')!;
    expect(theft.standing).toBe('högre');
    expect(theft.rank).toBe(1);
    expect(theft.ranked).toBe(5);
    // Gotland has no row, so only Lund is a peer
    expect(p.peers).toEqual(['Lund']);
    expect(theft.peersPerTenK).toBeCloseTo((560 / 131_590) * 100_000 / 10, 0);
    // No fraud in Åre, but too few expected there to call it clearly less
    expect(p.groups.find((g) => g.category === 'Bedrägeri')!.standing).toBe('som riket');
    expect(p.groups.some((g) => g.category === 'Övrigt')).toBe(false);
    expect(kommunProfile(rows, 'Gotland', peers)).toBeNull();
  });

  it('finds what is clearly less common', () => {
    const big = [
      row('Stockholm', { Stöld: 100, Våld: 2000 }, {}),
      row('Göteborg', { Stöld: 60000, Våld: 1200 }, {}),
    ];
    const p = kommunProfile(big, 'Stockholm', () => [])!;
    expect(p.groups.find((g) => g.category === 'Stöld')!.standing).toBe('lägre');
    expect(p.groups.find((g) => g.category === 'Våld')!.standing).toBe('högre');
    expect(p.all.peersPerTenK).toBeNull();
  });
});
