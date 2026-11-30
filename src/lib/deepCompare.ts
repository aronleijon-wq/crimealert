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

/**
 * The kommun's events per inhabitant against Sverige's, and its place among all kommuner, for
 * one kind or (category null) all. Null when the kommun's population isn't known.
 */
export function perCapita(events: CompareEvent[], kommun: string, category: string | null, population: Record<string, number> = KOMMUN_POPULATION): PerCapita | null {
  const people = population[kommun];
  if (!people) return null;
  const kommunOf = kommunOfArea();
  const counts = new Map<string, number>();
  for (const e of events) {
    if (category && e.category !== category) continue;
    const k = kommunOf(e.area);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const all = Object.entries(population);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const swedenRate = per10k(total, all.reduce((a, [, p]) => a + p, 0));
  const count = counts.get(kommun) ?? 0;
  const rate = per10k(count, people);
  const rates = all.map(([k, p]) => per10k(counts.get(k) ?? 0, p)).sort((a, b) => b - a);
  return {
    count,
    rate,
    swedenRate,
    diff: swedenRate > 0 ? rate / swedenRate - 1 : 0,
    rank: rates.findIndex((r) => r <= rate) + 1,
    ranked: all.length,
  };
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
