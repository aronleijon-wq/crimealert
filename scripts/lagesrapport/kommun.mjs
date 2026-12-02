// Kommunrapport as a PDF: trygghet per stadsdel, the kommun against kommuner of its size, and
// what the kommun's trygghetsarbete can start from. From the JSON that sql.mjs's query gives.
//   node scripts/lagesrapport/kommun.mjs rapport.json kommunrapport.pdf
// Writes kommunrapport.html next to the PDF too, to look at in a browser.
import { writeFileSync } from 'node:fs';
import {
  DAYS, DAYS_SHORT, POPULATION_YEAR, SWEDEN, daysIn, districtFinder, districtsOf, esc, fmt, fmt1, isoWeek, list, lower,
  mainKind, monthLong, monthName, pct, per100k, pop, printPdf, readReport, regionOf, signed,
} from './shared.mjs';

const [input, output = 'kommunrapport.pdf'] = process.argv.slice(2);
if (!input) {
  console.error('Användning: node scripts/lagesrapport/kommun.mjs rapport.json kommunrapport.pdf');
  process.exit(1);
}
const data = readReport(input);
const K = data.kommun;
const M = data.month;
const P = data.prev;
const PEERS = data.compare ?? [];
const scale = daysIn(M) / daysIn(P);
const num = (r) => Number(r.n);
const sum = (rows) => rows.reduce((a, r) => a + num(r), 0);

// ---- Groups for trygghet ----
// Polisen's kinds as a trygghetssamordnare sorts them. Traffic and the rest are counted in the
// totals but get no column of their own.
const GROUPS = [
  { id: 'vald', label: 'Våld och hot', short: 'Våld/hot', match: /misshandel|^rån|olaga hot|bråk|skottlossning|mord|dråp|våldtäkt|knivlagen|vapenlagen|detonation|sprängning|ofredande/i },
  { id: 'stold', label: 'Stöld och inbrott', short: 'Stöld/inbrott', match: /stöld|inbrott|tillgrepp|snatteri/i },
  { id: 'skadegorelse', label: 'Skadegörelse', short: 'Skadegörelse', match: /skadegörelse|klotter/i },
  { id: 'narkotika', label: 'Narkotika', short: 'Narkotika', match: /narkotika/i },
  { id: 'brand', label: 'Bränder', short: 'Brand', match: /brand/i },
];
const COMPARE = [
  ...GROUPS,
  { id: 'rattfylleri', label: 'Rattfylleri', match: /rattfylleri/i },
  { id: 'trafik', label: 'Trafikolyckor', match: /trafikolycka/i },
];
const groupOf = (cat) => GROUPS.find((g) => g.match.test(cat))?.id ?? null;
const groupById = (id) => COMPARE.find((g) => g.id === id);
const isNight = (h) => h >= 18 || h < 6;

/** What the kommun can do, and who needs to be in it, for each group (Brå's and SKR's usual measures) */
const ACTIONS = {
  vald: {
    do: [
      'Trygghetsvandring med boende kvällstid. Åtgärda belysning och skymd sikt där det händer.',
      'Fältassistenter och öppen fritidsverksamhet de kvällar och på de platser där det händer.',
      'Samverkan mellan skola, socialtjänst, polis och fritid (SSPF) kring unga i riskzon.',
    ],
    who: 'Polisen, socialtjänsten, skolan, fritid och fastighetsägare',
  },
  stold: {
    do: [
      'Samverkan med handlare och fastighetsägare, till exempel Grannsamverkan och Butikssamverkan.',
      'Säkra cykelparkeringar och belysta parkeringar.',
      'Råd om inbrottsskydd till boende inför helger och lov.',
    ],
    who: 'Handlare, fastighetsägare, bostadsbolag och polisen',
  },
  skadegorelse: {
    do: [
      'Sanera klotter och laga skadegörelse snabbt, helst inom ett dygn.',
      'Gå igenom platserna som återkommer med fastighetsägare och kollektivtrafiken.',
      'Bevakning eller väktare nattetid där det sker gång på gång.',
    ],
    who: 'Gatukontoret, bostadsbolag, fastighetsägare och kollektivtrafiken',
  },
  narkotika: {
    do: [
      'Kartlägg platser för öppen försäljning tillsammans med polisen.',
      'Förebyggande arbete i skolan och stöd till unga via socialtjänsten.',
      'Ändra miljön: belysning, röjning av buskage och fler människor i rörelse.',
    ],
    who: 'Polisen, socialtjänsten, skolan och fritid',
  },
  brand: {
    do: [
      'Gå igenom bränderna med räddningstjänsten: platser, tider och mönster.',
      'Flytta containrar och sopkärl från fasader, och ta bort annat som lätt brinner.',
      'Samverka med skolan där bränder i eller nära skolor återkommer.',
    ],
    who: 'Räddningstjänsten, skolan, fastighetsägare och polisen',
  },
};

// ---- The kommun, this month and the one before ----
const months = data.months ?? [];
const count = (kommun, m, group) => sum(months.filter((r) => r.kommun === kommun && r.m === m && (!group || groupById(group).match.test(r.cat))));
const countRiket = (m, group) => sum((data.riket ?? []).filter((r) => r.m === m && (!group || groupById(group).match.test(r.cat))));
const total = count(K, M);
const totalPrev = count(K, P);
const change = pct(total, totalPrev * scale);

const byKind = new Map();
for (const r of months.filter((r) => r.kommun === K)) {
  const kind = mainKind(r.cat);
  const c = byKind.get(kind) ?? { kind, now: 0, before: 0 };
  if (r.m === M) c.now += num(r);
  if (r.m === P) c.before += num(r);
  byKind.set(kind, c);
}
const kinds = [...byKind.values()].sort((a, b) => b.now - a.now);
const risers = kinds
  .filter((c) => c.now >= 4 && c.now - c.before * scale >= 3)
  .sort((a, b) => b.now - b.before * scale - (a.now - a.before * scale))
  .slice(0, 2);

// ---- Stadsdelar ----
const districtOf = districtFinder(districtsOf(K));
const areaMap = new Map();
let placedNow = 0;
for (const r of data.points ?? []) {
  const name = districtOf(Number(r.lat), Number(r.lng));
  if (r.m === M) placedNow += num(r);
  if (!name) continue;
  const a = areaMap.get(name) ?? { name, now: 0, before: 0, night: 0, groups: {}, groupsBefore: {}, nightGroups: {}, kinds: new Map() };
  const g = groupOf(r.cat);
  if (r.m === M) {
    a.now += num(r);
    if (r.h != null && isNight(Number(r.h))) a.night += num(r);
    a.kinds.set(mainKind(r.cat), (a.kinds.get(mainKind(r.cat)) ?? 0) + num(r));
    if (g) {
      a.groups[g] = (a.groups[g] ?? 0) + num(r);
      if (r.h != null && isNight(Number(r.h))) a.nightGroups[g] = (a.nightGroups[g] ?? 0) + num(r);
    }
  }
  if (r.m === P) {
    a.before += num(r);
    if (g) a.groupsBefore[g] = (a.groupsBefore[g] ?? 0) + num(r);
  }
  areaMap.set(name, a);
}
const inAreas = [...areaMap.values()].reduce((s, a) => s + a.now, 0);
const hasHour = (data.points ?? []).some((r) => r.h != null);
const areas = [...areaMap.values()]
  .filter((a) => a.now + a.before >= 2)
  .sort((a, b) => b.now + b.before - a.now - a.before || b.now - a.now || a.name.localeCompare(b.name, 'sv'))
  .slice(0, 12);
const topKind = (a) => [...a.kinds.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'sv'))[0]?.[0] ?? '–';
const areaRisers = [...areaMap.values()]
  .filter((a) => a.now >= 3 && a.now - a.before * scale >= 2)
  .sort((a, b) => (b.now - b.before * scale) - (a.now - a.before * scale))
  .slice(0, 3);

// ---- Clock ----
const hasClock = data.timeFromTitle === true;
const clock = Array.from({ length: 7 }, () => Array(24).fill(0));
for (const r of data.clock ?? []) clock[r.d - 1][r.h] += num(r);
const byDay = clock.map((row) => row.reduce((a, b) => a + b, 0));
const byHour = Array.from({ length: 24 }, (_, h) => clock.reduce((a, row) => a + row[h], 0));
const clockTotal = byDay.reduce((a, b) => a + b, 0);
const nightShare = clockTotal ? Math.round((byHour.filter((_, h) => isNight(h)).reduce((a, b) => a + b, 0) / clockTotal) * 100) : null;
let peak = { from: 0, n: -1 };
for (let h = 0; h < 24; h += 1) {
  const n = [0, 1, 2, 3].reduce((a, i) => a + byHour[(h + i) % 24], 0);
  if (n > peak.n) peak = { from: h, n };
}
const topDays = byDay.map((n, i) => ({ n, i })).sort((a, b) => b.n - a.n).slice(0, 2).sort((a, b) => a.i - b.i);
const dayList = list(topDays.map((d) => `${DAYS[d.i]}ar`));
const peakText = `kl. ${String(peak.from).padStart(2, '0')}–${String((peak.from + 4) % 24).padStart(2, '0')}`;

// ---- Like kommuner ----
const FEW = 3;
const places = [K, ...PEERS];
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const compareRows = [null, ...COMPARE.map((g) => g.id)].map((id) => {
  const cells = places.map((k) => ({ k, n: count(k, M, id), rate: per100k(count(k, M, id), pop(k)) }));
  const peerAvg = avg(cells.slice(1).map((c) => c.rate));
  const rank = 1 + cells.slice(1).filter((c) => c.rate > cells[0].rate).length;
  return { id, label: id ? groupById(id).label : 'Alla händelser', cells, peerAvg, rank, sweden: per100k(countRiket(M, id), SWEDEN) };
});
const allRow = compareRows[0];
const rate = allRow.cells[0].rate;
const aboveLike = compareRows.slice(1)
  .filter((r) => r.cells[0].n >= FEW && r.peerAvg > 0 && r.cells[0].rate >= r.peerAvg * 1.25)
  .sort((a, b) => b.cells[0].rate / b.peerAvg - a.cells[0].rate / a.peerAvg);
const belowLike = compareRows.slice(1)
  .filter((r) => r.peerAvg > 0 && r.cells[0].rate <= r.peerAvg * 0.8 && r.cells.slice(1).reduce((s, c) => s + c.n, 0) >= FEW * 2);

// Weekly events per 100 000: the kommun against the average of the like kommuner
const weekKeys = [...new Set((data.weeks ?? []).map((r) => r.w))].sort();
const monthEnd = Date.UTC(Number(M.slice(0, 4)), Number(M.slice(5, 7)), 1);
const fullWeeks = weekKeys.filter((w) => Date.parse(`${w}T00:00:00Z`) + 7 * 86400000 <= monthEnd);
const weekRate = (k, w) => per100k(sum((data.weeks ?? []).filter((r) => r.kommun === k && r.w === w)), pop(k));
const weekSeries = fullWeeks.map((w) => ({ w, me: weekRate(K, w), like: avg(PEERS.map((k) => weekRate(k, w))) }));

// ---- Focus areas for the trygghetsarbete ----
// Up to two districts where one group keeps coming back (at least FEW events over both months, one
// of them this month), then the groups where the whole kommun is furthest above like kommuner
const focus = [];
const pairs = [];
for (const a of areaMap.values()) {
  for (const g of GROUPS) {
    const n = a.groups[g.id] ?? 0;
    const before = a.groupsBefore[g.id] ?? 0;
    if (n >= 1 && n + before >= FEW) pairs.push({ where: a.name, group: g.id, n, before, night: a.nightGroups[g.id] ?? 0 });
  }
}
for (const p of pairs.sort((x, y) => y.n + y.before - x.n - x.before || y.n - x.n || x.where.localeCompare(y.where, 'sv'))) {
  if (focus.length >= 2) break;
  if (!focus.some((f) => f.where === p.where)) focus.push(p);
}
const kommunGroups = [
  ...aboveLike.map((r) => r.id).filter((id) => ACTIONS[id]),
  ...GROUPS.map((g) => g.id).sort((a, b) => count(K, M, b) - count(K, M, a)),
];
for (const g of kommunGroups) {
  if (focus.length >= 3) break;
  if (focus.some((f) => f.group === g) || count(K, M, g) < FEW) continue;
  focus.push({ where: `Hela ${K}`, group: g, n: count(K, M, g), before: count(K, P, g), night: null });
}
/** High when the group is rising here or well above like kommuner */
const priority = (f) => {
  const cmp = compareRows.find((r) => r.id === f.group);
  const above = cmp && cmp.peerAvg > 0 && cmp.cells[0].n >= FEW && cmp.cells[0].rate >= cmp.peerAvg * 1.25;
  return (f.n >= FEW && f.n > f.before * scale) || above ? 'HÖG' : 'MEDEL';
};
const focusFacts = (f) => {
  const label = lower(groupById(f.group).label);
  const parts = [`${fmt(f.n)} händelser med ${label} i ${monthName(M)}, mot ${fmt(f.before)} i ${monthName(P)}.`];
  if (f.night != null && hasHour && f.n) parts.push(`${fmt(f.night)} av dem kväll eller natt.`);
  const cmp = compareRows.find((r) => r.id === f.group);
  if (cmp && cmp.peerAvg > 0 && cmp.cells[0].n >= FEW) {
    const ratio = cmp.cells[0].rate / cmp.peerAvg;
    parts.push(ratio >= 1.25 ? `I hela kommunen ${fmt1(ratio)} gånger snittet för liknande kommuner.`
      : ratio <= 0.8 ? 'I hela kommunen under snittet för liknande kommuner.' : 'I hela kommunen ungefär som liknande kommuner.');
  }
  return parts.join(' ');
};

// ---- Sentences ----
const rankText = (r) => (r === 1 ? 'flest' : r === places.length ? 'minst' : `${['', '', 'näst', 'tredje', 'fjärde'][r] ?? `${r}:e`} flest`);
const findings = [
  change === null ? `Polisen rapporterade ${fmt(total)} händelser i ${K} i ${monthName(M)}.`
    : `Polisen rapporterade ${fmt(total)} händelser i ${K} i ${monthName(M)}, ${Math.abs(change) < 5 ? `ungefär lika många som i ${monthName(P)}` : `${Math.abs(change)} procent ${change > 0 ? 'fler' : 'färre'} per dag än i ${monthName(P)}`}.`,
  areas[0] ? `${areas[0].name} hade flest händelser med känd plats, ${fmt(areas[0].now)} stycken. Vanligast där: ${lower(topKind(areas[0]))}.` : '',
  areaRisers[0] ? `Störst ökning: ${list(areaRisers.slice(0, 2).map((a) => `${a.name} (från ${fmt(a.before)} till ${fmt(a.now)})`))}.` : '',
  PEERS.length ? `Per invånare hade ${K} ${rankText(allRow.rank)} händelser av de ${places.length} jämförda kommunerna: ${fmt(rate)} per 100 000 invånare, mot ${fmt(allRow.peerAvg)} i snitt för liknande kommuner.` : '',
  aboveLike[0] ? `Mest över liknande kommuner: ${list(aboveLike.slice(0, 2).map((r) => `${lower(r.label)} (${fmt1(r.cells[0].rate / r.peerAvg)} gånger snittet)`))}.` : '',
  hasClock && nightShare !== null ? `${nightShare} procent av händelserna skedde kväll eller natt (kl. 18–06). Flest på ${dayList}, och ${peakText} var tiden med flest händelser.` : '',
  risers.length ? `Ökade mest i hela kommunen: ${list(risers.map((c) => `${lower(c.kind)} (${fmt(c.now)}, mot ${fmt(c.before)})`))}.` : '',
].filter(Boolean);

// ---- Charts (inline SVG) ----
const C = { ink: '#1b1f24', muted: '#5f6670', faint: '#9aa1ab', grid: '#e7e9ec', now: '#257de0', before: '#c3c8cf', like: '#8a919b', hi: '#fde7dc', lo: '#e3f0fb', accent: '#c2410c' };

function areaChart(rows) {
  const w = 680, rowH = 21, labelW = 150, numW = 70;
  const max = Math.max(...rows.map((r) => Math.max(r.now, r.before * scale)), 1);
  const barW = w - labelW - numW;
  const body = rows.map((r, i) => {
    const y = i * rowH;
    const len = (barW * r.now) / max;
    const prevX = labelW + (barW * r.before * scale) / max;
    return `<text x="0" y="${y + 14}" class="lbl">${esc(r.name)}</text>
      <rect x="${labelW}" y="${y + 4}" width="${Math.max(len, 2)}" height="12" rx="3" fill="${C.now}"/>
      <line x1="${prevX}" x2="${prevX}" y1="${y + 1}" y2="${y + 19}" stroke="${C.ink}" stroke-width="2"/>
      <text x="${w - numW + 10}" y="${y + 14}" class="v">${fmt(r.now)}</text>
      <text x="${w}" y="${y + 14}" text-anchor="end" class="ax">${fmt(r.before)} i ${monthName(P).slice(0, 3)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${Math.max(rows.length, 1) * rowH}" width="100%">${body}</svg>`;
}

function weekChart(rows) {
  const w = 680, h = 170, left = 36, bottom = 24, top = 14, right = 10;
  const max = Math.max(...rows.flatMap((r) => [r.me, r.like]), 1) * 1.1;
  const step = rows.length > 1 ? (w - left - right) / (rows.length - 1) : 0;
  const x = (i) => left + i * step;
  const y = (v) => top + (h - top - bottom) * (1 - v / max);
  const line = (key) => rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[key]).toFixed(1)}`).join(' ');
  const ticks = [0, max / 2, max].map((t) => `<line x1="${left}" x2="${w - right}" y1="${y(t)}" y2="${y(t)}" stroke="${C.grid}"/><text x="${left - 6}" y="${y(t) + 3}" text-anchor="end" class="ax">${fmt1(t)}</text>`).join('');
  const labels = rows.map((r, i) => `<text x="${x(i)}" y="${h - 6}" text-anchor="middle" class="ax">v ${isoWeek(r.w)}</text>`).join('');
  const dots = rows.map((r, i) => `<circle cx="${x(i)}" cy="${y(r.me)}" r="3" fill="${C.now}"/>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%">${ticks}${labels}
    <path d="${line('like')}" fill="none" stroke="${C.like}" stroke-width="2" stroke-dasharray="5 4"/>
    <path d="${line('me')}" fill="none" stroke="${C.now}" stroke-width="2.5"/>${dots}</svg>`;
}

function heatmap() {
  const w = 680, left = 40, top = 6, cell = (w - left) / 24, ch = 19;
  const max = Math.max(...clock.flat(), 1);
  const shade = (n) => {
    if (!n) return '#f3f5f7';
    const t = 0.15 + 0.85 * (n / max);
    const mix = (a, b) => Math.round(a + (b - a) * t);
    return `rgb(${mix(222, 12)},${mix(235, 74)},${mix(250, 150)})`;
  };
  const cells = clock.map((row, d) => row.map((n, hr) =>
    `<rect x="${left + hr * cell + 1}" y="${top + d * ch + 1}" width="${cell - 2}" height="${ch - 2}" rx="2" fill="${shade(n)}"/>`).join('')
    + `<text x="${left - 6}" y="${top + d * ch + 13}" text-anchor="end" class="ax">${DAYS_SHORT[d]}</text>`).join('');
  const hours = [0, 3, 6, 9, 12, 15, 18, 21].map((hr) => `<text x="${left + hr * cell + cell / 2}" y="${top + 7 * ch + 14}" text-anchor="middle" class="ax">${String(hr).padStart(2, '0')}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${top + 7 * ch + 20}" width="100%">${cells}${hours}</svg>`;
}

const key = (color, text, kind = 'box') => `<span class="key">${kind === 'line'
  ? `<svg width="10" height="14"><line x1="5" x2="5" y1="0" y2="14" stroke="${color}" stroke-width="2"/></svg>`
  : kind === 'dash' ? `<svg width="22" height="10"><line x1="0" x2="22" y1="5" y2="5" stroke="${color}" stroke-width="2" stroke-dasharray="5 4"/></svg>`
    : kind === 'stroke' ? `<svg width="22" height="10"><line x1="0" x2="22" y1="5" y2="5" stroke="${color}" stroke-width="2.5"/></svg>`
      : `<svg width="12" height="12"><rect width="12" height="12" rx="3" fill="${color}"/></svg>`}${text}</span>`;

// ---- Page ----
const cellClass = (n, v, base) => (n < FEW ? 'few' : v >= base * 1.25 ? 'hi' : v <= base * 0.8 ? 'lo' : '');
const num1 = (v) => (v < 10 ? fmt1(v) : fmt(v));
const g0 = (n) => (n ? fmt(n) : '<span class="zero">·</span>');
const region = regionOf(K);
const sameRegion = PEERS.filter((k) => regionOf(k) === region);

const html = `<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><title>Kommunrapport ${esc(K)} ${monthLong(M)}</title>
<style>
  @page { size: A4; margin: 16mm 15mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; color: ${C.ink}; font-size: 10.5pt; line-height: 1.45; margin: 0; background: #fff; }
  h1 { font-size: 26pt; margin: 0; letter-spacing: -0.02em; }
  h2 { font-size: 15pt; margin: 0 0 4px; letter-spacing: -0.01em; }
  h3 { font-size: 11.5pt; margin: 18px 0 4px; }
  .sub { color: ${C.muted}; margin: 0 0 10px; font-size: 9.5pt; }
  .brand { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${C.ink}; padding-bottom: 10px; margin-bottom: 16px; }
  .brand b { font-size: 12pt; letter-spacing: 0.02em; }
  .brand span { color: ${C.muted}; font-size: 9pt; }
  .lead { font-size: 11.5pt; margin: 6px 0 0; color: ${C.muted}; }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 18px 0 8px; }
  .tile { border: 1px solid ${C.grid}; border-radius: 8px; padding: 10px 12px; }
  .tile .n { font-size: 19pt; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tile .t { color: ${C.muted}; font-size: 8.5pt; }
  .summary { background: #f5f7fa; border-radius: 8px; padding: 12px 16px; margin: 12px 0; }
  .summary ul { margin: 0; padding-left: 18px; }
  .summary li { margin: 0 0 4px; }
  svg text { font-family: inherit; }
  svg .ax { font-size: 9px; fill: ${C.muted}; }
  svg .v { font-size: 10px; fill: ${C.ink}; font-weight: 600; }
  svg .lbl { font-size: 10.5px; fill: ${C.ink}; }
  .keys { display: flex; gap: 16px; font-size: 8.5pt; color: ${C.muted}; margin: 4px 0 8px; }
  .key { display: inline-flex; align-items: center; gap: 5px; }
  table { width: 100%; border-collapse: collapse; font-size: 9.3pt; }
  th { text-align: right; font-weight: 600; color: ${C.muted}; border-bottom: 1px solid ${C.ink}; padding: 5px 5px; vertical-align: bottom; }
  th:first-child, td:first-child { text-align: left; }
  td { text-align: right; padding: 4px 5px; border-bottom: 1px solid ${C.grid}; font-variant-numeric: tabular-nums; }
  td.me, th.me { font-weight: 700; color: ${C.ink}; }
  td.hi { background: ${C.hi}; }
  td.lo { background: ${C.lo}; }
  td.few { color: ${C.faint}; font-weight: 400; }
  td.kind { color: ${C.muted}; font-size: 8.5pt; white-space: nowrap; }
  .zero { color: ${C.faint}; }
  .note { color: ${C.muted}; font-size: 8.5pt; }
  .block { break-inside: avoid; }
  .break { break-before: page; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .list { margin: 0; padding: 0; list-style: none; font-size: 9.5pt; }
  .list li { padding: 4px 0; border-bottom: 1px solid ${C.grid}; }
  .focus { border: 1px solid ${C.grid}; border-left: 4px solid ${C.accent}; border-radius: 6px; padding: 10px 14px; margin: 10px 0; break-inside: avoid; }
  .focus .head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .focus .head b { font-size: 11.5pt; }
  .focus .prio { font-size: 8pt; font-weight: 700; letter-spacing: 0.08em; color: ${C.accent}; }
  .focus p { margin: 4px 0; }
  .focus ul { margin: 4px 0 6px; padding-left: 18px; }
  .focus .who { font-size: 8.8pt; color: ${C.muted}; }
  .law { background: #f5f7fa; border-radius: 8px; padding: 10px 14px; font-size: 9.5pt; }
  .law p { margin: 0 0 4px; }
  .about p { margin: 0 0 6px; }
  .cta { border: 1px solid ${C.ink}; border-radius: 8px; padding: 10px 14px; margin-top: 14px; font-size: 9.5pt; }
  ${data.demo ? `body::before { content: 'EXEMPEL MED PÅHITTADE SIFFROR'; position: fixed; top: 45%; left: 0; right: 0; text-align: center; font-size: 30pt; font-weight: 800; color: rgba(194,65,12,0.16); transform: rotate(-24deg); z-index: 10; }` : ''}
</style></head><body>

<section>
  <div class="brand"><b>CRIMEALERT · KOMMUNRAPPORT</b><span>Underlag för trygghetsarbetet</span></div>
  <h1>${esc(K)}, ${monthLong(M)}</h1>
  <p class="lead">Trygghet per stadsdel, jämförelse med liknande kommuner och förslag till det brottsförebyggande arbetet.</p>

  <div class="tiles">
    <div class="tile"><div class="n">${fmt(total)}</div><div class="t">händelser i ${monthName(M)}, ${signed(change)} per dag mot ${monthName(P)}</div></div>
    <div class="tile"><div class="n">${fmt(rate)}</div><div class="t">per 100 000 invånare. Liknande kommuner ${fmt(allRow.peerAvg)}</div></div>
    <div class="tile"><div class="n">${esc(areas[0]?.name ?? '–')}</div><div class="t">stadsdelen med flest händelser${areas[0] ? ` (${fmt(areas[0].now)})` : ''}</div></div>
    <div class="tile"><div class="n">${nightShare === null ? '–' : `${nightShare} %`}</div><div class="t">kväll och natt, kl. 18–06</div></div>
  </div>

  <h3>Det viktigaste i ${monthName(M)}</h3>
  <div class="summary"><ul>${findings.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>

  <h3>Förslag att börja med</h3>
  <ol class="list" style="list-style: decimal; padding-left: 18px">
    ${focus.map((f) => `<li><b>${esc(f.where)}: ${esc(lower(groupById(f.group).label))}.</b> ${esc(ACTIONS[f.group].do[0])}</li>`).join('')}
  </ol>
  <p class="note" style="margin-top:8px">Mer om varje förslag, och vilka som behöver vara med, på sidan Underlag för trygghetsarbetet.</p>
</section>

<section class="break">
  <h2>Trygghet per stadsdel</h2>
  <p class="sub">Händelser där Polisen angett gata eller stadsdel, fördelade på närmaste stadsdel. ${fmt(placedNow)} av ${fmt(total)} händelser i ${monthName(M)} har en sådan plats, och ${fmt(inAreas)} av dem ligger i en namngiven stadsdel.</p>
  <div class="keys">${key(C.now, monthName(M))}${key(C.ink, `${monthName(P)}, omräknat till lika många dagar`, 'line')}</div>
  ${areaChart(areas)}

  <h3>Vad som händer var</h3>
  <table>
    <tr><th>Stadsdel</th><th>${monthName(M)}</th><th>${monthName(P)}</th>${GROUPS.map((g) => `<th>${esc(g.short)}</th>`).join('')}${hasHour ? '<th>Kväll/natt</th>' : ''}<th>Vanligast</th></tr>
    ${areas.map((a) => `<tr><td class="me">${esc(a.name)}</td><td class="me">${fmt(a.now)}</td><td>${fmt(a.before)}</td>${GROUPS.map((g) => `<td>${g0(a.groups[g.id] ?? 0)}</td>`).join('')}${hasHour ? `<td>${a.now ? `${Math.round((a.night / a.now) * 100)} %` : '–'}</td>` : ''}<td class="kind">${esc(topKind(a))}</td></tr>`).join('')}
  </table>
  <p class="note">Gruppernas siffror gäller ${monthName(M)}. Kväll/natt är andelen av stadsdelens händelser mellan kl. 18 och 06. Små tal kan variera mycket från månad till månad. Följ en stadsdel över flera månader innan slutsatser dras.</p>

  <div class="two" style="margin-top:12px">
    <div>
      <p><b>Stadsdelar som ökat</b></p>
      <ul class="list">${areaRisers.length ? areaRisers.map((a) => `<li>${esc(a.name)}: ${fmt(a.now)} händelser, mot ${fmt(a.before)} i ${monthName(P)}</li>`).join('') : '<li>Ingen stadsdel ökade tydligt.</li>'}</ul>
    </div>
    <div>
      <p><b>Händelsetyper som ökat i hela kommunen</b></p>
      <ul class="list">${risers.length ? risers.map((c) => `<li>${esc(c.kind)}: ${fmt(c.now)}, mot ${fmt(c.before)} i ${monthName(P)}</li>`).join('') : '<li>Ingen typ ökade tydligt.</li>'}</ul>
    </div>
  </div>
</section>

<section class="break">
  <h2>Jämfört med liknande kommuner</h2>
  <p class="sub">${PEERS.length ? `Kommuner med ungefär lika många invånare som ${esc(K)} (${fmt(pop(K))}). ${sameRegion.length ? `${esc(list(sameRegion))} ligger i samma polisregion (${esc(region)}), ${esc(list(PEERS.filter((k) => !sameRegion.includes(k))))} i andra.` : ''} Polisens regioner publicerar olika mycket, så jämförelsen inom regionen säger mest.` : 'Inga jämförelsekommuner valda.'}</p>

  <table>
    <tr><th>Händelser per 100 000 invånare, ${monthName(M)}</th>${places.map((k, i) => `<th class="${i === 0 ? 'me' : ''}">${esc(k)}</th>`).join('')}<th>Snitt liknande</th><th>Riket</th><th>Plats av ${places.length}</th></tr>
    <tr><td>Antal händelser</td>${allRow.cells.map((c, i) => `<td class="${i === 0 ? 'me' : ''}">${fmt(c.n)}</td>`).join('')}<td></td><td>${fmt(countRiket(M))}</td><td></td></tr>
    <tr><td>Invånare</td>${places.map((k, i) => `<td class="${i === 0 ? 'me' : ''}">${fmt(pop(k))}</td>`).join('')}<td></td><td>${fmt(SWEDEN)}</td><td></td></tr>
    ${compareRows.map((r) => `<tr><td>${esc(r.label)}</td>${r.cells.map((c, i) => `<td class="${i === 0 ? `me ${cellClass(c.n, c.rate, r.peerAvg)}` : c.n < FEW ? 'few' : ''}">${num1(c.rate)}</td>`).join('')}<td>${num1(r.peerAvg)}</td><td>${num1(r.sweden)}</td><td class="me">${r.cells[0].n < FEW ? '–' : r.rank}</td></tr>`).join('')}
  </table>
  <p class="note">${esc(K)}s siffror är röda när de är minst 25 procent över snittet för liknande kommuner, och blå när de är minst 20 procent under. Grå siffror bygger på färre än ${FEW} händelser. Plats 1 är flest per invånare.</p>

  <div class="two" style="margin-top:6px">
    <div>
      <p><b>Över liknande kommuner</b></p>
      <ul class="list">${aboveLike.length ? aboveLike.map((r) => `<li>${esc(r.label)}: ${fmt1(r.cells[0].rate / r.peerAvg)} gånger snittet</li>`).join('') : '<li>Ingen grupp ligger tydligt över.</li>'}</ul>
    </div>
    <div>
      <p><b>Under liknande kommuner</b></p>
      <ul class="list">${belowLike.length ? belowLike.map((r) => `<li>${esc(r.label)}: ${r.cells[0].n ? `${fmt1(r.cells[0].rate / r.peerAvg)} gånger snittet` : 'inga händelser'}</li>`).join('') : '<li>Ingen grupp ligger tydligt under.</li>'}</ul>
    </div>
  </div>

  ${weekSeries.length >= 3 ? `<div class="block">
    <h3>Vecka för vecka</h3>
    <p class="sub">Händelser per 100 000 invånare och vecka.</p>
    <div class="keys">${key(C.now, esc(K), 'stroke')}${key(C.like, `snitt för ${esc(list(PEERS))}`, 'dash')}</div>
    ${weekChart(weekSeries)}
  </div>` : ''}
</section>

<section class="break">
  <h2>Underlag för trygghetsarbetet</h2>
  <div class="law">
    <p>Sedan 1 juli 2023 ska varje kommun ha en lägesbild över brottsligheten, en åtgärdsplan och en samordning av det brottsförebyggande arbetet (lagen om kommuners ansvar för brottsförebyggande arbete, 2023:196).</p>
    <p>Rapporten kan användas som en del av lägesbilden och för att följa upp åtgärdsplanen månad för månad.</p>
  </div>

  <h3>Prioriterade områden</h3>
  ${focus.map((f, i) => `<div class="focus">
    <div class="head"><b>${i + 1}. ${esc(f.where)}: ${esc(lower(groupById(f.group).label))}</b><span class="prio">${priority(f)}</span></div>
    <p>${esc(focusFacts(f))}</p>
    <p><b>Vad kommunen kan göra</b></p>
    <ul>${ACTIONS[f.group].do.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
    <p class="who"><b>Vilka som behöver vara med:</b> ${esc(ACTIONS[f.group].who)}</p>
  </div>`).join('') || '<p>För få händelser med plats för att peka ut områden i månaden.</p>'}

  <div class="block">
    <h3>Följ upp varje månad</h3>
    <table>
      <tr><th>Mått</th><th>${monthName(M)}</th><th>${monthName(P)}</th></tr>
      ${focus.map((f) => `<tr><td>${esc(groupById(f.group).label)}, ${esc(f.where)}</td><td class="me">${fmt(f.n)}</td><td>${fmt(f.before)}</td></tr>`).join('')}
      <tr><td>Alla händelser per 100 000 invånare</td><td class="me">${fmt(rate)}</td><td>${fmt(per100k(totalPrev, pop(K)))}</td></tr>
      <tr><td>Snitt för liknande kommuner, per 100 000 invånare</td><td class="me">${fmt(allRow.peerAvg)}</td><td>${fmt(avg(PEERS.map((k) => per100k(count(k, P), pop(k)))))}</td></tr>
    </table>
  </div>

</section>

<section class="break">
  ${hasClock ? `<div class="block">
    <h2>När det händer</h2>
    <p class="sub">Händelser per veckodag och timme i ${monthName(M)}, i hela kommunen. Mörkare ruta betyder fler händelser.</p>
    ${heatmap()}
    <p class="note">Flest händelser på ${esc(dayList)}. ${esc(peakText)} var de fyra timmar med flest händelser (${clockTotal ? Math.round((peak.n / clockTotal) * 100) : 0} procent av alla).</p>
  </div>` : ''}

  <div class="block">
    <h3>Allvarliga händelser</h3>
    <p class="sub">Skottlossningar, sprängningar, mord och rån i ${monthName(M)}, med Polisens rubrik.</p>
    <ul class="list">${(data.serious ?? []).length ? data.serious.slice(0, 20).map((s) => `<li>${esc(s.title)}</li>`).join('') : '<li>Inga sådana händelser.</li>'}</ul>
    ${(data.serious ?? []).length > 20 ? `<p class="note">Och ${data.serious.length - 20} till.</p>` : ''}
  </div>

  <div class="block">
    <h3>Komplettera lägesbilden med</h3>
    <ul class="list">
      <li>Brå:s statistik över alla anmälda brott i kommunen, och Nationella trygghetsundersökningen (NTU).</li>
      <li>Polisens och kommunens trygghetsmätningar och medborgarlöften.</li>
      <li>Kommunens egna uppgifter: felanmälan om skadegörelse och klotter, skolans och socialtjänstens bild.</li>
      <li>Bostadsbolagens och räddningstjänstens rapporter om skadegörelse och anlagda bränder.</li>
    </ul>
  </div>
  <div class="block">
    <h3>Om underlaget</h3>
    <div class="about note">
      <p>Rapporten bygger på de händelser Polisen publicerar på polisen.se, även de som bara står i Polisens nattsammanfattningar. Det är ett urval: Polisen skriver om det som är akut eller av allmänt intresse, inte om alla anmälda brott. Siffrorna visar vad Polisen rapporterat, inte all brottslighet.</p>
      <p>Händelser räknas till ${esc(K)} när Polisen anger kommunen som plats. Stadsdel bestäms av den gata eller plats Polisen anger och är ungefärlig. Tid på dygnet tas från Polisens rubrik. Invånare från SCB (${POPULATION_YEAR}). Liknande kommuner är de med närmast lika många invånare.</p>
      <p>Rapporten innehåller inga uppgifter om enskilda personer. Framtagen ${esc(data.made ?? '')} av CrimeAlert.</p>
    </div>
  </div>

  <div class="cta">Vill ni ha rapporten varje månad, med era egna stadsdelar och jämförelsekommuner? Skriv till kontakt@crimealert.se eller läs mer på crimealert.se/for-kommuner.</div>
</section>
</body></html>`;

const htmlPath = output.replace(/\.pdf$/i, '') + '.html';
writeFileSync(htmlPath, html);
await printPdf(html, output, `CrimeAlert · Kommunrapport ${K} ${monthLong(M)}`);
console.log(`Klar: ${output} och ${htmlPath}`);
