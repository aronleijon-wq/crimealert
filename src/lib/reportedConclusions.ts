// Slutsatser in Djupanalys: what one month of Polisen's list of reported crimes says about a
// municipality (or the country) in plain words. A verdict on how calm it is to live there, a few
// key numbers and what follows from them. Everything is counted, nothing guessed or written by an
// AI, and a difference is only called one when chance alone would hardly give it.
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { monthLabel } from '@/lib/monthlyReport';
import {
  baseCount, changeOver, daysInMonth, isWholeMonth, SWEDEN_POPULATION,
  type Baseline, type KommunMonthRow, type MonthInfo,
} from './reportedCrimeSummary';
import { formatTimes, groupWord, zScore } from './reportedInsights';

/** The crimes that touch those who live in a place, on its streets and in its homes */
export const EVERYDAY = ['Våld', 'Hot och ofredande', 'Rån', 'Sexualbrott', 'Inbrott', 'Stöld', 'Skadegörelse'];
/** Crimes against a person */
export const PERSON = ['Våld', 'Hot och ofredande', 'Rån', 'Sexualbrott'];
/** Found mostly when Polisen itself looks, so they show police work as much as crime */
const POLICE_FOUND = new Set(['Narkotika', 'Trafikbrott', 'Vapen']);

export type Tone = 'good' | 'neutral' | 'bad';

export interface Verdict {
  tone: Tone;
  title: string;
  text: string;
  /** Everyday crimes per inhabitant, times the country */
  ratio: number;
}

export interface Fact { label: string; value: string; note: string }

export interface Conclusions {
  /** How calm it is to live there; none for the country */
  verdict: Verdict | null;
  facts: Fact[];
  /** What follows from the numbers, one sentence each */
  points: string[];
  /** What the numbers do not say */
  caveats: string[];
}

/** At |z| ≥ 3 chance alone gives a difference like this about once in 400 tries */
const SURE = 3;
/** A difference per inhabitant smaller than this is called "about the same" */
const SAME = 1.15;
/** Fewer everyday crimes than this in a month, and the picture can change a lot from month to month */
const FEW = 30;

const nf = new Intl.NumberFormat('sv-SE');
const sum = (r: KommunMonthRow, groups: string[]) => groups.reduce((n, g) => n + (r.categories[g] ?? 0), 0);
/** "4,2", or "12" from ten up */
const rate = (n: number) => (n >= 10 ? nf.format(Math.round(n)) : n.toLocaleString('sv-SE', { maximumFractionDigits: 1 }));
/** "2:a", "3:e", "21:a" */
const ordinal = (n: number) => `${n}:${[1, 2].includes(n % 10) && ![11, 12].includes(n % 100) ? 'a' : 'e'}`;
const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** The days the month's numbers cover: the whole month, or the span of the lists uploaded */
export function daysCovered(month: string, info: MonthInfo | undefined): number {
  if (!info || isWholeMonth(info)) return daysInMonth(month);
  const span = (Date.parse(info.last_day) - Date.parse(info.first_day)) / 86_400_000 + 1;
  return Math.max(1, Math.round(span));
}

/** One place against the country, per inhabitant: the ratio and whether it is more than chance */
function against(own: number, people: number, total: number) {
  const ratio = total > 0 && people > 0 ? (own / people) / (total / SWEDEN_POPULATION) : null;
  const z = zScore(own, total - own, people / (SWEDEN_POPULATION - people));
  const sure = Math.abs(z) >= SURE;
  const word = ratio === null || !sure || (ratio < SAME && ratio > 1 / SAME) ? 'ungefär lika många som' : ratio >= SAME ? 'fler än' : 'färre än';
  return { ratio, sure, word };
}

/** The commonest group, "Övrigt" left out */
function commonest(groups: Record<string, number>): [string, number] | null {
  return Object.entries(groups).filter(([g]) => g !== 'Övrigt').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sv'))[0] ?? null;
}

/** "Jämfört med oktober: +12 % räknat per dag. En tydlig ökning." */
function changeSentence(now: number, before: number, base: Baseline): string | null {
  const change = changeOver(now, before, base.dayRatio);
  if (change === null || !before) return null;
  const sure = Math.abs(zScore(now, before, base.dayRatio)) >= SURE;
  const signed = `${change > 0 ? '+' : change < 0 ? '−' : '±'}${Math.abs(change)} %`;
  const what = !sure || change === 0 ? 'En liten skillnad som kan vara slump.' : change > 0 ? 'En tydlig ökning.' : 'En tydlig minskning.';
  return `Jämfört med ${monthLabel(base.month)}: ${signed}, räknat per dag. ${what}`;
}

/** The verdict from everyday crimes per inhabitant against the country, and the share of municipalities with more */
function verdictOf(kommun: string, ratio: number, sure: boolean, calmerThan: number, standout: string | null): Verdict {
  // The share of municipalities is said only where it backs the verdict
  const busierThan = 100 - calmerThan;
  const times = `${formatTimes(ratio)} gånger riket`;
  // One crime that stands out does not make a place unsafe to live in
  const still = (what: string) => (standout ? ` Även om ${groupWord(standout)} sticker ut är det i stort ${what}.` : '');
  if (ratio < 1.1 && ratio > 0.9) {
    return { tone: 'neutral', ratio, title: 'Ungefär som snittet i Sverige', text: `Räknat i anmälda vardagsbrott per invånare är ${kommun} varken lugnare eller oroligare än Sverige i stort (${times}).${still('som en vanlig svensk kommun')}` };
  }
  if (!sure) {
    return { tone: 'neutral', ratio, title: 'Ungefär som snittet i Sverige', text: `${kommun} har lite ${ratio < 1 ? 'färre' : 'fler'} anmälda vardagsbrott per invånare än Sverige i stort (${times}), men skillnaden är så liten att den kan vara slump.` };
  }
  if (ratio < 1) {
    const share = calmerThan >= 50 ? ` Färre än i ${calmerThan} % av Sveriges kommuner.` : '';
    return ratio <= 0.7 && calmerThan >= 60
      ? { tone: 'good', ratio, title: 'Lugnare än de flesta kommuner', text: `Räknat i anmälda vardagsbrott per invånare är ${kommun} en av de lugnare platserna att bo på i Sverige (${times}).${share}${still('en lugn plats att bo på')}` }
      : { tone: 'good', ratio, title: 'Lugnare än snittet i Sverige', text: `Räknat i anmälda vardagsbrott per invånare är ${kommun} en lugnare plats att bo på än Sverige i stort (${times}).${share}${still('en lugn plats att bo på')}` };
  }
  const share = busierThan >= 50 ? ` Fler än i ${busierThan} % av kommunerna.` : '';
  return {
    tone: 'bad',
    ratio,
    title: ratio >= 1.4 && busierThan >= 60 ? 'Mer brott än de flesta kommuner' : 'Lite mer brott än snittet',
    text: `${kommun} har fler anmälda vardagsbrott per invånare än Sverige i stort (${times}).${share} Brotten brukar samlas i vissa områden, så det kan vara lugnt där du bor. Se områdena under Översikt.`,
  };
}

/** What a month says about one municipality, or null without its row or population */
export function kommunConclusions(rows: KommunMonthRow[], kommun: string, month: string, info: MonthInfo | undefined, base: Baseline | null): Conclusions | null {
  const own = rows.find((r) => r.kommun === kommun);
  const people = KOMMUN_POPULATION[kommun];
  if (!own || !people) return null;
  const days = daysCovered(month, info);
  const total = (groups: string[]) => rows.reduce((n, r) => n + sum(r, groups), 0);

  // The verdict: everyday crimes per inhabitant, and how many municipalities have more
  const everyday = sum(own, EVERYDAY);
  const vs = against(everyday, people, total(EVERYDAY));
  const rates = rows.filter((r) => KOMMUN_POPULATION[r.kommun] && r.kommun !== kommun).map((r) => sum(r, EVERYDAY) / KOMMUN_POPULATION[r.kommun]);
  const calmerThan = rates.length ? percent(rates.filter((x) => x > everyday / people).length, rates.length) : 0;

  // The groups that differ most from the country, both ways, among those that are not chance
  const groups = Object.keys(own.categories).filter((g) => g !== 'Övrigt' && g !== 'Bedrägeri')
    .map((g) => ({ g, ...against(own.categories[g] ?? 0, people, total([g])) }))
    .filter((x) => x.sure && x.ratio !== null);
  const high = groups.filter((x) => x.ratio! >= SAME).sort((a, b) => b.ratio! - a.ratio!)[0];
  const low = groups.filter((x) => x.ratio! <= 1 / SAME).sort((a, b) => a.ratio! - b.ratio!)[0];
  const verdict = vs.ratio !== null ? verdictOf(kommun, vs.ratio, vs.sure, calmerThan, high?.g ?? null) : null;

  const person = sum(own, PERSON);
  const burglary = own.categories.Inbrott ?? 0;
  const top = commonest(own.categories);
  const facts: Fact[] = [
    { label: 'Per dag', value: rate(own.reports / days), note: 'anmälda brott' },
    { label: 'Våld och hot', value: rate((person / days) * 7), note: 'i veckan' },
    { label: 'Inbrott', value: nf.format(burglary), note: `i ${monthLabel(month).split(' ')[0]}` },
    ...(top ? [{ label: 'Vanligast', value: top[0], note: `${percent(top[1], own.reports)} % av alla` }] : []),
  ];

  const points: string[] = [];
  if (top) points.push(`Vanligast är ${groupWord(top[0])}: ${percent(top[1], own.reports)} % av alla anmälningar.`);
  const personVs = against(person, people, total(PERSON));
  points.push(`Våld, hot, rån och sexualbrott: ungefär ${rate((person / days) * 7)} anmälningar i veckan. Det är ${personVs.word} i riket per invånare.`);
  const burglaryVs = against(burglary, people, total(['Inbrott']));
  points.push(burglary
    ? `Inbrott: ${nf.format(burglary)} under månaden, ${burglaryVs.word} i riket per invånare.`
    : 'Inga anmälda inbrott under månaden.');

  if (high) {
    points.push(`Det som sticker ut mest är ${groupWord(high.g)}: ${formatTimes(high.ratio!)} gånger riket per invånare.${POLICE_FOUND.has(high.g) ? ' Det upptäcks oftast när Polisen själv letar, så det visar också hur mycket Polisen arbetar där.' : ''}`);
  }
  if (low) points.push(`Ovanligast jämfört med riket är ${groupWord(low.g)}: ${formatTimes(low.ratio!)} gånger riket per invånare.`);
  if (!high && !low) points.push('Inget slags brott skiljer sig tydligt från riket.');

  const fraud = own.categories.Bedrägeri ?? 0;
  if (percent(fraud, own.reports) >= 15) {
    points.push(`Bedrägerier är ${percent(fraud, own.reports)} % av anmälningarna. De sker oftast på nätet och säger lite om hur lugnt det är där man bor.`);
  }
  const change = base && changeSentence(own.reports, baseCount(own, base), base);
  if (change) points.push(change);

  const caveats = [
    ...(everyday < FEW ? ['Det är få anmälningar, så bilden kan ändras mycket från månad till månad.'] : []),
    ...(verdict?.tone === 'bad' ? ['Många besökare, pendlare eller ett stort köpcentrum ger fler brott per invånare än det känns för den som bor där.'] : []),
    'Anmälda brott är inte alla brott som begås. Fler anmälningar kan också betyda att fler anmäler.',
    `Vardagsbrott här: ${EVERYDAY.map(groupWord).join(', ')}.`,
  ];
  return { verdict, facts, points, caveats };
}

/** What a month says about the whole country */
export function countryConclusions(rows: KommunMonthRow[], month: string, info: MonthInfo | undefined, base: Baseline | null): Conclusions {
  const days = daysCovered(month, info);
  const groups: Record<string, number> = {};
  let reports = 0;
  let before = 0;
  for (const r of rows) {
    reports += r.reports;
    if (base) before += baseCount(r, base);
    Object.entries(r.categories).forEach(([g, n]) => { groups[g] = (groups[g] ?? 0) + n; });
  }
  const person = PERSON.reduce((n, g) => n + (groups[g] ?? 0), 0);
  const burglary = groups.Inbrott ?? 0;
  const top = commonest(groups);
  const facts: Fact[] = [
    { label: 'Per dag', value: rate(reports / days), note: 'anmälda brott' },
    { label: 'Våld och hot', value: rate(person / days), note: 'om dagen' },
    { label: 'Inbrott', value: rate(burglary / days), note: 'om dagen' },
    ...(top ? [{ label: 'Vanligast', value: top[0], note: `${percent(top[1], reports)} % av alla` }] : []),
  ];
  const points = [
    ...(top ? [`Vanligast är ${groupWord(top[0])}: ${percent(top[1], reports)} % av alla anmälningar.`] : []),
    ...(person > 0 ? [`Ungefär var ${ordinal(Math.max(2, Math.round(reports / person)))} anmälan gäller våld, hot, rån eller sexualbrott.`] : []),
    ...(percent(groups.Bedrägeri ?? 0, reports) >= 10 ? [`Bedrägerier är ${percent(groups.Bedrägeri ?? 0, reports)} % av anmälningarna, de flesta på nätet.`] : []),
    ...(base ? [changeSentence(reports, before, base)].filter((s): s is string => !!s) : []),
    'Välj en kommun överst för att se om den är lugnare eller oroligare än snittet.',
  ];
  return { verdict: null, facts, points, caveats: ['Anmälda brott är inte alla brott som begås. Fler anmälningar kan också betyda att fler anmäler.'] };
}
