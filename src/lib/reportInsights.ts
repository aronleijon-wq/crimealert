// What a report can tell beyond the counts, from Polisen's monthly file: where the crimes gather,
// which areas rise, how late crimes are reported, and which crimes Polisen mostly finds itself.
// Used by buildReportHtml (reportPurpose).
import type { PurposeId } from './reportPurpose';
import type { DetailRow } from './reportedCrimeSummary';
import type { AreaSummary } from './crimeAreas';

/** Of a crime code's reports: those with a crime date, and those registered more than a week after it */
export interface DelayRow { category: string; crime: string; reports: number; dated: number; late: number }

export interface Concentration {
  /** Percent of the focused crimes in the top areas */
  share: number;
  top: number;
  areas: number;
  total: number;
  names: string[];
}

/**
 * How many of the focused crimes happen in the ten areas with the most of them. Only for a
 * municipality with enough areas and crimes for the share to mean something.
 */
export function concentration(areas: AreaSummary[], top = 10): Concentration | null {
  const withCrimes = areas.filter((a) => a.focus > 0).sort((a, b) => b.focus - a.focus);
  const total = withCrimes.reduce((n, a) => n + a.focus, 0);
  if (withCrimes.length < 2 * top || total < 50) return null;
  const leaders = withCrimes.slice(0, top);
  const inTop = leaders.reduce((n, a) => n + a.focus, 0);
  return { share: Math.round((inTop / total) * 100), top, areas: withCrimes.length, total, names: leaders.slice(0, 3).map((a) => a.name) };
}

export interface RisingArea { name: string; now: number; before: number; change: number | null }

/** Areas with clearly more focused crimes than the period before: at least 10 now, 5 more and half again as many */
export function risingAreas(now: AreaSummary[], before: AreaSummary[], limit = 5): RisingArea[] {
  const earlier = new Map(before.map((a) => [a.id, a.focus]));
  return now
    .map((a) => {
      const b = earlier.get(a.id) ?? 0;
      return { name: a.name, now: a.focus, before: b, change: b > 0 ? Math.round(((a.focus - b) / b) * 100) : null };
    })
    .filter((a) => a.now >= 10 && a.now - a.before >= 5 && (a.change === null || a.change >= 50))
    .sort((a, b) => b.now - b.before - (a.now - a.before) || a.name.localeCompare(b.name, 'sv'))
    .slice(0, limit);
}

interface DelayKind {
  key: string;
  label: string;
  test: (r: { category: string; crime: string }) => boolean;
  /** What a reader can do about it, when many are reported late */
  advice?: Partial<Record<PurposeId, string>>;
}

const rx = (re: RegExp) => (r: { crime: string }) => re.test(r.crime);
export const DELAY_KINDS: DelayKind[] = [
  { key: 'kallare', label: 'Inbrott och stölder i källare och vind', test: rx(/inbrott från källare|källare och vind/i),
    advice: { fastighet: 'Gå ronder i källare och förråd varje vecka, så upptäcks inbrotten tidigare.', sakerhet: 'Ronder i källare och förråd gör att inbrott upptäcks tidigare.' } },
  { key: 'klotter', label: 'Klotter', test: rx(/(?<!ej )klotter/i),
    advice: { fastighet: 'Anmäl klotter samma dag det upptäcks. Det ger bättre underlag och snabbare sanering.', kommun: 'Anmäl klotter på kommunens egendom samma dag det upptäcks.' } },
  { key: 'skadegorelse', label: 'Annan skadegörelse', test: (r) => r.category === 'Skadegörelse' && !/klotter/i.test(r.crime) },
  { key: 'bostad', label: 'Inbrott i bostäder', test: rx(/inbrott.*(lägenhet|villa|radhus|fritidshus)/i) },
  { key: 'cykel', label: 'Cykelstölder', test: rx(/cykel/i) },
  { key: 'fordon', label: 'Stölder ur och av fordon', test: rx(/motordrivet fordon|motorfordon/i) },
  { key: 'bygg', label: 'Inbrott och stölder på byggplatser', test: rx(/byggplats/i) },
  { key: 'butik', label: 'Stölder och inbrott i butiker', test: rx(/från butik/i) },
  { key: 'lokal', label: 'Inbrott i kontor, lager och verkstäder', test: rx(/inbrott från (kontor|fabrik|lager)/i) },
  { key: 'misshandel', label: 'Misshandel', test: rx(/misshandel/i) },
  { key: 'bedrageri', label: 'Bedrägerier', test: (r) => r.category === 'Bedrägeri' },
];

const KINDS_FOR: Record<PurposeId, string[]> = {
  fastighet: ['kallare', 'klotter', 'skadegorelse', 'bostad', 'cykel', 'fordon', 'bygg'],
  sakerhet: ['butik', 'lokal', 'bygg', 'kallare', 'fordon', 'klotter'],
  kommun: ['klotter', 'skadegorelse', 'bostad', 'misshandel', 'cykel', 'bedrageri'],
  fritt: DELAY_KINDS.map((k) => k.key),
};

export interface Delay { label: string; dated: number; late: number; share: number; advice?: string }

/** The kinds of crime that matter to the reader, with the share reported more than a week late; at least 10 with a date each */
export function delaysFor(purpose: PurposeId, rows: DelayRow[]): Delay[] {
  return KINDS_FOR[purpose]
    .map((key) => DELAY_KINDS.find((k) => k.key === key)!)
    .map((kind) => {
      const own = rows.filter((r) => kind.test(r));
      const dated = own.reduce((n, r) => n + r.dated, 0);
      const late = own.reduce((n, r) => n + r.late, 0);
      return { label: kind.label, dated, late, share: dated ? Math.round((late / dated) * 100) : 0, advice: kind.advice?.[purpose] };
    })
    .filter((d) => d.dated >= 10)
    .sort((a, b) => b.share - a.share);
}

/** Percent of all crimes with a date that were reported more than a week late, or null without dates */
export function lateShare(rows: DelayRow[]): number | null {
  const dated = rows.reduce((n, r) => n + r.dated, 0);
  return dated >= 20 ? Math.round((rows.reduce((n, r) => n + r.late, 0) / dated) * 100) : null;
}

/** Crimes that mostly come to light through Polisen's own work: they follow how much Polisen works, not only crime */
export const POLICE_FOUND = /narkotika|rattfylleri|olovlig körning|vapen|knivar|dopning/i;
export const policeFound = (rows: DetailRow[]) => rows.filter((r) => POLICE_FOUND.test(r.crime)).reduce((n, r) => n + r.reports, 0);

