// A report from Polisens lists of reported crimes for one reader: a kommun, a property company, a security
// company or a purpose the admin writes. Each picks the groups it cares about and the points to
// raise, and buildReportHtml makes a page to print or save as PDF (admin, ReportedCrimesReport).
import { areaProfile, summarizeAreas, type AreaNames, type AreaRow } from './crimeAreas';
import { reportMeasures, type Hotspot } from './reportMeasures';
import { concentration, delaysFor, lateShare, policeFound, risingAreas, type DelayRow } from './reportInsights';
import { compareKommun, standOut, type StatRow } from './kommunCompare';
import { eventKinds, eventsIn, eventTiming, notableEvents, WEEKDAYS, type EventRow } from './policeTiming';
import { changePercent, groupDetails, perTenThousand, shortDay, weeklyTotals, type DetailRow } from './reportedCrimeSummary';

export type PurposeId = 'kommun' | 'fastighet' | 'sakerhet' | 'fritt';

export interface Purpose {
  id: PurposeId;
  label: string;
  /** Under the title: who the report is for */
  lead: string;
  /** Groups shown first, in this order; the rest follow under "Övriga brott" */
  focus: string[];
  /** Heading for the points to raise */
  pointsTitle: string;
}

export const ALL_GROUPS = ['Våld', 'Hot och ofredande', 'Sexualbrott', 'Rån', 'Inbrott', 'Stöld', 'Skadegörelse', 'Bedrägeri', 'Narkotika', 'Vapen', 'Trafikbrott', 'Övrigt'];

export const PURPOSES: Purpose[] = [
  { id: 'kommun', label: 'Kommun', lead: 'Lägesbild över anmälda brott, för kommunens brottsförebyggande arbete.', focus: ['Våld', 'Hot och ofredande', 'Rån', 'Narkotika', 'Vapen', 'Inbrott', 'Skadegörelse'], pointsTitle: 'Det viktigaste i siffrorna' },
  { id: 'fastighet', label: 'Fastighetsbolag', lead: 'Brott som rör fastigheter, förråd och boende, för förvaltning och trygghetsarbete.', focus: ['Skadegörelse', 'Inbrott', 'Stöld'], pointsTitle: 'Att ta upp i förvaltningen' },
  { id: 'sakerhet', label: 'Säkerhetsbolag', lead: 'Brott som rör bevakning och larm: inbrott, rån, skadegörelse och våld.', focus: ['Inbrott', 'Rån', 'Skadegörelse', 'Våld', 'Vapen'], pointsTitle: 'Att tänka på i bevakningen' },
  { id: 'fritt', label: 'Eget syfte', lead: '', focus: [], pointsTitle: 'Att ta upp' },
];

export const purposeById = (id: PurposeId) => PURPOSES.find((p) => p.id === id) ?? PURPOSES[0];

export interface ReportInput {
  purpose: PurposeId;
  kommun: string;
  population: number;
  from: string;
  to: string;
  rows: DetailRow[];
  /** The same number of days just before, to compare with; null when there are no lists for it */
  previous: DetailRow[] | null;
  /** "Bostadsbolaget AB", shown as the receiver */
  receiver?: string;
  /** For "Eget syfte": what the report is for, and the groups chosen */
  ownPurpose?: string;
  ownGroups?: string[];
  /** Reports per DeSO area and group, from Polisen's monthly file; null or empty when there are none */
  areas?: AreaRow[] | null;
  /** The areas the period before, to find areas that rise */
  previousAreas?: AreaRow[] | null;
  /** SCB's names for the areas (loadAreaNames); without them the areas show their DeSO codes */
  areaNames?: AreaNames | null;
  /** How late the period's crimes were reported, per crime code (monthly file only) */
  delays?: DelayRow[] | null;
  /** Every kommun's reports per group for the period (reported_crime_stats), to compare with */
  stats?: StatRow[] | null;
  /** Polisen's published events in the kommun for the period (report_events) */
  events?: EventRow[] | null;
  made?: string;
}

const fmt = (n: number) => Math.round(n).toLocaleString('sv-SE');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const lower = (s: string) => s.charAt(0).toLocaleLowerCase('sv-SE') + s.slice(1);
const sum = (rows: DetailRow[], test: (r: DetailRow) => boolean = () => true) => rows.filter(test).reduce((n, r) => n + r.reports, 0);
const matching = (rx: RegExp) => (r: DetailRow) => rx.test(r.crime);
const signed = (p: number | null) => (p === null ? '' : `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)} %`);
/** Fewer than this on either side and a change in percent says nothing */
const MIN_COMPARE = 20;
const change = (now: number, before: number | null) => (before === null || now + before < MIN_COMPARE ? null : changePercent(now, before));

/** Kinds within the groups that a reader acts on, counted from the crime codes */
const KINDS = {
  klotter: /(?<!ej )klotter/i,
  kallare: /inbrott från källare|källare och vind/i,
  bostad: /inbrott.*(lägenhet|villa|radhus|fritidshus)/i,
  cykel: /cykel/i,
  brand: /(?<!ej genom )brand(?!farlig)/i,
  fordon: /motordrivet fordon|motorfordon/i,
  butik: /inbrott från butik|inbrott från kiosk/i,
  kontor: /inbrott från kontor/i,
  bygg: /inbrott från byggplats|utan inbrott från byggplats/i,
  garage: /inbrott från garage/i,
  skjutvapen: /med skjutvapen|med användning av skjutvapen|grovt vapenbrott/i,
  offentlig: /mot stat, kommun|kollektivtrafiken/i,
  kniv: /knivar/i,
};

interface Point { text: string; n: number }

/** The points to raise for the reader, from what the period's lists hold; only those with numbers */
export function purposePoints(purpose: PurposeId, rows: DetailRow[], previous: DetailRow[] | null, focus: string[] = purposeById(purpose).focus): string[] {
  const n = (rx: RegExp) => sum(rows, matching(rx));
  const groupsNow = groupDetails(rows);
  const groupsBefore = new Map(groupDetails(previous ?? []).map((g) => [g.category, g.reports]));
  const rising = groupsNow
    .filter((g) => focus.includes(g.category))
    .map((g) => ({ ...g, p: change(g.reports, previous ? groupsBefore.get(g.category) ?? 0 : null) }))
    .filter((g) => g.p !== null && g.p >= 15)
    .sort((a, b) => (b.p ?? 0) - (a.p ?? 0));
  const points: Point[] = [];
  if (purpose === 'fastighet') {
    points.push(
      { n: n(KINDS.klotter), text: `${fmt(n(KINDS.klotter))} anmälningar om klotter. Snabb sanering minskar nytt klotter.` },
      { n: n(KINDS.kallare), text: `${fmt(n(KINDS.kallare))} inbrott eller stölder i källare och vind. Se över dörrar, lås och belysning till förråden.` },
      { n: n(KINDS.bostad), text: `${fmt(n(KINDS.bostad))} inbrott i bostäder. Påminn hyresgäster om att låsa och om grannsamverkan.` },
      { n: n(KINDS.cykel), text: `${fmt(n(KINDS.cykel))} cykelstölder. Låsbara cykelrum och fasta ställ hjälper.` },
      { n: n(KINDS.brand), text: `${fmt(n(KINDS.brand))} anmälningar om brand. Se över soprum, källare och brännbart skräp.` },
      { n: n(KINDS.fordon), text: `${fmt(n(KINDS.fordon))} stölder ur eller av fordon. Belysning och översikt i garage och parkering.` },
    );
  } else if (purpose === 'sakerhet') {
    const work = n(KINDS.butik) + n(KINDS.kontor) + n(KINDS.garage);
    points.push(
      { n: work, text: `${fmt(work)} inbrott i butiker, kontor och garage. Underlag för larm och ronder.` },
      { n: n(KINDS.bygg), text: `${fmt(n(KINDS.bygg))} inbrott och stölder på byggplatser. Byggbevakning kan behövas.` },
      { n: sum(rows, (r) => r.category === 'Rån'), text: `${fmt(sum(rows, (r) => r.category === 'Rån'))} rån.` },
      { n: n(KINDS.skjutvapen), text: `${fmt(n(KINDS.skjutvapen))} brott med skjutvapen eller grovt vapenbrott.` },
      { n: n(KINDS.kniv), text: `${fmt(n(KINDS.kniv))} brott mot knivlagen.` },
    );
  } else if (purpose === 'kommun') {
    points.push(
      { n: n(KINDS.offentlig), text: `${fmt(n(KINDS.offentlig))} skadegörelser mot kommun, stat eller kollektivtrafik.` },
      { n: sum(rows, (r) => r.category === 'Våld'), text: `${fmt(sum(rows, (r) => r.category === 'Våld'))} anmälningar om våld, och ${fmt(sum(rows, (r) => r.category === 'Hot och ofredande'))} om hot och ofredande.` },
      { n: sum(rows, (r) => r.category === 'Narkotika'), text: `${fmt(sum(rows, (r) => r.category === 'Narkotika'))} narkotikabrott. Många upptäcks av Polisen själv, så siffran följer också hur mycket Polisen arbetar.` },
      { n: n(KINDS.skjutvapen), text: `${fmt(n(KINDS.skjutvapen))} brott med skjutvapen eller grovt vapenbrott.` },
    );
  }
  const texts = points.filter((p) => p.n > 0).map((p) => p.text);
  for (const g of rising.slice(0, 2)) texts.unshift(`${g.category} ökade med ${g.p} procent mot perioden innan.`);
  return texts;
}

function weekChart(rows: DetailRow[], from: string, to: string): string {
  const weeks = weeklyTotals(rows);
  if (weeks.length < 2) return '';
  // A week the period only partly covers is drawn lighter, so it does not read as a fall
  const daysIn = (monday: string) => {
    const start = Date.parse(`${monday}T12:00:00Z`);
    const first = Math.max(start, Date.parse(`${from}T12:00:00Z`));
    const last = Math.min(start + 6 * 86_400_000, Date.parse(`${to}T12:00:00Z`));
    return Math.round((last - first) / 86_400_000) + 1;
  };
  const partial = weeks.some((x) => daysIn(x.week) < 7);
  const w = 680, h = 150, bottom = 22, top = 16;
  const max = Math.max(...weeks.map((x) => x.reports), 1);
  const step = w / weeks.length, bw = Math.min(56, step - 10);
  const bars = weeks.map((x, i) => {
    const bx = i * step + (step - bw) / 2;
    const ht = Math.max(((h - top - bottom) * x.reports) / max, 4);
    const y = h - bottom - ht;
    const days = daysIn(x.week);
    return `<path d="M${bx},${h - bottom} v${-(ht - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${ht - 4} z" fill="${days < 7 ? '#a9cbf2' : '#257de0'}"/>
      <text x="${bx + bw / 2}" y="${y - 4}" text-anchor="middle" class="v">${fmt(x.reports)}</text>
      <text x="${bx + bw / 2}" y="${h - 6}" text-anchor="middle" class="ax">v. ${shortDay(x.week)}${days < 7 ? ` (${days} d)` : ''}</text>`;
  }).join('');
  return `<h2>Vecka för vecka</h2><p class="sub">Anmälda brott per vecka, efter dagen anmälan registrerades.${partial ? ' Ljusa staplar är veckor som bara delvis ligger i perioden.' : ''}</p><svg viewBox="0 0 ${w} ${h}" width="100%">${bars}</svg>`;
}

const dec = (n: number) => n.toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** "över" or "under" with how much, against Sverige's rate */
const compareWord = (index: number | null) =>
  index === null ? 'jämfört med' : index >= 1.05 ? `${Math.round((index - 1) * 100)} procent över` : index <= 0.95 ? `${Math.round((1 - index) * 100)} procent under` : 'ungefär som';

/** Events per hour of the day, 24 columns */
function hourChart(hours: number[]): string {
  const w = 680, h = 120, bottom = 18, top = 8;
  const max = Math.max(1, ...hours);
  const step = w / 24, bw = step - 4;
  const bars = hours.map((n, i) => {
    const ht = Math.max(((h - top - bottom) * n) / max, n ? 2 : 0);
    return `<rect x="${i * step + 2}" y="${h - bottom - ht}" width="${bw}" height="${ht}" rx="2" fill="${i >= 22 || i < 6 ? '#1b1f24' : '#257de0'}"/>${i % 3 === 0 ? `<text x="${i * step + step / 2}" y="${h - 4}" text-anchor="middle" class="ax">${String(i).padStart(2, '0')}</text>` : ''}`;
  }).join('');
  return `<p class="sub" style="margin-top:10px">Händelser per timme. Mörka staplar är natt.</p><svg viewBox="0 0 ${w} ${h}" width="100%">${bars}</svg>`;
}

/** The whole report as a page to print or save as PDF */
export function buildReportHtml(input: ReportInput): string {
  const purpose = purposeById(input.purpose);
  const focus = input.purpose === 'fritt' ? (input.ownGroups?.length ? input.ownGroups : ALL_GROUPS) : purpose.focus;
  const lead = input.purpose === 'fritt' ? (input.ownPurpose?.trim() || 'Anmälda brott i kommunen.') : purpose.lead;
  const groups = groupDetails(input.rows);
  const before = new Map(groupDetails(input.previous ?? []).map((g) => [g.category, g.reports]));
  const total = sum(input.rows);
  const prevTotal = input.previous ? sum(input.previous) : null;
  const totalChange = change(total, prevTotal);
  const per10k = perTenThousand(total, input.population);
  const focused = focus.map((c) => groups.find((g) => g.category === c) ?? { category: c, reports: 0, crimes: [] });
  const focusTotal = focused.reduce((n, g) => n + g.reports, 0);
  const others = groups.filter((g) => !focus.includes(g.category) && g.category !== 'Övrigt');
  const lists = new Set(input.rows.map((r) => r.list_date)).size;
  const points = input.purpose === 'fritt' ? [] : purposePoints(input.purpose, input.rows, input.previous, focus);
  const period = `${shortDay(input.from)} ${input.from.slice(0, 4)} – ${shortDay(input.to)} ${input.to.slice(0, 4)}`;
  const top3 = focused.filter((g) => g.reports > 0).sort((a, b) => b.reports - a.reports).slice(0, 3);
  const areaFocus = focus.length === ALL_GROUPS.length ? [] : focus;
  const allAreas = summarizeAreas(input.areas ?? [], areaFocus, input.areaNames, 1);
  const areas = summarizeAreas(input.areas ?? [], areaFocus, input.areaNames).slice(0, 10);
  const maxArea = Math.max(1, ...areas.map((a) => a.focus));
  const areaRows = areas.map((a) => `<tr><td>${esc(a.name)}</td><td class="bar"><span style="width:${Math.round((a.focus / maxArea) * 100)}%"></span></td><td class="me">${fmt(a.focus)}</td><td>${fmt(a.total)}</td><td class="l">${esc(a.top || '–')}</td></tr>`).join('');
  const gathered = concentration(allAreas);
  const rising = input.previousAreas?.length ? risingAreas(allAreas, summarizeAreas(input.previousAreas, areaFocus, input.areaNames, 1)) : [];
  const delays = input.delays?.length ? delaysFor(input.purpose, input.delays).slice(0, 6) : [];
  const late = input.delays?.length ? lateShare(input.delays) : null;
  const found = policeFound(input.rows);
  const foundShare = total ? Math.round((found / total) * 100) : 0;
  const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} och ${xs[xs.length - 1]}`);
  const compared = input.stats?.length ? compareKommun(input.stats, input.kommun, focus.filter((g) => g !== 'Övrigt')) : null;
  const odd = compared ? standOut(compared) : { above: [], below: [] };
  const events = input.events?.length ? eventsIn(input.kommun, input.events) : [];
  const timing = eventTiming(events);
  const notable = notableEvents(events);
  const kinds = eventKinds(events);
  const hh = (h: number) => String(h % 24).padStart(2, '0');
  const times = (x: number | null) => (x === null ? '–' : `${x.toLocaleString('sv-SE')} ×`);
  const inFocusWord = areaFocus.length ? 'brotten i fokus' : 'brotten';
  // The three most hit areas, and what is clearly more common in each than in the rest of the kommun
  const hotspots: Hotspot[] = input.areas?.length ? [...allAreas].sort((a, b) => b.focus - a.focus).slice(0, 3).flatMap((a) => {
    const p = areaProfile(input.areas!, a.id, input.areaNames);
    return p && p.total >= 20 ? [{ name: p.name, total: p.total, groups: p.groups, more: p.groups.filter((g) => g.standing === 'vanligare') }] : [];
  }) : [];

  // What the new data says goes first among the points: where to act, what rises, what is found late
  const advice = delays.filter((d) => d.advice && d.share >= 30);
  if (input.purpose !== 'fritt') {
    points.unshift(
      ...(gathered ? [`${gathered.share} procent av ${inFocusWord} skedde i ${gathered.top} av kommunens ${gathered.areas} områden, främst ${list(gathered.names)}. Insatser där når en stor del av problemet.`] : []),
      ...rising.slice(0, 2).map((a) => `${a.name} ökade från ${fmt(a.before)} till ${fmt(a.now)} brott i fokus mot perioden innan.`),
      ...advice.slice(0, 2).map((d) => `${d.share} procent av ${lower(d.label)} anmäldes mer än en vecka efter brottet. ${d.advice}`),
      ...odd.above.slice(0, 3).map((g) => `${g.category}: ${g.index!.toLocaleString('sv-SE')} gånger så många anmälningar per invånare som i riket.`),
      ...(timing && input.purpose === 'sakerhet' ? [`Polisens händelser i ${input.kommun} skedde oftast mellan kl ${hh(timing.busiest.from)} och ${hh(timing.busiest.from + 6)} (${timing.busiest.share} procent). Lägg ronder och bevakning där.`] : []),
    );
  }

  const measures = reportMeasures({
    purpose: input.purpose, kommun: input.kommun, focusWord: inFocusWord, rows: input.rows, gathered, rising, above: odd.above,
    delays, timing, notable: notable.length, hotspots,
  });

  const summary = [
    `${fmt(total)} brott anmäldes i ${input.kommun} under perioden${per10k !== null ? `, ${per10k.toLocaleString('sv-SE')} per 10 000 invånare` : ''}.`,
    totalChange !== null ? (Math.abs(totalChange) < 5 ? 'Det är ungefär lika många som perioden innan.' : `Det är ${Math.abs(totalChange)} procent ${totalChange > 0 ? 'fler' : 'färre'} än perioden innan.`) : '',
    focusTotal ? `${fmt(focusTotal)} av dem hör till de typer rapporten fokuserar på. Störst var ${list(top3.map((g) => lower(g.category)))}.` : '',
    compared ? `Räknat per invånare ligger ${input.kommun} på plats ${compared.rank} av ${compared.ranked} kommuner, där plats 1 har flest anmälda brott. Det är ${compareWord(compared.total.index)} riket.` : '',
    gathered ? `${gathered.share} procent av ${inFocusWord} skedde i de ${gathered.top} mest drabbade av ${gathered.areas} områden.` : '',
    input.purpose !== 'fastighet' && foundShare >= 5 ? `${fmt(found)} brott (${foundShare} procent) är sådana som oftast upptäcks av Polisen själv, som narkotika, rattfylleri och vapenbrott. De ökar när Polisen arbetar mer och säger mindre om tryggheten.` : '',
  ].filter(Boolean);

  // Without a period before, the tables have no columns to compare in
  const groupHead = input.previous ? '<tr><th>Typ</th><th>Perioden</th><th>Innan</th><th>Förändring</th></tr>' : '<tr><th>Typ</th><th>Perioden</th></tr>';
  const groupRow = (g: { category: string; reports: number }) => {
    if (!input.previous) return `<tr><td>${esc(g.category)}</td><td class="me">${fmt(g.reports)}</td></tr>`;
    const b = before.get(g.category) ?? 0;
    return `<tr><td>${esc(g.category)}</td><td class="me">${fmt(g.reports)}</td><td>${fmt(b)}</td><td>${signed(change(g.reports, b)) || '–'}</td></tr>`;
  };
  const crimeRows = focused.filter((g) => g.reports > 0).map((g) => `
    <div class="block"><h3>${esc(g.category)} <span class="muted">${fmt(g.reports)}</span></h3>
    <ul class="list">${g.crimes.slice(0, 6).map((c) => `<li><span>${esc(c.crime.replace(/^\d{3,5}\s+/, ''))}</span><b>${fmt(c.reports)}</b></li>`).join('')}</ul></div>`).join('');

  return `<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><title>${esc(`Lägesrapport ${input.kommun} ${period}`)}</title>
<style>
  @page { size: A4; margin: 16mm 15mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1b1f24; font-size: 10.5pt; line-height: 1.45; margin: 0 auto; max-width: 780px; padding: 24px; background: #fff; }
  @media print { body { padding: 0; } .noprint { display: none; } }
  h1 { font-size: 24pt; margin: 0; letter-spacing: -0.02em; }
  h2 { font-size: 13pt; margin: 22px 0 4px; }
  h3 { font-size: 10.5pt; margin: 12px 0 4px; }
  .sub, .muted { color: #5f6670; font-size: 9.5pt; font-weight: 400; }
  .sub { margin: 0 0 10px; }
  .brand { display: flex; justify-content: space-between; border-bottom: 3px solid #1b1f24; padding-bottom: 10px; margin-bottom: 16px; font-size: 9pt; color: #5f6670; }
  .brand b { color: #1b1f24; font-size: 11pt; letter-spacing: 0.02em; }
  .lead { color: #5f6670; font-size: 11pt; margin: 6px 0 0; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin: 16px 0 8px; }
  .tile { border: 1px solid #e7e9ec; border-radius: 8px; padding: 10px 12px; }
  .tile .n { font-size: 19pt; font-weight: 700; }
  .tile .t { color: #5f6670; font-size: 8.5pt; }
  .box { background: #f5f7fa; border-radius: 8px; padding: 12px 16px; margin: 12px 0; }
  .box p, .box li { margin: 0 0 4px; }
  .box ul { margin: 0; padding-left: 18px; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th { text-align: right; color: #5f6670; font-weight: 600; border-bottom: 1px solid #1b1f24; padding: 5px 6px; }
  th:first-child, td:first-child, th.l, td.l { text-align: left; }
  td { text-align: right; padding: 5px 6px; border-bottom: 1px solid #e7e9ec; font-variant-numeric: tabular-nums; }
  td.me { font-weight: 700; }
  td.bar { width: 28%; }
  td.bar span { display: block; height: 8px; border-radius: 4px; background: #257de0; min-width: 2px; }
  .pct { display: inline-block; min-width: 42px; font-weight: 700; }
  .list { list-style: none; margin: 0; padding: 0; font-size: 9.5pt; }
  .list li { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; border-bottom: 1px solid #e7e9ec; }
  .cols { columns: 2; column-gap: 24px; }
  .block { break-inside: avoid; }
  svg text { font-family: inherit; }
  svg .ax { font-size: 9px; fill: #5f6670; }
  svg .v { font-size: 10px; font-weight: 600; fill: #1b1f24; }
  .note { color: #5f6670; font-size: 8.5pt; }
  .measure { break-inside: avoid; border: 1px solid #e7e9ec; border-left: 4px solid #257de0; border-radius: 8px; padding: 10px 14px; margin: 0 0 10px; }
  .measure h3 { margin: 0 0 4px; font-size: 11pt; display: flex; align-items: center; gap: 8px; }
  .measure .num { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: #257de0; color: #fff; font-size: 9pt; }
  .measure .why { margin: 0 0 6px; color: #3a4048; }
  .measure ul { margin: 0 0 6px; padding-left: 18px; }
  .measure li { margin: 0 0 3px; }
  .measure .who { margin: 0; font-size: 9pt; color: #5f6670; }
  .print { position: fixed; top: 12px; right: 12px; padding: 8px 14px; border-radius: 6px; border: 0; background: #1b1f24; color: #fff; font-size: 13px; cursor: pointer; }
</style></head><body>
<button class="print noprint" onclick="window.print()">Spara som PDF</button>
<div class="brand"><b>CRIMEALERT · LÄGESRAPPORT</b><span>${input.receiver?.trim() ? `Till ${esc(input.receiver.trim())}` : esc(purpose.label)}</span></div>
<h1>${esc(input.kommun)}, ${esc(period)}</h1>
<p class="lead">${esc(lead)}</p>
<div class="tiles">
  <div class="tile"><div class="n">${fmt(total)}</div><div class="t">anmälda brott</div></div>
  <div class="tile"><div class="n">${per10k !== null ? per10k.toLocaleString('sv-SE') : '–'}</div><div class="t">per 10 000 invånare${compared ? `, plats ${compared.rank} av ${compared.ranked} (1 = flest)` : ''}</div></div>
  ${input.previous || late === null
    ? `<div class="tile"><div class="n">${totalChange !== null ? signed(totalChange) : '–'}</div><div class="t">mot perioden innan</div></div>`
    : `<div class="tile"><div class="n">${late} %</div><div class="t">anmäldes mer än en vecka efter brottet</div></div>`}
  ${gathered ? `<div class="tile"><div class="n">${gathered.share} %</div><div class="t">av ${esc(inFocusWord)} i ${gathered.top} av ${gathered.areas} områden</div></div>` : ''}
</div>
<div class="box">${summary.map((s) => `<p>${esc(s)}</p>`).join('')}</div>
${points.length ? `<h2>${esc(purpose.pointsTitle)}</h2><div class="box"><ul>${points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
${measures.length ? `<h2>Förslag på åtgärder</h2><p class="sub">Utgår från mönstren i siffrorna, de tydligaste först. Arbetssätten är kända inom brottsförebyggande arbete. Se dem som underlag för samtal med Polisen och andra, inte som en garanti.</p>
${measures.map((m, i) => `<div class="measure"><h3><span class="num">${i + 1}</span>${esc(m.title)}</h3><p class="why">${esc(m.why)}</p><ul>${m.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="who"><b>Vem:</b> ${esc(m.who)}</p></div>`).join('')}` : ''}
<div class="block"><h2>I fokus</h2><p class="sub">Antal anmälda brott${input.previous ? ', jämfört med perioden innan' : ''}.</p>
<table>${groupHead}${focused.map(groupRow).join('')}</table></div>
${compared ? `<div class="block"><h2>Jämfört med andra</h2><p class="sub">Anmälda brott per 10 000 invånare under perioden. Liknande kommuner är de tre närmast i folkmängd: ${esc(list(compared.similar))}.${compared.lan ? ` Länet är ${esc(compared.lan)} utom ${esc(input.kommun)}.` : ''}</p>
<table><tr><th>Typ</th><th>${esc(input.kommun)}</th><th>Liknande</th>${compared.lan ? '<th>Länet</th>' : ''}<th>Riket</th><th>Mot riket</th></tr>${[compared.total, ...compared.groups].map((g) => `<tr><td>${g.category === null ? '<b>Alla brott</b>' : esc(g.category)}</td><td class="me">${dec(g.here)}</td><td>${g.similar === null ? '–' : dec(g.similar)}</td>${compared.lan ? `<td>${g.lan === null ? '–' : dec(g.lan)}</td>` : ''}<td>${dec(g.riket)}</td><td>${g.reports >= 20 ? times(g.index) : '–'}</td></tr>`).join('')}</table>
${odd.above.length || odd.below.length ? `<p class="note">${odd.above.length ? `Klart högre än riket: ${esc(list(odd.above.map((g) => `${lower(g.category!)} (${times(g.index)})`)))}. ` : ''}${odd.below.length ? `Klart lägre: ${esc(list(odd.below.map((g) => `${lower(g.category!)} (${times(g.index)})`)))}.` : ''} "Mot riket" visas bara med minst 20 anmälningar.</p>` : ''}</div>` : ''}
<div class="block">${weekChart(input.rows, input.from, input.to)}</div>
${events.length ? `<div class="block"><h2>Polisens händelser</h2><p class="sub">Ett urval som Polisen skriver om på polisen.se, ofta med klockslag. De räknas inte ihop med de anmälda brotten ovan.</p>
<div class="box"><p>${fmt(events.length)} händelser i ${esc(input.kommun)} under perioden. Vanligast var ${esc(list(kinds.slice(0, 3).map((k) => `${lower(k.category)} (${fmt(k.count)})`)))}.</p>
${timing ? `<p>Flest skedde mellan kl ${hh(timing.busiest.from)} och ${hh(timing.busiest.from + 6)} (${timing.busiest.share} procent). ${timing.night} procent skedde på natten (22 till 06) och ${timing.weekend} procent på helger. Flest på ${WEEKDAYS[timing.busiestWeekday]}.</p>` : ''}</div>
${timing ? hourChart(timing.hours) : ''}</div>` : ''}
${notable.length ? `<div class="block"><h2>Allvarliga händelser</h2><p class="sub">Skottlossningar, explosioner, mord, rån och liknande som Polisen rapporterade, de senaste först.</p>
<table>${notable.map((e) => `<tr><td class="l" style="width:22%">${esc(shortDay(e.happened))}${e.has_time ? ` kl ${esc(e.happened.slice(11, 16))}` : ''}</td><td class="l">${esc(e.title.replace(/^\d{1,2} [a-zåäö]+ \d{1,2}[.:]\d{2},\s*/i, ''))}</td></tr>`).join('')}</table></div>` : ''}
<h2>Vanligaste brotten i fokus</h2><div class="cols">${crimeRows || '<p class="note">Inga anmälda brott i de här typerna.</p>'}</div>
${areas.length ? `<div class="block"><h2>Var brotten sker</h2><p class="sub">${gathered ? `${gathered.share} procent av ${esc(inFocusWord)} skedde i de ${gathered.top} mest drabbade av kommunens ${gathered.areas} områden. ` : ''}Här är de ${areas.length} områdena med flest. Områdena är SCB:s statistikområden (RegSO), ungefär stadsdelar eller delar av orter. Områden med färre än 5 brott visas inte.</p>
<table><tr><th>Område</th><th></th><th>${areaFocus.length ? 'I fokus' : 'Brott'}</th><th>Alla brott</th><th class="l">Vanligast</th></tr>${areaRows}</table></div>` : ''}
${hotspots.length ? `<h2>De mest drabbade områdena</h2><p class="sub">Alla brott i varje område jämfört med resten av kommunen. Grupper som är klart vanligare här är markerade.</p>
<div class="cols">${hotspots.map((h) => `<div class="block"><h3>${esc(h.name)} <span class="muted">${fmt(h.total)} brott</span></h3><ul class="list">${h.groups.filter((g) => g.category !== 'Övrigt').slice(0, 6).map((g) => `<li><span>${g.standing === 'vanligare' ? `<b>${esc(g.category)}</b>` : esc(g.category)}</span><span>${g.share} % <span class="muted">(${g.restShare} %)</span></span></li>`).join('')}</ul></div>`).join('')}</div><p class="note">Andel av områdets brott. Inom parentes: andelen i resten av kommunen. Fetstil betyder klart vanligare här, mer än vad slumpen ger.</p>` : ''}
${rising.length ? `<div class="block"><h2>Områden som ökar</h2><p class="sub">Områden med minst 10 brott${areaFocus.length ? ' i fokus' : ''} och klart fler än perioden innan.</p>
<table><tr><th>Område</th><th>Perioden</th><th>Innan</th><th>Förändring</th></tr>${rising.map((a) => `<tr><td>${esc(a.name)}</td><td class="me">${fmt(a.now)}</td><td>${fmt(a.before)}</td><td>${a.change === null ? 'nytt' : signed(a.change)}</td></tr>`).join('')}</table></div>` : ''}
${delays.length ? `<div class="block"><h2>Hur sent brotten anmäls</h2><p class="sub">Andel som anmäldes mer än en vecka efter brottsdagen.${late !== null ? ` För alla brott i kommunen var det ${late} procent.` : ''} Brott som anmäls sent har ofta upptäckts sent.</p>
<table><tr><th>Typ av brott</th><th></th><th>Anmälda sent</th><th>Med brottsdag</th></tr>${delays.map((d) => `<tr><td>${esc(d.label)}</td><td class="bar"><span style="width:${d.share}%"></span></td><td class="me">${d.share} %</td><td>${fmt(d.dated)}</td></tr>`).join('')}</table></div>` : ''}
${others.length ? `<div class="block"><h2>Övriga brott</h2><table>${groupHead}${others.map(groupRow).join('')}</table></div>` : ''}
<div class="block"><h2>Om underlaget</h2><div class="note">
<p>Rapporten bygger på Polisens listor över alla anmälda brott, ${lists} dagar under perioden. Brotten räknas efter dagen anmälan registrerades. Ett brott kan ha begåtts tidigare än det anmäldes.${late !== null ? ` I ${esc(input.kommun)} anmäldes ${late} procent av brotten mer än en vecka efter brottsdagen.` : ''}</p>
${areas.length ? '<p>Områdena bygger på Polisens uppgift om var brottet skedde, på SCB:s minsta nivå (DeSO), sammanslagen till SCB:s statistikområden (RegSO). Polisen lämnar inte ut adresser.</p>' : ''}
<p>Siffrorna gäller anmälda brott. Alla brott anmäls inte, och en anmälan betyder inte att brottet är bevisat. Förändring i procent visas bara när det finns minst ${MIN_COMPARE} brott att jämföra.${input.previous ? '' : ' Det finns inga listor för perioden innan att jämföra med.'}</p>
<p>Framtagen ${esc(input.made ?? '')} av CrimeAlert.</p></div></div>
</body></html>`;
}
