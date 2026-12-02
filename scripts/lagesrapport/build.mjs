// Lägesrapport as a PDF: one kommun, one month, from the JSON that rapport.sql gives.
//   node --experimental-strip-types scripts/lagesrapport/build.mjs rapport.json rapport.pdf
// Writes rapport.html next to the PDF too, to look at in a browser.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { THEMES } from '../../supabase/functions/_shared/themes.ts';
import { KOMMUN_POPULATION, POPULATION_YEAR } from '../../supabase/functions/_shared/data/population.ts';

const [input, output = 'rapport.pdf'] = process.argv.slice(2);
if (!input) {
  console.error('Användning: node --experimental-strip-types scripts/lagesrapport/build.mjs rapport.json rapport.pdf');
  process.exit(1);
}
const raw = JSON.parse(readFileSync(input, 'utf8'));
const data = raw.rapport ?? (Array.isArray(raw) ? raw[0].rapport : raw);
const K = data.kommun;
const SWEDEN = Object.values(KOMMUN_POPULATION).reduce((a, b) => a + b, 0);
const pop = (k) => KOMMUN_POPULATION[k];

// Named parts of a city, from the site's district list (src/data/districts.json). Events with a
// street or district go to the nearest one within NEAR_KM; kvarter names are too small to say much.
const NEAR_KM = 1.3;
const DISTRICT_NAMES = {
  'Malmö': ['Möllevången', 'Rosengård', 'Hyllie', 'Limhamn', 'Västra Hamnen', 'Gamla Staden', 'Värnhem', 'Kirseberg', 'Fosie', 'Husie', 'Oxie', 'Bunkeflostrand', 'Lindängen', 'Holma', 'Kroksbäck', 'Seved', 'Södervärn', 'Sofielund', 'Augustenborg', 'Nydala', 'Hermodsdal', 'Kronprinsen', 'Davidshall', 'Triangeln', 'Bellevue', 'Ribersborg', 'Slottsstaden', 'Lorensborg', 'Almhög', 'Persborg', 'Lugnet', 'Rådmansvången', 'Västervång', 'Herrgården', 'Törnrosen', 'Jägersro', 'Kastanjegården', 'Heleneholm', 'Söderkulla', 'Gullviksborg', 'Klagshamn', 'Tygelsjö', 'Bulltofta', 'Inre Hamnen', 'Kulladal', 'Videdal', 'Toftanäs', 'Djupadal', 'Nyhem', 'Segevång', 'Ellstorp', 'Rostorp', 'Ögårdsparken', 'Lönngården', 'Kryddgården', 'Apelgården', 'Östervärn', 'Annelund', 'Hindby', 'Käglinge', 'Stenkällan', 'Fåglavik', 'Mellanhedan', 'Fortuna'],
};
const allDistricts = JSON.parse(readFileSync(new URL('../../src/data/districts.json', import.meta.url), 'utf8'))[K] ?? [];
const wanted = new Set(DISTRICT_NAMES[K] ?? []);
const districts = allDistricts.filter(([name, , , kind]) => (wanted.size ? wanted.has(name) : kind === 's'));

const km = (a, b, c, d) => {
  const x = (d - b) * Math.cos(((a + c) / 2) * Math.PI / 180);
  return Math.hypot(c - a, x) * 111.2;
};
const districtOf = (lat, lng) => {
  let best = null;
  for (const [name, dlat, dlng] of districts) {
    const dist = km(lat, lng, dlat, dlng);
    if (dist <= NEAR_KM && (!best || dist < best.dist)) best = { name, dist };
  }
  return best?.name ?? null;
};

// ---- Numbers ----
const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const monthName = (m) => MONTHS[Number(m.slice(5, 7)) - 1];
const monthLong = (m) => `${monthName(m)} ${m.slice(0, 4)}`;
const DAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
const DAYS_SHORT = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'];
const fmt = (n) => Math.round(n).toLocaleString('sv-SE');
const fmt1 = (n) => n.toLocaleString('sv-SE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const pct = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);
const signed = (p) => (p === null ? '–' : `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)} %`);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const daysIn = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();

const themeId = (cat) => THEMES.find((t) => t.match.test(cat))?.id ?? null;
const months = data.months ?? [];
const sum = (rows, test) => rows.filter(test).reduce((a, r) => a + Number(r.n), 0);
const count = (kommun, m, theme) => sum(months, (r) => r.kommun === kommun && r.m === m && (!theme || themeId(r.cat) === theme));
const countRiket = (m, theme) => sum(data.riket ?? [], (r) => r.m === m && (!theme || themeId(r.cat) === theme));
const per100k = (n, people) => (n / people) * 100000;

const M = data.month;
const P = data.prev;
// Months of different length are compared per day
const scale = daysIn(M) / daysIn(P);
const total = count(K, M);
const totalPrev = count(K, P);
const change = pct(total, totalPrev * scale);
const rate = per100k(total, pop(K));
const rateSweden = per100k(countRiket(M), SWEDEN);

// Polisen's categories in the kommun, this month and the one before
// "Misshandel, grov" and "Trafikolycka, singel" count with their main kind
const mainKind = (cat) => cat.split(',')[0].trim();
const byCat = new Map();
for (const r of months.filter((r) => r.kommun === K)) {
  const kind = mainKind(r.cat);
  const c = byCat.get(kind) ?? { cat: kind, now: 0, before: 0 };
  if (r.m === M) c.now += Number(r.n);
  if (r.m === P) c.before += Number(r.n);
  byCat.set(kind, c);
}
const cats = [...byCat.values()].sort((a, b) => b.now - a.now);
const topCats = cats.slice(0, 10);
const risers = cats
  .filter((c) => c.now >= 5 && c.now - c.before * scale >= 3)
  .map((c) => ({ ...c, p: pct(c.now, c.before * scale) }))
  .sort((a, b) => b.now - b.before * scale - (a.now - a.before * scale))
  .slice(0, 3);

// Weekly trend for the kommun
const weeks = (data.weeks ?? []).filter((r) => r.kommun === K).sort((a, b) => a.w.localeCompare(b.w));
const isoWeek = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d - first) / 86400000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
};
// A week still running when the month ends is left out of the trend
const monthEnd = new Date(Date.UTC(Number(M.slice(0, 4)), Number(M.slice(5, 7)), 1));
const fullWeeks = weeks.filter((w) => new Date(`${w.w}T00:00:00Z`).getTime() + 7 * 86400000 <= monthEnd.getTime());

// Weekday and hour, only when taken from Polisen's title (rapport.sql): the archive's own time
// is when Polisen published the event, which piles up in the morning
const hasClock = data.timeFromTitle === true;
const clock = Array.from({ length: 7 }, () => Array(24).fill(0));
for (const r of data.clock ?? []) clock[r.d - 1][r.h] += Number(r.n);
const byDay = clock.map((row) => row.reduce((a, b) => a + b, 0));
const byHour = Array.from({ length: 24 }, (_, h) => clock.reduce((a, row) => a + row[h], 0));
const clockTotal = byDay.reduce((a, b) => a + b, 0);
// The busiest four hours in a row, over midnight too
let peak = { from: 0, n: -1 };
for (let h = 0; h < 24; h += 1) {
  const n = [0, 1, 2, 3].reduce((a, i) => a + byHour[(h + i) % 24], 0);
  if (n > peak.n) peak = { from: h, n };
}
const topDays = byDay.map((n, i) => ({ n, i })).sort((a, b) => b.n - a.n).slice(0, 2).sort((a, b) => a.i - b.i);

// Areas
const areaRows = new Map();
let placedNow = 0;
for (const r of data.points ?? []) {
  const name = districtOf(Number(r.lat), Number(r.lng));
  if (r.m === M) placedNow += Number(r.n);
  if (!name) continue;
  const a = areaRows.get(name) ?? { name, now: 0, before: 0, cats: new Map() };
  if (r.m === M) {
    a.now += Number(r.n);
    a.cats.set(mainKind(r.cat), (a.cats.get(mainKind(r.cat)) ?? 0) + Number(r.n));
  }
  if (r.m === P) a.before += Number(r.n);
  areaRows.set(name, a);
}
const areas = [...areaRows.values()].filter((a) => a.now >= 2).sort((a, b) => b.now - a.now).slice(0, 10);
const areaRisers = [...areaRows.values()]
  .filter((a) => a.now >= 4 && a.now - a.before * scale >= 3)
  .sort((a, b) => (b.now - b.before * scale) - (a.now - a.before * scale))
  .slice(0, 3);

// Comparison per 100 000 inhabitants
const COMPARE_THEMES = [null, 'misshandel', 'stold', 'inbrott', 'ran', 'narkotika', 'rattfylleri', 'brand', 'trafik'];
// Fewer events than this say little per inhabitant: shown in grey, never coloured
const FEW = 3;
const themeLabel = (id) => (id ? THEMES.find((t) => t.id === id).label : 'Alla händelser');
const places = [K, ...(data.compare ?? [])];
const compareRows = COMPARE_THEMES.map((theme) => ({
  label: themeLabel(theme),
  cells: places.map((k) => ({ n: count(k, M, theme), rate: per100k(count(k, M, theme), pop(k)) })),
  sweden: per100k(countRiket(M, theme), SWEDEN),
}));

const serious = data.serious ?? [];
const shootings = sum(months, (r) => r.kommun === K && r.m === M && ['skjutning', 'sprangning'].includes(themeId(r.cat)));

// ---- Sentences ----
const lower = (s) => s.charAt(0).toLocaleLowerCase('sv-SE') + s.slice(1);
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} och ${xs.at(-1)}`);
const ratio = rate / rateSweden;
const summary = [
  `Polisen rapporterade ${fmt(total)} händelser i ${K} i ${monthName(M)}.`,
  change === null ? '' : Math.abs(change) < 5
    ? `Det är ungefär lika många som i ${monthName(P)}.`
    : `Det är ${Math.abs(change)} procent ${change > 0 ? 'fler' : 'färre'} per dag än i ${monthName(P)}.`,
  ratio >= 1.1
    ? `Per invånare är det ${fmt1(ratio)} gånger så många som i hela Sverige.`
    : ratio <= 0.9 ? `Per invånare är det färre än i hela Sverige.` : `Per invånare är det ungefär som i hela Sverige.`,
  `Vanligast var ${list(topCats.slice(0, 3).map((c) => lower(c.cat)))}.`,
  risers.length ? `Mest ökade ${list(risers.map((c) => lower(c.cat)))}.` : '',
  hasClock ? `Flest händelser kom på ${list(topDays.map((d) => DAYS[d.i] + 'ar'))}, och klockan ${peak.from}–${(peak.from + 4) % 24} var den mest händelserika tiden på dygnet.` : '',
  areas.length ? `Av händelserna med känd plats skedde flest i ${list(areas.slice(0, 2).map((a) => a.name))}.` : '',
].filter(Boolean);

// ---- Charts (inline SVG) ----
const C = { ink: '#1b1f24', muted: '#5f6670', faint: '#9aa1ab', grid: '#e7e9ec', now: '#257de0', before: '#c3c8cf', accent: '#c2410c' };

function weeklyChart(rows) {
  const w = 680, h = 190, left = 36, bottom = 26, top = 18;
  const max = Math.max(...rows.map((r) => Number(r.n)), 1);
  const step = (w - left) / rows.length;
  const bw = Math.min(42, step - 8);
  const y = (n) => top + (h - top - bottom) * (1 - n / max);
  const ticks = [0, Math.round(max / 2), max];
  const bars = rows.map((r, i) => {
    const x = left + i * step + (step - bw) / 2;
    const inMonth = r.w >= `${M}-01` || new Date(`${r.w}T00:00:00Z`).getTime() + 6 * 86400000 >= Date.parse(`${M}-01T00:00:00Z`);
    const yy = y(Number(r.n));
    const ht = h - bottom - yy;
    return `<path d="M${x},${h - bottom} v${-(ht - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${ht - 4} z" fill="${inMonth ? C.now : C.before}"/>
      <text x="${x + bw / 2}" y="${yy - 5}" text-anchor="middle" class="v">${fmt(r.n)}</text>
      <text x="${x + bw / 2}" y="${h - 8}" text-anchor="middle" class="ax">v ${isoWeek(r.w)}</text>`;
  }).join('');
  const grid = ticks.map((t) => `<line x1="${left}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="${C.grid}"/><text x="${left - 6}" y="${y(t) + 3}" text-anchor="end" class="ax">${fmt(t)}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%">${grid}${bars}</svg>`;
}

function categoryChart(rows) {
  const w = 680, rowH = 26, labelW = 230, numW = 90;
  const max = Math.max(...rows.map((r) => Math.max(r.now, r.before * scale)), 1);
  const barW = w - labelW - numW;
  const body = rows.map((r, i) => {
    const y = i * rowH;
    const len = (barW * r.now) / max;
    const prevX = labelW + (barW * r.before * scale) / max;
    // A change between a handful of events says nothing
    const p = r.now + r.before >= 10 ? pct(r.now, r.before * scale) : null;
    return `<text x="0" y="${y + 16}" class="lbl">${esc(r.cat)}</text>
      <rect x="${labelW}" y="${y + 5}" width="${Math.max(len, 2)}" height="14" rx="3" fill="${C.now}"/>
      <line x1="${prevX}" x2="${prevX}" y1="${y + 2}" y2="${y + 22}" stroke="${C.ink}" stroke-width="2"/>
      <text x="${w - numW + 8}" y="${y + 16}" class="v">${fmt(r.now)}</text>
      <text x="${w}" y="${y + 16}" text-anchor="end" class="ax">${signed(p)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${rows.length * rowH}" width="100%">${body}</svg>`;
}

function heatmap() {
  const w = 680, left = 40, top = 6, cell = (w - left) / 24, ch = 20;
  const max = Math.max(...clock.flat(), 1);
  // One hue, light to dark (sequential)
  const shade = (n) => {
    if (!n) return '#f3f5f7';
    const t = 0.15 + 0.85 * (n / max);
    const mix = (a, b) => Math.round(a + (b - a) * t);
    return `rgb(${mix(222, 12)},${mix(235, 74)},${mix(250, 150)})`;
  };
  const cells = clock.map((row, d) => row.map((n, hr) =>
    `<rect x="${left + hr * cell + 1}" y="${top + d * ch + 1}" width="${cell - 2}" height="${ch - 2}" rx="2" fill="${shade(n)}"/>`).join('')
    + `<text x="${left - 6}" y="${top + d * ch + 14}" text-anchor="end" class="ax">${DAYS_SHORT[d]}</text>`).join('');
  const hours = [0, 3, 6, 9, 12, 15, 18, 21].map((hr) => `<text x="${left + hr * cell + cell / 2}" y="${top + 7 * ch + 14}" text-anchor="middle" class="ax">${String(hr).padStart(2, '0')}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${top + 7 * ch + 20}" width="100%">${cells}${hours}</svg>`;
}

const legendSwatch = (color, text, line = false) => `<span class="key">${line
  ? `<svg width="10" height="14"><line x1="5" x2="5" y1="0" y2="14" stroke="${color}" stroke-width="2"/></svg>`
  : `<svg width="12" height="12"><rect width="12" height="12" rx="3" fill="${color}"/></svg>`}${text}</span>`;

// ---- Page ----
const heat = (v, base) => (v >= base * 1.25 ? 'hi' : v <= base * 0.8 ? 'lo' : '');
const html = `<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><title>Lägesrapport ${esc(K)} ${monthLong(M)}</title>
<style>
  @page { size: A4; margin: 16mm 15mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; color: ${C.ink}; font-size: 10.5pt; line-height: 1.45; margin: 0; background: #fff; }
  h1 { font-size: 26pt; margin: 0; letter-spacing: -0.02em; }
  h2 { font-size: 13.5pt; margin: 22px 0 4px; }
  h2 + .sub { color: ${C.muted}; margin: 0 0 10px; font-size: 9.5pt; }
  .brand { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${C.ink}; padding-bottom: 10px; margin-bottom: 16px; }
  .brand b { font-size: 12pt; letter-spacing: 0.02em; }
  .brand span { color: ${C.muted}; font-size: 9pt; }
  .lead { font-size: 11.5pt; margin: 6px 0 0; color: ${C.muted}; }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 18px 0 8px; }
  .tile { border: 1px solid ${C.grid}; border-radius: 8px; padding: 10px 12px; }
  .tile .n { font-size: 20pt; font-weight: 700; letter-spacing: -0.02em; }
  .tile .t { color: ${C.muted}; font-size: 8.5pt; }
  .summary { background: #f5f7fa; border-radius: 8px; padding: 12px 16px; margin: 12px 0; }
  .summary p { margin: 0 0 4px; }
  svg text { font-family: inherit; }
  svg .ax { font-size: 9px; fill: ${C.muted}; }
  svg .v { font-size: 10px; fill: ${C.ink}; font-weight: 600; }
  svg .lbl { font-size: 11px; fill: ${C.ink}; }
  .keys { display: flex; gap: 16px; font-size: 8.5pt; color: ${C.muted}; margin: 4px 0 8px; }
  .key { display: inline-flex; align-items: center; gap: 5px; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th { text-align: right; font-weight: 600; color: ${C.muted}; border-bottom: 1px solid ${C.ink}; padding: 5px 6px; }
  th:first-child, td:first-child { text-align: left; }
  td { text-align: right; padding: 5px 6px; border-bottom: 1px solid ${C.grid}; font-variant-numeric: tabular-nums; }
  td.me { font-weight: 700; }
  td.hi { background: #fde7dc; }
  td.lo { background: #e3f0fb; }
  td.few { color: ${C.faint}; font-weight: 400; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .list { margin: 0; padding: 0; list-style: none; font-size: 9.5pt; }
  .list li { padding: 4px 0; border-bottom: 1px solid ${C.grid}; }
  .list .when { color: ${C.muted}; display: inline-block; width: 92px; }
  .note { color: ${C.muted}; font-size: 8.5pt; }
  .block { break-inside: avoid; }
  .break { break-before: page; }
  .about p { margin: 0 0 6px; }
  ${data.demo ? `body::before { content: 'EXEMPEL MED PÅHITTADE SIFFROR'; position: fixed; top: 45%; left: 0; right: 0; text-align: center; font-size: 30pt; font-weight: 800; color: rgba(194,65,12,0.18); transform: rotate(-24deg); }` : ''}
</style></head><body>

<section>
  <div class="brand"><b>CRIMEALERT · LÄGESRAPPORT</b><span>Underlag: Polisens publicerade händelser</span></div>
  <h1>${esc(K)}, ${monthLong(M)}</h1>
  <p class="lead">Månadsrapport om polisens händelser i kommunen, med jämförelser och trender.</p>

  <div class="tiles">
    <div class="tile"><div class="n">${fmt(total)}</div><div class="t">händelser i ${monthName(M)}</div></div>
    <div class="tile"><div class="n">${signed(change)}</div><div class="t">per dag mot ${monthName(P)}</div></div>
    <div class="tile"><div class="n">${fmt(rate)}</div><div class="t">per 100 000 invånare (riket ${fmt(rateSweden)})</div></div>
    <div class="tile"><div class="n">${fmt(shootings)}</div><div class="t">skjutningar och sprängningar</div></div>
  </div>

  <div class="summary">${summary.map((s) => `<p>${esc(s)}</p>`).join('')}</div>

  <h2>Vecka för vecka</h2>
  <p class="sub">Händelser per vecka sedan ${fullWeeks.length ? `vecka ${isoWeek(fullWeeks[0].w)}` : 'start'}. Blått är veckor i ${monthName(M)}.</p>
  ${weeklyChart(fullWeeks)}
</section>

<section class="block">
  <h2>Vanligaste händelserna</h2>
  <p class="sub">De tio vanligaste i ${monthName(M)}, med förändring per dag mot ${monthName(P)}.</p>
  <div class="keys">${legendSwatch(C.now, monthName(M))}${legendSwatch(C.ink, `${monthName(P)} (omräknat till lika många dagar)`, true)}</div>
  ${categoryChart(topCats)}
</section>

${hasClock ? `<section class="block">
  <h2>När det händer</h2>
  <p class="sub">Händelser per veckodag och timme i ${monthName(M)}. Mörkare ruta betyder fler händelser.</p>
  ${heatmap()}
  <p class="note">Flest händelser: ${esc(list(topDays.map((d) => DAYS[d.i] + 'ar')))}, klockan ${peak.from}–${(peak.from + 4) % 24} (${clockTotal ? Math.round((peak.n / clockTotal) * 100) : 0} procent av alla händelser).</p>
</section>` : ''}

<section class="block">
  <h2>Jämfört med liknande kommuner</h2>
  <p class="sub">Händelser per 100 000 invånare i ${monthName(M)}. Rött är minst 25 procent över riket, blått minst 20 procent under. Grå siffror bygger på färre än ${FEW} händelser.</p>
  <table>
    <tr><th>Typ</th>${places.map((k) => `<th>${esc(k)}</th>`).join('')}<th>Riket</th></tr>
    <tr><td>Antal händelser</td>${places.map((k, i) => `<td class="${i === 0 ? 'me' : ''}">${fmt(count(k, M))}</td>`).join('')}<td>${fmt(countRiket(M))}</td></tr>
    ${compareRows.map((r) => `<tr><td>${esc(r.label)}</td>${r.cells.map(({ n, rate: v }, i) => `<td class="${i === 0 ? 'me ' : ''}${n < FEW ? 'few' : heat(v, r.sweden)}">${v < 10 ? fmt1(v) : fmt(v)}</td>`).join('')}<td>${r.sweden < 10 ? fmt1(r.sweden) : fmt(r.sweden)}</td></tr>`).join('')}
  </table>
</section>

<section class="block">
  <h2>Områden som sticker ut</h2>
  <p class="sub">Händelser där Polisen angett gata eller stadsdel (${fmt(placedNow)} av ${fmt(total)} i ${monthName(M)}), fördelade på närmaste stadsdel.</p>
  <table>
      <tr><th>Stadsdel</th><th>${monthName(M)}</th><th>${monthName(P)}</th><th>Vanligast</th></tr>
      ${areas.map((a) => `<tr><td>${esc(a.name)}</td><td class="me">${fmt(a.now)}</td><td>${fmt(a.before)}</td><td>${esc([...a.cats.entries()].sort((x, y) => y[1] - x[1])[0][0])}</td></tr>`).join('')}
  </table>
  <div class="two" style="margin-top:12px">
    <div>
      <p><b>Områden som ökat mest</b></p>
      <ul class="list">${areaRisers.length ? areaRisers.map((a) => `<li>${esc(a.name)}: ${fmt(a.now)} händelser, mot ${fmt(a.before)} i ${monthName(P)}</li>`).join('') : '<li>Inget område ökade tydligt.</li>'}</ul>
    </div>
    <div>
      <p><b>Händelsetyper som ökat mest</b></p>
      <ul class="list">${risers.length ? risers.map((c) => `<li>${esc(c.cat)}: ${fmt(c.now)} (${signed(c.p)})</li>`).join('') : '<li>Ingen typ ökade tydligt.</li>'}</ul>
    </div>
  </div>
</section>

<section class="block">
  <h2>Allvarliga händelser</h2>
  <p class="sub">Skottlossningar, sprängningar, mord, mordbränder och rån i ${monthName(M)}, med Polisens rubrik.</p>
  <ul class="list">${serious.length ? serious.slice(0, 30).map((s) => `<li>${esc(s.title)}</li>`).join('') : '<li>Inga sådana händelser.</li>'}</ul>
  ${serious.length > 30 ? `<p class="note">Och ${serious.length - 30} till.</p>` : ''}
</section>

<section class="block">
  <h2>Om underlaget</h2>
  <div class="about note">
    <p>Rapporten bygger på de händelser Polisen publicerar på polisen.se. Det är ett urval: Polisen skriver om det som är akut eller av allmänt intresse, inte om alla anmälda brott. Siffrorna visar därför vad Polisen rapporterat, inte all brottslighet.</p>
    <p>Händelser räknas till ${esc(K)} när Polisen anger kommunen som plats. Polisens dagliga sammanfattningar räknas inte. Invånarantal från SCB (${POPULATION_YEAR}). Stadsdel bestäms av den plats Polisen anger och är ungefärlig.</p>
    <p>Polisens regioner publicerar olika mycket. Jämför därför kommuner i olika regioner med försiktighet. Förändringar i procent visas bara när det finns minst tio händelser att jämföra.</p>
    <p>Framtagen ${esc(data.made ?? '')} av CrimeAlert. Frågor om rapporten: svara på mejlet den kom med.</p>
  </div>
</section>
</body></html>`;

const htmlPath = output.replace(/\.pdf$/i, '') + '.html';
writeFileSync(htmlPath, html);

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/opt/node22/lib/node_modules/playwright'); }
const browser = await playwright.chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({
  path: output, format: 'A4', printBackground: true, preferCSSPageSize: true,
  displayHeaderFooter: true, headerTemplate: '<span></span>',
  footerTemplate: `<div style="font-size:7.5pt;color:#9aa1ab;width:100%;padding:0 15mm;display:flex;justify-content:space-between"><span>CrimeAlert · Lägesrapport ${esc(K)} ${monthLong(M)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
});
await browser.close();
console.log(`Klar: ${output} och ${htmlPath}`);
