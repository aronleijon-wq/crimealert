// Djupanalys (pages/Analysis): how a kommun compares with Sverige per inhabitant, and what
// Polisen's descriptions say (weapons, arrests, injuries), for all events or one kind.
import { SWEDISH_KOMMUNER } from '@/data/kommuner';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { watchedKommunFor } from '../../supabase/functions/_shared/notifications';

export interface CompareEvent {
  area: string | null | undefined;
  /** Polisen's kind, or null (lib/deepInsights categoryOf) */
  category: string | null;
  description?: string | null;
}

/**
 * The kommun an event's area names, or null. A county ("Stockholms län") is no kommun. Built once
 * per area text, as there are far fewer areas than events.
 */
export function kommunOfArea(): (area: string | null | undefined) => string | null {
  const seen = new Map<string, string | null>();
  return (area) => {
    const key = (area ?? '').trim();
    if (!key || /\slän$/i.test(key)) return null;
    if (!seen.has(key)) seen.set(key, watchedKommunFor(key, SWEDISH_KOMMUNER));
    return seen.get(key)!;
  };
}

export interface PerCapita {
  /** Events in the kommun, and per 10 000 inhabitants */
  count: number;
  rate: number;
  /** All of Sverige's kommuner together */
  swedenRate: number;
  /** How much higher (+) or lower (−) than Sverige: 0.25 = 25 % higher */
  diff: number;
  /** 1 = the most per inhabitant, of `ranked` kommuner */
  rank: number;
  ranked: number;
}

const per10k = (count: number, people: number) => (people > 0 ? (count / people) * 10_000 : 0);

/** Every kommun's events and events per 10 000 inhabitants, for one kind or (null) all, and Sverige's */
export function kommunRates(events: CompareEvent[], category: string | null, population: Record<string, number> = KOMMUN_POPULATION) {
  const kommunOf = kommunOfArea();
  const counts = new Map<string, number>();
  for (const e of events) {
    if (category && e.category !== category) continue;
    const k = kommunOf(e.area);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const all = Object.entries(population);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const byKommun = new Map(all.map(([k, p]) => [k, { count: counts.get(k) ?? 0, rate: per10k(counts.get(k) ?? 0, p) }]));
  return {
    byKommun,
    swedenRate: per10k(total, all.reduce((a, [, p]) => a + p, 0)),
    /** Every kommun's rate, highest first, for a place among them */
    sorted: [...byKommun.values()].map((v) => v.rate).sort((a, b) => b - a),
  };
}

/**
 * The kommun's events per inhabitant against Sverige's, and its place among all kommuner, for
 * one kind or (category null) all. Null when the kommun's population isn't known.
 */
export function perCapita(events: CompareEvent[], kommun: string, category: string | null, population: Record<string, number> = KOMMUN_POPULATION, rates = kommunRates(events, category, population)): PerCapita | null {
  const here = rates.byKommun.get(kommun);
  if (!here) return null;
  return {
    count: here.count,
    rate: here.rate,
    swedenRate: rates.swedenRate,
    diff: rates.swedenRate > 0 ? here.rate / rates.swedenRate - 1 : 0,
    rank: rates.sorted.findIndex((r) => r <= here.rate) + 1,
    ranked: rates.sorted.length,
  };
}

/** The kommuner closest in number of inhabitants, for comparing like with like */
export function similarKommuner(kommun: string, count = 3, population: Record<string, number> = KOMMUN_POPULATION): string[] {
  const people = population[kommun];
  if (!people) return [];
  return Object.entries(population)
    .filter(([k]) => k !== kommun)
    .sort((a, b) => Math.abs(Math.log(a[1] / people)) - Math.abs(Math.log(b[1] / people)) || a[0].localeCompare(b[0], 'sv'))
    .slice(0, count)
    .map(([k]) => k);
}

export type PeerKind = 'vald' | 'granne' | 'lika stor' | 'tillagd';
export interface Peer { name: string; kind: PeerKind; count: number; rate: number }

/** The kommun among its neighbours, kommuner of its size and those the user added, most per inhabitant first */
export function peerRates(kommun: string, neighbours: string[], similar: string[], added: string[], rates: ReturnType<typeof kommunRates>): Peer[] {
  const seen = new Set<string>();
  const list: { name: string; kind: PeerKind }[] = [];
  const add = (name: string, kind: PeerKind) => { if (!seen.has(name) && rates.byKommun.has(name)) { seen.add(name); list.push({ name, kind }); } };
  add(kommun, 'vald');
  added.forEach((k) => add(k, 'tillagd'));
  neighbours.forEach((k) => add(k, 'granne'));
  similar.forEach((k) => add(k, 'lika stor'));
  return list.map((p) => ({ ...p, ...rates.byKommun.get(p.name)! })).sort((a, b) => b.rate - a.rate || a.name.localeCompare(b.name, 'sv'));
}

// Words in Polisen's descriptions, matched as whole words (Swedish letters included)
const words = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`, 'iu');

export const TEXT_FACTS = [
  { key: 'weapon', label: 'Kniv eller skjutvapen nämns', rx: words('kniv(?:ar|en|arna)?|knivhugg\\p{L}*|knivskur\\p{L}*|skjutvapen\\p{L}*|vapen\\p{L}*|pistol\\p{L}*|revolver\\p{L}*|gevär\\p{L}*|skott|skjut\\p{L}*|sköt|machete\\p{L}*|yxa|yxan') },
  { key: 'arrest', label: 'Någon har gripits', rx: words('gripits|greps|gripen|gripna|anhållen|anhållits|anhölls|anhållna') },
  { key: 'injury', label: 'Någon har skadats', rx: words('skadad\\p{L}*|skadades|skadats|skador|till sjukhus|avliden|avled|omkom\\p{L}*|död'),
    // "Ingen skadades", "inga personskador": said so as not to be counted
    not: /(?:ingen(?: person)?(?: blev| har| ska ha)?|inte) (?:skadad\p{L}*|skadats|skadades|allvarligt skadad\p{L}*)|inga (?:person)?skador|utan (?:person)?skador|oskadd\p{L}*/giu },
] as const;

export interface TextFact { key: string; label: string; share: number; swedenShare: number | null }

const shareOf = (texts: string[], rx: RegExp, not?: RegExp) =>
  (texts.length ? texts.filter((t) => rx.test(not ? t.replace(not, ' ') : t)).length / texts.length : 0);

/**
 * How often the descriptions mention a weapon, an arrest or someone hurt, here and (when `sweden`
 * is given) in all of Sverige. Only with enough events to say anything: 10.
 */
export function textFacts(local: string[], sweden: string[] | null): TextFact[] {
  const texts = local.filter((t) => t.trim());
  if (texts.length < 10) return [];
  const all = sweden?.filter((t) => t.trim()) ?? null;
  return TEXT_FACTS.map((f) => ({
    key: f.key,
    label: f.label,
    share: shareOf(texts, f.rx, 'not' in f ? f.not : undefined),
    swedenShare: all && all.length >= 10 ? shareOf(all, f.rx, 'not' in f ? f.not : undefined) : null,
  }));
}
