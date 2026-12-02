// Fastighetsrapport as a PDF: events around a property owner's buildings, one week with the four
// weeks before it, from the JSON that fastighet.sql gives.
//   node scripts/lagesrapport/fastighet.mjs fastighet.json fastighet.pdf
// Writes fastighet.html next to the PDF too, to look at in a browser.
// Optional keys in the JSON: "kund" (the customer's name on the cover) and "demo": true (made-up
// numbers, printed across every page).
import { writeFileSync } from 'node:fs';
import { C, MONTHS, districtFinder, esc, fmt, fmt1, isoWeek, list, lower, readCell, toPdf } from './common.mjs';

const [input, output = 'fastighet.pdf'] = process.argv.slice(2);
if (!input) {
  console.error('Användning: node scripts/lagesrapport/fastighet.mjs fastighet.json fastighet.pdf');
  process.exit(1);
}
const data = readCell(input, 'fastighet');
const K = data.kommun;
const R = Number(data.radie);
const AREA = Number(data.omrade);
const districtOf = districtFinder(K);

// What a property owner cares about, most important first. The first match wins, so
// "Mordbrand" is a fire and "Stöld/inbrott" a break-in. Traffic is already left out by the SQL.
const GROUPS = [
  { id: 'brand', label: 'Bränder', match: /brand/i, prio: true },
  { id: 'skadegorelse', label: 'Skadegörelse', match: /skadegörelse/i, prio: true },
  { id: 'inbrott', label: 'Inbrott', match: /inbrott/i, prio: true },
  { id: 'sprangning', label: 'Skjutningar och sprängningar', match: /skottlossning|detonation|explosion|sprängning/i },
  { id: 'stold', label: 'Stölder', match: /stöld|tillgrepp/i },
  { id: 'vald', label: 'Våld, hot och rån', match: /misshandel|hot|rån|mord|dråp|våld/i },
  { id: 'ovrigt', label: 'Övrigt', match: /./ },
];
const groupOf = (cat) => GROUPS.find((g) => g.match.test(cat)).id;
const isPrio = (cat) => GROUPS.find((g) => g.match.test(cat)).prio === true;

// Where each event came from. Polisen's daily lists are added in fastighet.sql when they arrive.
const SOURCES = { polisen: 'Polisens publicerade händelser', dygnslista: 'Polisens dygnslistor' };

// Fewer events than this say little: shown in grey, never compared
const FEW = 3;

// ---- Dates ----
const DAY = 86400000;
const day = (iso) => Date.parse(`${iso}T00:00:00Z`);
const at = (t) => Date.parse(`${t.replace(' ', 'T')}:00Z`); // Swedish time, kept as written
const W0 = day(data.vecka);
const FROM = day(data.fran);
const ordinaryWeeks = Math.max(1, Math.round((W0 - FROM) / (7 * DAY)));
const dateText = (ms) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const weekNo = isoWeek(data.vecka);
const weekSpan = `${new Date(W0).getUTCDate()}–${dateText(W0 + 6 * DAY)} ${new Date(W0 + 6 * DAY).getUTCFullYear()}`;
const sinceText = dateText(FROM);
const when = (t) => { const d = new Date(at(t)); return `${d.getUTCDate()}/${d.getUTCMonth() + 1} kl ${t.slice(11, 16)}`; };

// ---- Events ----
const events = (data.events ?? []).map((e) => ({ ...e, ms: at(e.t), g: groupOf(e.cat), m: Number(e.m) }));
const sources = [...new Set(events.map((e) => e.src).concat((data.kommunWeeks ?? []).map((r) => r.src)))];
const inWeek = (e) => e.ms >= W0;
const inLastWeek = (e) => e.ms >= W0 - 7 * DAY && e.ms < W0;
const in4 = (e) => e.ms >= W0 - 21 * DAY;
const ordinary = (e) => e.ms < W0;

/** "Ökat", "Som vanligt" or "Lugnt" for a week's count against an ordinary week */
function status(n, avg) {
  if (n >= 2 && n >= 2 * avg + 1) return 'okat';
  if (n === 0 || (avg >= 2 && n <= avg / 2)) return 'lugnt';
  return 'vanligt';
}
const STATUS = { okat: 'Ökat', vanligt: 'Som vanligt', lugnt: 'Lugnt' };

const props = (data.fastigheter ?? []).map((f) => {
  const all = events.filter((e) => e.f === f.namn);
  const near = all.filter((e) => e.m <= R);
  const row = (rows) => ({
    week: rows.filter(inWeek).length,
    last: rows.filter(inLastWeek).length,
    four: rows.filter(in4).length,
    avg: rows.filter(ordinary).length / ordinaryWeeks,
  });
  const total = row(near);
  const prio = row(near.filter((e) => isPrio(e.cat)));
  const groups = GROUPS.map((g) => ({ ...g, ...row(near.filter((e) => e.g === g.id)) }));
  // Ökat when all events, or fires, damage and break-ins alone, went clearly up
  const st = [status(total.week, total.avg), status(prio.week, prio.avg)].includes('okat') ? 'okat' : status(total.week, total.avg);
  // Events per km² within the radius against the whole surrounding area, everything since the start
  const nNear = near.length;
  const nArea = all.length;
  const density = nNear >= FEW && nArea ? (nNear / (R * R)) / (nArea / (AREA * AREA)) : null;
  return {
    ...f, district: districtOf(Number(f.lat), Number(f.lng)), near, all, total, prio, groups, st, nNear, nArea, density,
    nearest: near.filter(in4).sort((a, b) => a.m - b.m).slice(0, 6),
    around: all.filter((e) => in4(e) && e.m > R).sort((a, b) => a.m - b.m).slice(0, 3),
  };
});

// ---- The whole portfolio ----
const sumOf = (key, part) => props.reduce((a, p) => a + p[part][key], 0);
const totWeek = sumOf('week', 'total');
const totLast = sumOf('last', 'total');
const tot4 = sumOf('four', 'total');
const prio4 = sumOf('four', 'prio');
const countBy = (st) => props.filter((p) => p.st === st);
const kw = (data.kommunWeeks ?? []).filter((r) => r.w === data.vecka);
const kWeek = kw.reduce((a, r) => a + Number(r.n), 0);
const kPlaced = kw.reduce((a, r) => a + Number(r.placed), 0);
const kAll = (data.kommunWeeks ?? []).reduce((a, r) => a + Number(r.n), 0);
const kAllPlaced = (data.kommunWeeks ?? []).reduce((a, r) => a + Number(r.placed), 0);

// An event near two buildings counts once in the portfolio's time of day
const seen = new Set();
const areaEvents = events.filter((e) => { const k = `${e.t}|${e.title}`; if (seen.has(k)) return false; seen.add(k); return true; });
const BLOCKS = [0, 4, 8, 12, 16, 20];
const blockOf = (e) => Math.floor(Number(e.t.slice(11, 13)) / 4);
const blocks = BLOCKS.map((h, i) => ({
  h,
  prio: areaEvents.filter((e) => blockOf(e) === i && isPrio(e.cat)).length,
  other: areaEvents.filter((e) => blockOf(e) === i && !isPrio(e.cat)).length,
}));
const prioAll = areaEvents.filter((e) => isPrio(e.cat));
const nightOf = (e) => { const h = Number(e.t.slice(11, 13)); return h >= 22 || h < 6; };
const prioNight = prioAll.filter(nightOf).length;
const firesNear = areaEvents.filter((e) => e.g === 'brand' && in4(e));

// ---- Sentences ----
const names = (ps) => list(ps.map((p) => p.namn));
const n = (x, one, many) => `${fmt(x)} ${x === 1 ? one : many}`;
const summary = [
  `${n(totWeek, 'händelse', 'händelser')} inom ${R} meter från era ${props.length} fastigheter vecka ${weekNo}, mot ${fmt(totLast)} veckan före.`,
  countBy('okat').length ? `Ökat vid ${names(countBy('okat'))}.` : 'Ingen fastighet hade fler händelser än vanligt.',
  countBy('lugnt').length === props.length ? 'Lugnt vid alla fastigheter.'
    : countBy('lugnt').length ? `Lugnt vid ${names(countBy('lugnt'))}.` : '',
  prio4 ? `De senaste fyra veckorna var ${n(prio4, 'händelse', 'händelser')} nära husen bränder, skadegörelse eller inbrott.`
    : 'Inga bränder, ingen skadegörelse och inga inbrott nära husen de senaste fyra veckorna.',
  prioAll.length >= FEW ? `Av bränderna, skadegörelsen och inbrotten inom ${fmt(AREA / 1000)} km skedde ${fmt(prioNight)} av ${fmt(prioAll.length)} mellan 22 och 06.` : '',
].filter(Boolean);

// ---- Questions for the security company, from what the numbers show ----
const questions = [];
for (const p of countBy('okat')) {
  const kinds = p.groups.filter((g) => g.week > 0).map((g) => lower(g.label));
  questions.push(`${p.namn}: ${n(p.total.week, 'händelse', 'händelser')} inom ${R} meter vecka ${weekNo} (${lower(list(kinds))}), mot ${fmt1(p.total.avg)} en vanlig vecka. Kan ni lägga till ronder där de närmaste veckorna, och vilka tider?`);
}
if (firesNear.length) {
  const nights = firesNear.filter(nightOf).length;
  questions.push(`${n(firesNear.length, 'brand', 'bränder')} inom ${fmt(AREA / 1000)} km från husen de senaste fyra veckorna, ${fmt(nights)} av dem mellan 22 och 06. Kontrollerar ni soprum, källare, garage och brännbart material vid entréerna på kvällsronden?`);
}
const damage = props.filter((p) => p.groups.find((g) => g.id === 'skadegorelse').four > 0);
if (damage.length) questions.push(`Skadegörelse nära ${names(damage)}. Stämmer det med era egna rapporter? Skadegörelse som inte polisanmäls syns inte här.`);
const breakins = props.filter((p) => p.groups.find((g) => g.id === 'inbrott').four > 0);
if (breakins.length) questions.push(`Inbrott nära ${names(breakins)}. Har ni sett fler larm från källarförråd, cykelrum eller garage?`);
const blasts = props.filter((p) => p.groups.find((g) => g.id === 'sprangning').four > 0);
if (blasts.length) questions.push(`Skjutningar eller sprängningar nära ${names(blasts)}. Vilka rutiner har ni för entréer och boende efter en sådan händelse?`);
questions.push('Vilka av era larm och utryckningar de senaste fyra veckorna hände vid samma tid och plats som händelserna i rapporten?');
questions.push('Finns det händelser vid husen som ni känner till men som inte syns här? Det visar hur mycket som aldrig når Polisens lista.');

// ---- Charts and pieces ----
const PRIO = C.accent;
const OTHER = C.now;
const pill = (st) => `<span class="pill ${st}">${STATUS[st]}</span>`;
const num = (x, avg = false) => `<td class="${(avg ? x * ordinaryWeeks : x) < FEW ? 'few' : ''}">${avg ? fmt1(x) : fmt(x)}</td>`;

function clockChart() {
  const w = 680, h = 170, left = 30, bottom = 24, top = 16;
  const max = Math.max(...blocks.map((b) => b.prio + b.other), 1);
  const step = (w - left) / blocks.length;
  const bw = Math.min(64, step - 20);
  const y = (v) => top + (h - top - bottom) * (1 - v / max);
  const bar = (x, from, to, color) => {
    if (to <= from) return '';
    const y1 = y(to), y0 = y(from), ht = y0 - y1 - 2;
    return ht > 0 ? `<rect x="${x}" y="${y1}" width="${bw}" height="${ht}" rx="3" fill="${color}"/>` : '';
  };
  const bars = blocks.map((b, i) => {
    const x = left + i * step + (step - bw) / 2;
    const tot = b.prio + b.other;
    return `${bar(x, 0, b.prio, PRIO)}${bar(x, b.prio, tot, OTHER)}
      ${tot ? `<text x="${x + bw / 2}" y="${y(tot) - 5}" text-anchor="middle" class="v">${fmt(tot)}</text>` : ''}
      <text x="${x + bw / 2}" y="${h - 8}" text-anchor="middle" class="ax">${String(b.h).padStart(2, '0')}–${String((b.h + 4) % 24).padStart(2, '0')}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%"><line x1="${left}" x2="${w}" y1="${h - bottom}" y2="${h - bottom}" stroke="${C.grid}"/>${bars}</svg>`;
}
const key = (color, text) => `<span class="key"><svg width="12" height="12"><rect width="12" height="12" rx="3" fill="${color}"/></svg>${text}</span>`;

// Polisen's title already says when and what ("24 november 23.44, Brand, Malmö")
const eventLine = (e) => {
  const text = /^\d/.test(e.title) ? e.title : `${when(e.t)}, ${e.title}`;
  return `<li><span class="dist">${fmt(e.m)} m</span>${isPrio(e.cat) ? `<b>${esc(text)}</b>` : esc(text)}</li>`;
};

function compareText(p) {
  if (p.density === null) {
    return `<p class="note few-text">Inom ${R} m: ${n(p.nNear, 'händelse', 'händelser')} sedan ${sinceText}. Inom ${fmt(AREA / 1000)} km: ${fmt(p.nArea)}. För få för att jämföra med området runt omkring.</p>`;
  }
  const verdict = p.density >= 1.5 ? `${fmt1(p.density)} gånger så tätt som i området runt omkring`
    : p.density <= 0.67 ? 'glesare än i området runt omkring' : 'ungefär lika tätt som i området runt omkring';
  return `<p class="note">Inom ${R} m: ${fmt(p.nNear)} händelser sedan ${sinceText}, per kvadratkilometer ${verdict} (${fmt(p.nArea)} händelser inom ${fmt(AREA / 1000)} km).</p>`;
}

const head = (p) => `<div class="card-head"><div><h3>${esc(p.namn)}</h3><span class="muted">${p.district ? `${esc(p.district)}, ` : ''}${esc(K)}</span></div>${pill(p.st)}</div>`;

function propertyCard(p) {
  // Nothing within the radius since the start: one line, and the nearest events outside it
  if (!p.nNear) {
    return `<section class="card">${head(p)}
  <p class="few-text">Inga händelser inom ${R} m sedan ${sinceText}. Inom ${fmt(AREA / 1000)} km: ${n(p.nArea, 'händelse', 'händelser')}.</p>
  ${p.around.length ? `<p class="label">Närmast utanför, senaste fyra veckorna</p><ul class="list">${p.around.map(eventLine).join('')}</ul>` : ''}
</section>`;
  }
  return `<section class="card">
  ${head(p)}
  <table>
    <tr><th>Inom ${R} m</th><th>Vecka ${weekNo}</th><th>Veckan före</th><th>4 veckor</th><th>Vanlig vecka</th></tr>
    ${p.groups.filter((g) => g.prio || g.four || g.avg).map((g) => `<tr class="${g.prio ? 'prio' : ''}"><td>${esc(g.label)}</td>${num(g.week)}${num(g.last)}${num(g.four)}${num(g.avg, true)}</tr>`).join('')}
    <tr class="sum"><td>Alla</td>${num(p.total.week)}${num(p.total.last)}${num(p.total.four)}${num(p.total.avg, true)}</tr>
  </table>
  <p class="label">Närmast huset, senaste fyra veckorna</p>
  <ul class="list">${p.nearest.length ? p.nearest.map(eventLine).join('')
    : `<li class="muted">Inga händelser inom ${R} m.${p.around.length ? ` Närmast utanför:` : ''}</li>${p.around.map(eventLine).join('')}`}</ul>
  ${compareText(p)}
</section>`;
}

// ---- Page ----
const title = `Fastighetsrapport vecka ${weekNo}`;
const html = `<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: A4; margin: 16mm 15mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; color: ${C.ink}; font-size: 10.5pt; line-height: 1.45; margin: 0; background: #fff; }
  h1 { font-size: 26pt; margin: 0; letter-spacing: -0.02em; }
  h2 { font-size: 13.5pt; margin: 22px 0 4px; }
  h2 + .sub { color: ${C.muted}; margin: 0 0 10px; font-size: 9.5pt; }
  h3 { font-size: 12pt; margin: 0; }
  .muted { color: ${C.muted}; font-size: 9pt; }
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
  .thin { border-left: 3px solid ${C.accent}; padding: 6px 12px; font-size: 9.5pt; margin: 10px 0; }
  svg text { font-family: inherit; }
  svg .ax { font-size: 9px; fill: ${C.muted}; }
  svg .v { font-size: 10px; fill: ${C.ink}; font-weight: 600; }
  .keys { display: flex; gap: 16px; font-size: 8.5pt; color: ${C.muted}; margin: 4px 0 8px; }
  .key { display: inline-flex; align-items: center; gap: 5px; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th { text-align: right; font-weight: 600; color: ${C.muted}; border-bottom: 1px solid ${C.ink}; padding: 5px 6px; }
  th:first-child, td:first-child { text-align: left; }
  td { text-align: right; padding: 4px 6px; border-bottom: 1px solid ${C.grid}; font-variant-numeric: tabular-nums; }
  td.few { color: ${C.faint}; }
  tr.prio td:first-child { font-weight: 600; }
  tr.sum td { border-top: 1px solid ${C.ink}; font-weight: 600; }
  tr.sum td.few { font-weight: 400; }
  .pill { display: inline-block; border-radius: 99px; padding: 2px 10px; font-size: 8.5pt; font-weight: 600; white-space: nowrap; }
  .pill.okat { background: #fde7dc; color: #9a3412; }
  .pill.vanligt { background: #eef0f3; color: ${C.muted}; }
  .pill.lugnt { background: #e3f0fb; color: #1d5fa8; }
  .card { border: 1px solid ${C.grid}; border-radius: 10px; padding: 12px 14px; margin: 0 0 14px; break-inside: avoid; }
  .card-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; }
  .label { font-weight: 600; margin: 10px 0 2px; font-size: 9.5pt; }
  .list { margin: 0; padding: 0; list-style: none; font-size: 9pt; }
  .list li { padding: 3px 0; border-bottom: 1px solid ${C.grid}; }
  .list .dist { color: ${C.muted}; display: inline-block; width: 52px; }
  .note { color: ${C.muted}; font-size: 8.5pt; margin: 8px 0 0; }
  .few-text { color: ${C.faint}; }
  .qs { margin: 0; padding-left: 18px; }
  .qs li { margin: 0 0 6px; }
  .block { break-inside: avoid; }
  .break { break-before: page; }
  .about p { margin: 0 0 6px; }
  ${data.demo ? `body::before { content: 'EXEMPEL MED PÅHITTADE SIFFROR'; position: fixed; top: 45%; left: 0; right: 0; text-align: center; font-size: 30pt; font-weight: 800; color: rgba(194,65,12,0.18); transform: rotate(-24deg); }` : ''}
</style></head><body>

<section>
  <div class="brand"><b>CRIMEALERT · FASTIGHETSRAPPORT</b><span>Underlag: ${esc(list(sources.map((s) => lower(SOURCES[s] ?? s))))}</span></div>
  <h1>${esc(title)}</h1>
  <p class="lead">${esc(data.kund ?? `${props.length} fastigheter i ${K}`)} · ${esc(weekSpan)} · händelser inom ${R} meter från varje hus</p>

  <div class="tiles">
    <div class="tile"><div class="n">${fmt(totWeek)}</div><div class="t">händelser vecka ${weekNo}</div></div>
    <div class="tile"><div class="n">${fmt(totLast)}</div><div class="t">veckan före</div></div>
    <div class="tile"><div class="n">${fmt(tot4)}</div><div class="t">senaste fyra veckorna</div></div>
    <div class="tile"><div class="n">${fmt(prio4)}</div><div class="t">bränder, skadegörelse och inbrott på fyra veckor</div></div>
  </div>

  <div class="summary">${summary.map((s) => `<p>${esc(s)}</p>`).join('')}</div>

  <h2>Alla fastigheter</h2>
  <p class="sub">Händelser inom ${R} meter. En vanlig vecka är snittet sedan ${sinceText}.</p>
  <table>
    <tr><th>Fastighet</th><th>Vecka ${weekNo}</th><th>Veckan före</th><th>4 veckor</th><th>Vanlig vecka</th><th>Brand, skadegörelse, inbrott (4 v)</th><th>Läge</th></tr>
    ${props.map((p) => `<tr><td>${esc(p.namn)}</td>${num(p.total.week)}${num(p.total.last)}${num(p.total.four)}${num(p.total.avg, true)}${num(p.prio.four)}<td>${pill(p.st)}</td></tr>`).join('')}
  </table>
  <p class="note">Ökat: minst 2 händelser och fler än dubbelt så många som en vanlig vecka, för alla händelser eller för bränder, skadegörelse och inbrott. Lugnt: inga händelser, eller högst hälften av det vanliga. Annars som vanligt. Grå siffror bygger på färre än ${FEW} händelser och säger lite.</p>

  <div class="thin">Underlaget är tunt. Vecka ${weekNo} angav Polisen gata eller stadsdel för ${fmt(kPlaced)} av ${fmt(kWeek)} händelser i ${esc(K)} (${fmt(kAllPlaced)} av ${fmt(kAll)} sedan ${sinceText}). Bara de kan mätas från ett hus. Övriga händelser kan ha skett nära era fastigheter utan att synas här.</div>
</section>

<div class="break"></div>
<h2>Fastighet för fastighet</h2>
<p class="sub">Fetstil är bränder, skadegörelse och inbrott. Rubriken är Polisens och säger när det hände. Avståndet gäller till platsen Polisen angett.</p>
${props.map(propertyCard).join('')}

<section class="block">
  <h2>När på dygnet det händer</h2>
  <p class="sub">Alla händelser inom ${fmt(AREA / 1000)} km från någon av fastigheterna sedan ${sinceText}, per fyra timmar. En händelse nära två hus räknas en gång.</p>
  <div class="keys">${key(PRIO, 'Brand, skadegörelse och inbrott')}${key(OTHER, 'Annat')}</div>
  ${clockChart()}
  <table style="margin-top:6px">
    <tr><th>Klockan</th>${blocks.map((b) => `<th>${String(b.h).padStart(2, '0')}–${String((b.h + 4) % 24).padStart(2, '0')}</th>`).join('')}</tr>
    <tr><td>Brand, skadegörelse, inbrott</td>${blocks.map((b) => num(b.prio)).join('')}</tr>
    <tr><td>Annat</td>${blocks.map((b) => num(b.other)).join('')}</tr>
  </table>
</section>

<section class="block">
  <h2>Frågor till bevakningsbolaget</h2>
  <p class="sub">Utifrån veckans siffror. Ta med dem till nästa avstämning.</p>
  <ol class="qs">${questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>
</section>

<section class="block">
  <h2>Om underlaget</h2>
  <div class="about note">
    <p>Rapporten bygger på de händelser Polisen publicerar på polisen.se. Det är ett urval: Polisen skriver om det som är akut eller av allmänt intresse, inte om alla anmälda brott. Mycket skadegörelse och många inbrott i källare anmäls men publiceras aldrig som händelse.</p>
    <p>Bara händelser där Polisen angett gata eller stadsdel räknas, eftersom bara de kan mätas från ett hus. Platsen är ungefärlig. Avståndet gäller till den plats Polisen angett, inte till den exakta adressen.</p>
    <p>Tiden är när händelsen skedde enligt Polisens rubrik. Trafikolyckor, trafikkontroller och rattfylleri räknas inte. Polisens dagliga sammanfattningar räknas inte.</p>
    <p>Polisens dygnslistor med alla anmälda brott är på väg. När de finns kommer de med i samma rapport, och siffrorna per hus blir mycket säkrare.</p>
    <p>Framtagen ${esc(data.made ?? '')} av CrimeAlert. Frågor om rapporten: svara på mejlet den kom med.</p>
  </div>
</section>
</body></html>`;

const htmlPath = output.replace(/\.pdf$/i, '') + '.html';
writeFileSync(htmlPath, html);
await toPdf(html, output, `CrimeAlert · ${title} · ${weekSpan}`);
console.log(`Klar: ${output} och ${htmlPath}`);
