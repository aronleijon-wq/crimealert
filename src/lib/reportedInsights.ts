// Upptäckter in Djupanalys: what stands out in Polisen's lists of reported crimes, found by
// counting and tested against chance. Nothing here is guessed or written by an AI: every finding
// carries its numbers, the months compared, the size of the difference and how sure it is.
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { monthLabel, shiftMonth } from '@/lib/monthlyReport';
import {
  baseCount, baseGroups, changeOver, daysInMonth, isWholeMonth, monthKey, perTenThousand, SWEDEN_POPULATION,
  type Baseline, type KommunMonthRow, type MonthInfo,
} from './reportedCrimeSummary';

/**
 * How far a is from what it would be if it were in proportion `ratio` to b, in standard
 * deviations. Exact for two Poisson counts: given a + b, a is binomial with p = ratio / (1 + ratio).
 */
export function zScore(a: number, b: number, ratio: number): number {
  const n = a + b;
  if (!n || ratio <= 0) return 0;
  const p = ratio / (1 + ratio);
  return (a - n * p) / Math.sqrt(n * p * (1 - p));
}

/** How far an observed count is above what was expected, in standard deviations */
const zAbove = (observed: number, expected: number) => (expected > 0 ? (observed - expected) / Math.sqrt(expected) : 0);

export type Confidence = 'hög' | 'medel';

export interface Insight {
  id: string;
  group: 'riket' | 'nivå' | 'förändring';
  /** What was found, one short sentence */
  title: string;
  /** The numbers behind it */
  numbers: string;
  /** The months compared */
  period: string;
  /** The size: "+18 %" or "2,4 gånger riket" */
  size: string;
  direction: 'up' | 'down';
  confidence: Confidence;
  /** What it means, and what it does not */
  explanation: string;
  kommun?: string;
  category?: string;
  /** For ordering within its group: the largest difference first, among those that are not chance */
  strength: number;
}

/** The group as it reads in a sentence: "anmälningar om narkotikabrott" */
export const groupWord = (category: string) => ({ Vapen: 'vapenbrott', Narkotika: 'narkotikabrott' } as Record<string, string>)[category] ?? category.toLowerCase();

const nf = new Intl.NumberFormat('sv-SE');
const count = (n: number) => nf.format(Math.round(n));
const signedPercent = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)} %`;
/** "2,4" */
export const formatTimes = (ratio: number) => ratio.toLocaleString('sv-SE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Found mostly when Polisen itself looks for them, so more reports can mean more police work */
const POLICE_FOUND = new Set(['Narkotika', 'Trafikbrott', 'Vapen']);
const policeNote = (category: string) =>
  (POLICE_FOUND.has(category) ? ` ${capital(groupWord(category))} upptäcks oftast när Polisen själv letar, så siffran visar också hur mycket Polisen arbetar där.` : '');
const baseNote = (base: Baseline) =>
  (base.kind === 'year' ? 'Jämfört med samma månad året innan, så årstiden påverkar inte.' : 'Jämfört med månaden innan. Årstiden kan spela in.');

/** At |z| ≥ 3 chance alone gives a difference like this about once in 400 tries; at 5, about once in 2 million */
const SURE = 3;
const VERY_SURE = 5;
const confidenceOf = (z: number): Confidence => (Math.abs(z) >= VERY_SURE ? 'hög' : 'medel');

/** Each group's reports in all named municipalities, now and in the baseline */
function countryGroups(rows: KommunMonthRow[], base: Baseline | null) {
  const now: Record<string, number> = {};
  const before: Record<string, number> = {};
  for (const r of rows) {
    Object.entries(r.categories).forEach(([g, n]) => { now[g] = (now[g] ?? 0) + n; });
    if (base) Object.entries(baseGroups(r, base)).forEach(([g, n]) => { before[g] = (before[g] ?? 0) + n; });
  }
  return { now, before };
}

const MIN_GROUP_CHANGE = 10;

/** Groups that rose or fell clearly in the whole country */
function countryChanges(rows: KommunMonthRow[], month: string, base: Baseline): Insight[] {
  const { now, before } = countryGroups(rows, base);
  const period = `${capital(monthLabel(month))} mot ${monthLabel(base.month)}`;
  return Object.keys(now)
    .filter((g) => g !== 'Övrigt' && (before[g] ?? 0) >= 50)
    .flatMap((g): Insight[] => {
      const a = now[g];
      const b = before[g];
      const z = zScore(a, b, base.dayRatio);
      const change = changeOver(a, b, base.dayRatio) ?? 0;
      if (Math.abs(z) < SURE || Math.abs(change) < MIN_GROUP_CHANGE) return [];
      const up = change > 0;
      return [{
        id: `riket-${g}`,
        group: 'riket',
        title: `${up ? 'Fler' : 'Färre'} anmälningar om ${groupWord(g)} i hela landet`,
        numbers: `${count(a)} i ${monthLabel(month)} mot ${count(b)} i ${monthLabel(base.month)}.`,
        period,
        size: signedPercent(change),
        direction: up ? 'up' : 'down',
        confidence: confidenceOf(z),
        explanation: `${baseNote(base)}${policeNote(g)}`,
        category: g,
        strength: Math.abs(change),
      }];
    });
}

/** The group behind most of the country's rise or fall, when one is */
function countryDriver(rows: KommunMonthRow[], month: string, base: Baseline): Insight[] {
  const { now, before } = countryGroups(rows, base);
  const a = rows.reduce((n, r) => n + r.reports, 0);
  const b = rows.reduce((n, r) => n + baseCount(r, base), 0);
  const z = zScore(a, b, base.dayRatio);
  const change = changeOver(a, b, base.dayRatio);
  const delta = a - b * base.dayRatio;
  if (Math.abs(z) < SURE || change === null || change === 0) return [];
  const [g, part] = Object.keys(now)
    .filter((k) => k !== 'Övrigt')
    .map((k) => [k, now[k] - (before[k] ?? 0) * base.dayRatio] as const)
    .sort((x, y) => Math.sign(delta) * (y[1] - x[1]))[0] ?? ['', 0];
  const share = part / delta;
  if (!g || share < 0.4 || share > 1) return [];
  const up = delta > 0;
  return [{
    id: `driver-${g}`,
    group: 'riket',
    title: `${capital(groupWord(g))} står för det mesta av ${up ? 'ökningen' : 'minskningen'}`,
    numbers: `Anmälningarna i riket ${up ? 'ökade' : 'minskade'} med ${count(Math.abs(delta))} (${signedPercent(change)}). ${capital(groupWord(g))} ${up ? 'ökade' : 'minskade'} med ${count(Math.abs(part))} av dem.`,
    period: `${capital(monthLabel(month))} mot ${monthLabel(base.month)}`,
    size: `${Math.round(share * 100)} % av ${up ? 'ökningen' : 'minskningen'}`,
    direction: up ? 'up' : 'down',
    confidence: confidenceOf(z),
    explanation: `${baseNote(base)} Räknat per dag, så månader med olika antal dagar jämförs rättvist.`,
    category: g,
    strength: Math.abs(z),
  }];
}

const MIN_LEVEL_REPORTS = 20;
const LEVEL_RATIO = 1.5;

/** Groups a municipality (or `only` that one) has far more of per inhabitant than the country */
function levelFindings(rows: KommunMonthRow[], month: string, only: string | null, minZ: number): Insight[] {
  const { now } = countryGroups(rows, null);
  const findings: Insight[] = [];
  for (const r of rows) {
    if (only && r.kommun !== only) continue;
    const population = KOMMUN_POPULATION[r.kommun];
    if (!population) continue;
    for (const [g, observed] of Object.entries(r.categories)) {
      if (g === 'Övrigt' || observed < MIN_LEVEL_REPORTS || !now[g]) continue;
      const expected = (now[g] / SWEDEN_POPULATION) * population;
      const ratio = observed / expected;
      const z = zAbove(observed, expected);
      if (ratio < LEVEL_RATIO || z < minZ) continue;
      findings.push({
        id: `niva-${r.kommun}-${g}`,
        group: 'nivå',
        title: `Många anmälningar om ${groupWord(g)} i ${r.kommun}`,
        numbers: `${count(observed)} anmälningar, ${perTenThousand(observed, population)?.toLocaleString('sv-SE')} per 10 000 invånare. Med rikets nivå hade det varit ${count(expected)}.`,
        period: capital(monthLabel(month)),
        size: `${formatTimes(ratio)} gånger riket`,
        direction: 'up',
        confidence: z >= 2 * VERY_SURE ? 'hög' : 'medel',
        explanation: `Räknat per invånare. Kommuner med stadskärnor, köpcentrum eller många besökare får ofta fler anmälningar än de har invånare.${policeNote(g)}`,
        kommun: r.kommun,
        category: g,
        // The test above lets through only what is not chance; among those, the largest difference first
        strength: ratio,
      });
    }
  }
  return findings;
}

const MIN_KOMMUN_REPORTS = 50;
/** Percentage points the municipality's change must differ from the country's */
const MIN_GAP = 15;

const titleOfChange = (kommun: string, change: number, countryChange: number) => {
  if (change === 0) return `Anmälningarna låg kvar i ${kommun} medan de ${countryChange > 0 ? 'ökade' : 'minskade'} i riket`;
  const up = change > countryChange;
  return (change > 0) === up
    ? `Anmälningarna ${up ? 'ökade' : 'minskade'} i ${kommun}, mer än i riket`
    : `Anmälningarna ${change > 0 ? 'ökade' : 'minskade'} mindre i ${kommun} än i riket`;
};

/** Municipalities whose crimes rose or fell much more than the country's */
function kommunChanges(rows: KommunMonthRow[], month: string, base: Baseline, only: string | null, minZ: number): Insight[] {
  const a = rows.reduce((n, r) => n + r.reports, 0);
  const b = rows.reduce((n, r) => n + baseCount(r, base), 0);
  if (!a || !b) return [];
  const countryRatio = a / b;
  const countryChange = changeOver(a, b, base.dayRatio) ?? 0;
  return rows.flatMap((r): Insight[] => {
    if (only && r.kommun !== only) return [];
    const before = baseCount(r, base);
    if (Math.max(r.reports, before) < MIN_KOMMUN_REPORTS || !before) return [];
    const z = zScore(r.reports, before, countryRatio);
    const change = changeOver(r.reports, before, base.dayRatio) ?? 0;
    if (Math.abs(z) < minZ || Math.abs(change - countryChange) < MIN_GAP) return [];
    const up = change > countryChange;
    return [{
      id: `andring-${r.kommun}`,
      group: 'förändring',
      title: titleOfChange(r.kommun, change, countryChange),
      numbers: `${count(r.reports)} i ${monthLabel(month)} mot ${count(before)} i ${monthLabel(base.month)}. Riket: ${signedPercent(countryChange)}.`,
      period: `${capital(monthLabel(month))} mot ${monthLabel(base.month)}`,
      size: signedPercent(change),
      direction: up ? 'up' : 'down',
      confidence: confidenceOf(z),
      explanation: `${baseNote(base)} Skillnaden mot riket gör att den inte bara beror på något som gäller hela landet. En enda stor händelse, som många anmälningar om samma bedrägeri, kan ge en stor ökning.`,
      kommun: r.kommun,
      strength: Math.abs(change - countryChange),
    }];
  });
}

const byStrength = (a: Insight, b: Insight) => b.strength - a.strength || a.id.localeCompare(b.id, 'sv');

/** At most one finding per municipality, its strongest, so a large city does not fill the list */
function onePerKommun(list: Insight[]): Insight[] {
  const seen = new Set<string>();
  return list.sort(byStrength).filter((i) => {
    if (!i.kommun || seen.has(i.kommun)) return false;
    seen.add(i.kommun);
    return true;
  });
}

const LEVEL_SHOWN = 6;
const CHANGES_SHOWN = 6;
/** Stricter for the many municipalities, so chance rarely gets onto the list among 290 */
const KOMMUN_Z = 4;

/** Everything that stands out in a month, strongest first within each group */
export function findInsights(rows: KommunMonthRow[], month: string, base: Baseline | null): Insight[] {
  const country = base ? [...countryDriver(rows, month, base), ...countryChanges(rows, month, base).sort(byStrength)] : [];
  const level = onePerKommun(levelFindings(rows, month, null, KOMMUN_Z)).slice(0, LEVEL_SHOWN);
  const changes = base ? onePerKommun(kommunChanges(rows, month, base, null, KOMMUN_Z)).slice(0, CHANGES_SHOWN) : [];
  return [...country, ...level, ...changes];
}

/** What stands out in one municipality: its groups far above the country, and a change unlike the country's */
export function kommunInsights(rows: KommunMonthRow[], kommun: string, month: string, base: Baseline | null): Insight[] {
  return [
    ...(base ? kommunChanges(rows, month, base, kommun, SURE) : []),
    ...levelFindings(rows, month, kommun, SURE).sort(byStrength).slice(0, 3),
  ];
}

export interface SeriesRow { month: string; category: string; reports: number }
/** A calendar month in a trend: `uploaded` false for a gap between uploaded months */
export interface MonthPoint { month: string; reports: number; whole: boolean; uploaded: boolean }

/** One value per calendar month from the oldest uploaded to the newest, for all crimes or one group */
export function monthlyPoints(series: SeriesRow[], category: string | null, months: MonthInfo[]): MonthPoint[] {
  const sums = new Map<string, number>();
  for (const r of series) {
    if (category && r.category !== category) continue;
    const key = r.month.slice(0, 7);
    sums.set(key, (sums.get(key) ?? 0) + r.reports);
  }
  const keys = months.map(monthKey).sort();
  if (!keys.length) return [];
  const points: MonthPoint[] = [];
  for (let key = keys[0]; key <= keys[keys.length - 1]; key = shiftMonth(key, 1)) {
    const info = months.find((m) => monthKey(m) === key);
    points.push({ month: key, reports: sums.get(key) ?? 0, whole: isWholeMonth(info), uploaded: !!info });
  }
  return points;
}

const MONTH_NAMES = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

export interface Season {
  /** Per calendar month, its reports per day against the year's average: 1.2 = 20 % more than usual */
  index: { month: string; value: number }[];
  highest: string;
  lowest: string;
  years: number;
}

/** The pattern over the year, once every calendar month has at least two whole years; null before */
export function seasonProfile(points: MonthPoint[]): Season | null {
  const perDay = new Map<number, number[]>();
  for (const p of points) {
    if (!p.whole) continue;
    const m = Number(p.month.slice(5, 7)) - 1;
    perDay.set(m, [...(perDay.get(m) ?? []), p.reports / daysInMonth(p.month)]);
  }
  if (perDay.size < 12 || [...perDay.values()].some((v) => v.length < 2)) return null;
  const means = MONTH_NAMES.map((_, m) => perDay.get(m)!.reduce((x, y) => x + y, 0) / perDay.get(m)!.length);
  const average = means.reduce((x, y) => x + y, 0) / 12;
  if (!average) return null;
  const index = means.map((v, m) => ({ month: MONTH_NAMES[m], value: v / average }));
  const sorted = [...index].sort((x, y) => y.value - x.value);
  return { index, highest: sorted[0].month, lowest: sorted[11].month, years: Math.min(...[...perDay.values()].map((v) => v.length)) };
}

export interface CompareGroup { category: string; values: { kommun: string; reports: number; perTenK: number | null }[] }
export interface BiggestGap { category: string; high: string; low: string; ratio: number }

/** Each group per 10 000 inhabitants in the municipalities compared, largest groups first */
export function compareGroups(rows: KommunMonthRow[], names: string[]): CompareGroup[] {
  const chosen = names.map((k) => rows.find((r) => r.kommun === k) ?? { kommun: k, categories: {} as Record<string, number> });
  const totals = new Map<string, number>();
  chosen.forEach((r) => Object.entries(r.categories).forEach(([g, n]) => totals.set(g, (totals.get(g) ?? 0) + n)));
  return [...totals.entries()]
    .sort((a, b) => Number(a[0] === 'Övrigt') - Number(b[0] === 'Övrigt') || b[1] - a[1])
    .map(([category]) => ({
      category,
      values: chosen.map((r) => ({ kommun: r.kommun, reports: r.categories[category] ?? 0, perTenK: perTenThousand(r.categories[category] ?? 0, KOMMUN_POPULATION[r.kommun] ?? 0) })),
    }));
}

/** The group where the municipalities differ the most per inhabitant, counting only groups with some reports in each */
export function biggestGap(groups: CompareGroup[]): BiggestGap | null {
  let best: BiggestGap | null = null;
  for (const g of groups) {
    if (g.category === 'Övrigt' || g.values.some((v) => v.reports < 5 || !v.perTenK)) continue;
    const sorted = [...g.values].sort((a, b) => (b.perTenK ?? 0) - (a.perTenK ?? 0));
    const ratio = (sorted[0].perTenK ?? 0) / (sorted[sorted.length - 1].perTenK ?? 1);
    if (ratio >= 1.5 && (!best || ratio > best.ratio)) best = { category: g.category, high: sorted[0].kommun, low: sorted[sorted.length - 1].kommun, ratio };
  }
  return best;
}


// ── One municipality against the country and municipalities of its size ──

export type Standing = 'högre' | 'lägre' | 'som riket';

export interface GroupStanding {
  /** null for all crimes together */
  category: string | null;
  reports: number;
  perTenK: number | null;
  riketPerTenK: number | null;
  /** Times the country, per inhabitant */
  ratio: number | null;
  /** Clearly more or fewer than the country (not chance), about the same, or null when too few to say */
  standing: Standing | null;
  /** Per inhabitant among the municipalities with enough reports, 1 the most */
  rank: number | null;
  ranked: number;
  /** The same in the municipalities of about its size, together */
  peersPerTenK: number | null;
}

export interface KommunProfile {
  kommun: string;
  all: GroupStanding;
  groups: GroupStanding[];
  /** The municipalities nearest in population */
  peers: string[];
}

/** A difference smaller than this is called "about the same", however sure */
const STANDING_RATIO = 1.15;
/** Fewer expected than this, and nothing can be said either way */
const MIN_EXPECTED = 5;
const PEERS = 5;
/** A municipality is ranked in a group only with this many reports in it */
const MIN_RANKED_FOR_GROUP = 10;

/**
 * Each group of crimes in one municipality against the rest of the country, per inhabitant:
 * clearly more, clearly fewer (both tested against chance) or about the same; its place among the
 * municipalities; and the level in the municipalities nearest in size. Nothing guessed.
 */
export function kommunProfile(rows: KommunMonthRow[], kommun: string, peerOf: (kommun: string, count: number) => string[]): KommunProfile | null {
  const own = rows.find((r) => r.kommun === kommun);
  const people = KOMMUN_POPULATION[kommun];
  if (!own || !people) return null;
  const peers = peerOf(kommun, PEERS).filter((k) => rows.some((r) => r.kommun === k));
  const peerPeople = peers.reduce((n, k) => n + (KOMMUN_POPULATION[k] ?? 0), 0);
  const value = (r: KommunMonthRow, category: string | null) => (category ? r.categories[category] ?? 0 : r.reports);

  const standingOf = (category: string | null): GroupStanding => {
    const reports = value(own, category);
    const total = rows.reduce((n, r) => n + value(r, category), 0);
    const restPeople = SWEDEN_POPULATION - people;
    const riketPerTenK = perTenThousand(total, SWEDEN_POPULATION);
    const perTenK = perTenThousand(reports, people);
    const ratio = riketPerTenK ? (reports / people) / (total / SWEDEN_POPULATION) : null;
    const expected = (total / SWEDEN_POPULATION) * people;
    let standing: Standing | null = null;
    if (expected >= MIN_EXPECTED || reports >= MIN_EXPECTED) {
      const z = zScore(reports, total - reports, people / restPeople);
      standing = ratio !== null && Math.abs(z) >= SURE && ratio >= STANDING_RATIO ? 'högre'
        : ratio !== null && Math.abs(z) >= SURE && ratio <= 1 / STANDING_RATIO ? 'lägre' : 'som riket';
    }
    const ranking = rows.filter((r) => KOMMUN_POPULATION[r.kommun] && value(r, category) >= MIN_RANKED_FOR_GROUP)
      .map((r) => [r.kommun, value(r, category) / KOMMUN_POPULATION[r.kommun]] as const)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sv'));
    const place = ranking.findIndex(([k]) => k === kommun);
    const peerReports = peers.reduce((n, k) => n + value(rows.find((r) => r.kommun === k)!, category), 0);
    return {
      category, reports, perTenK, riketPerTenK, ratio, standing,
      rank: place >= 0 ? place + 1 : null, ranked: ranking.length,
      peersPerTenK: peerPeople ? perTenThousand(peerReports, peerPeople) : null,
    };
  };

  const groups = Object.keys(own.categories).concat(
    // Groups with none here still say something: none where the country has many
    Object.keys(countryGroups(rows, null).now).filter((g) => !(g in own.categories)),
  ).filter((g, i, list) => g !== 'Övrigt' && list.indexOf(g) === i).map(standingOf)
    .sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0) || (a.category ?? '').localeCompare(b.category ?? '', 'sv'));
  return { kommun, all: standingOf(null), groups, peers };
}
