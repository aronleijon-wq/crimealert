// A kommun's reported crimes against others per inhabitant: the three kommuner closest in size,
// its län and the whole country, per group, and its place among all kommuner. From
// reported_crime_stats (every kommun's reports per group for a period), for the reports.
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { LAN_KOMMUNER } from '../../supabase/functions/_shared/data/kommunLan';
import { similarKommuner } from './deepCompare';

/** One kommun's reports in one group; null kommun is Polisen's "ÖVRIGA" */
export interface StatRow { kommun: string | null; category: string; reports: number }

export interface GroupCompare {
  /** The group, or null for all crimes */
  category: string | null;
  reports: number;
  /** Reports per 10 000 inhabitants: the kommun, the similar kommuner together, its län and Sverige */
  here: number;
  similar: number | null;
  lan: number | null;
  riket: number;
  /** The kommun's rate as a multiple of Sverige's: 1.6 = 60 % more per inhabitant */
  index: number | null;
}

export interface KommunComparison {
  kommun: string;
  lan: string | null;
  similar: string[];
  total: GroupCompare;
  groups: GroupCompare[];
  /** 1 = the most reported crimes per inhabitant, of `ranked` kommuner */
  rank: number;
  ranked: number;
}

const LAN_OF = new Map(Object.entries(LAN_KOMMUNER).flatMap(([lan, kommuner]) => kommuner.map((k) => [k, lan] as const)));
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Compares the kommun with others, for all crimes and each group asked for. Null when the stats lack the kommun. */
export function compareKommun(stats: StatRow[], kommun: string, groups: string[], population: Record<string, number> = KOMMUN_POPULATION): KommunComparison | null {
  const people = population[kommun];
  if (!people) return null;
  const byKommun = new Map<string, Map<string, number>>();
  for (const r of stats) {
    if (!r.kommun || population[r.kommun] === undefined) continue;
    const groupsOf = byKommun.get(r.kommun) ?? new Map<string, number>();
    groupsOf.set(r.category, (groupsOf.get(r.category) ?? 0) + r.reports);
    byKommun.set(r.kommun, groupsOf);
  }
  if (!byKommun.has(kommun)) return null;
  const count = (k: string, category: string | null) => {
    const g = byKommun.get(k);
    if (!g) return 0;
    return category === null ? [...g.values()].reduce((a, b) => a + b, 0) : g.get(category) ?? 0;
  };
  const rate = (kommuner: string[], category: string | null) => {
    const pop = kommuner.reduce((n, k) => n + (population[k] ?? 0), 0);
    return pop > 0 ? (kommuner.reduce((n, k) => n + count(k, category), 0) / pop) * 10_000 : 0;
  };
  const all = Object.keys(population);
  const similar = similarKommuner(kommun, 3, population);
  const lan = LAN_OF.get(kommun) ?? null;
  const lanKommuner = lan ? LAN_KOMMUNER[lan].filter((k) => k !== kommun) : [];
  const compare = (category: string | null): GroupCompare => {
    const here = rate([kommun], category);
    const riket = rate(all, category);
    return {
      category,
      reports: count(kommun, category),
      here: round1(here),
      similar: similar.length ? round1(rate(similar, category)) : null,
      lan: lanKommuner.length ? round1(rate(lanKommuner, category)) : null,
      riket: round1(riket),
      index: riket > 0 ? Math.round((here / riket) * 10) / 10 : null,
    };
  };
  const totals = all.map((k) => ({ k, r: rate([k], null) })).sort((a, b) => b.r - a.r || a.k.localeCompare(b.k, 'sv'));
  return {
    kommun,
    lan,
    similar,
    total: compare(null),
    groups: groups.map(compare),
    rank: totals.findIndex((t) => t.k === kommun) + 1,
    ranked: totals.length,
  };
}

/** Groups clearly above or below Sverige per inhabitant, with enough reports to mean something */
export function standOut(c: KommunComparison, minReports = 20): { above: GroupCompare[]; below: GroupCompare[] } {
  const solid = c.groups.filter((g) => g.reports >= minReports && g.index !== null);
  return {
    above: solid.filter((g) => g.index! >= 1.3).sort((a, b) => b.index! - a.index!),
    below: solid.filter((g) => g.index! <= 0.7).sort((a, b) => a.index! - b.index!),
  };
}
