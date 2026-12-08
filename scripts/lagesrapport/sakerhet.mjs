// Säkerhetsrapport as a PDF, for security companies: where and when property crime happens in one
// kommun, the night pattern, series of break-ins, the customer's own areas and how fast alerts come.
//   node --experimental-strip-types scripts/lagesrapport/sakerhet.mjs rapport.json rapport.pdf
// The JSON is the cell from sakerhet.sql (or sakerhet-demo.mjs for an example with made-up numbers).
// Writes rapport.html next to the PDF too, to look at in a browser.
import { writeFileSync } from 'node:fs';
import { DAYS, DAYS_SHORT, MONTHS, districtFinder, districtList, esc, fmt, km, list, lower, readCell, toPdf } from './common.mjs';

const [input, output = 'rapport.pdf'] = process.argv.slice(2);
if (!input) {
  console.error('Användning: node --experimental-strip-types scripts/lagesrapport/sakerhet.mjs rapport.json rapport.pdf');
  process.exit(1);
}
const data = readCell(input, 'rapport');
const K = data.kommun;
const M = data.month;
const P = data.prev;
const districts = districtList(K);
const districtOf = districtFinder(K);

const monthName = (m) => MONTHS[Number(m.slice(5, 7)) - 1];
const monthLong = (m) => `${monthName(m)} ${m.slice(0, 4)}`;
const pct = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);
const signed = (p) => (p === null ? '–' : `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)} %`);
const daysIn = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();

// ---- Kinds of events, as a security company talks about them; the first match wins ----
const GROUPS = [
  { id: 'larm', label: 'Larm', plural: 'larm', match: /larm/i },
  { id: 'inbrott', label: 'Inbrott', plural: 'inbrott', match: /inbrott|intrång|hemfrid/i },
  { id: 'fordon', label: 'Fordonsstöld', plural: 'fordonsstölder', match: /motorfordon/i },
  { id: 'stold', label: 'Stöld', plural: 'stölder', match: /stöld/i },
  { id: 'skada', label: 'Skadegörelse', plural: 'skadegörelser', match: /skadegörelse/i },
  { id: 'brand', label: 'Brand', plural: 'bränder', match: /brand/i },
  { id: 'ran', label: 'Rån', plural: 'rån', match: /^rån/i },
];
const groupOf = (cat) => GROUPS.find((g) => g.match.test(cat))?.id ?? null;
const groupLabel = (id) => GROUPS.find((g) => g.id === id).label;

// Night is 22.00–05.59
const NIGHT_FROM = 22;
const NIGHT_TO = 6;
const isNight = (h) => h >= NIGHT_FROM || h < NIGHT_TO;

// Series of break-ins: at least WAVE_MIN within WAVE_KM of the first one, within WAVE_DAYS
const WAVE_MIN = 3;
const WAVE_KM = 1;
const WAVE_DAYS = 7;
// ... and at least this many times as many as usual there in a week
const WAVE_TIMES_USUAL = 3;
const DAY_MS = 86400000;

const events = (data.events ?? [])
  .map((e) => {
    const at = new Date(`${e.t.replace(' ', 'T')}:00Z`);
    return {
      ...e,
      at: at.getTime(),
      m: e.t.slice(0, 7),
      day: e.t.slice(0, 10),
      h: at.getUTCHours(),
      d: (at.getUTCDay() + 6) % 7,
      group: groupOf(e.cat),
      lat: e.lat === null || e.lat === undefined ? null : Number(e.lat),
      lng: e.lng === null || e.lng === undefined ? null : Number(e.lng),
    };
  })
  .filter((e) => e.group);
const now = events.filter((e) => e.m === M);
const before = events.filter((e) => e.m === P);
const placed = (rows) => rows.filter((e) => e.lat !== null && e.lng !== null);
const timed = (rows) => rows.filter((e) => e.c !== false);
const share = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
// Months of different length are compared per day
const scale = daysIn(M) / daysIn(P);
const change = (a, b) => (a + b >= 20 ? pct(a, b * scale) : null);

// ---- When ----
function clockOf(rows) {
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const e of timed(rows)) grid[e.d][e.h] += 1;
  const byHour = Array.from({ length: 24 }, (_, h) => grid.reduce((a, row) => a + row[h], 0));
  const byDay = grid.map((row) => row.reduce((a, b) => a + b, 0));
  const total = byDay.reduce((a, b) => a + b, 0);
  const night = byHour.reduce((a, n, h) => a + (isNight(h) ? n : 0), 0);
  // The busiest three hours in a row, over midnight too
  let peak = { from: 0, n: -1 };
  for (let h = 0; h < 24; h += 1) {
    const n = [0, 1, 2].reduce((a, i) => a + byHour[(h + i) % 24], 0);
    if (n > peak.n) peak = { from: h, n };
  }
  const topDay = byDay.indexOf(Math.max(...byDay));
  return { grid, byHour, byDay, total, night, peak, topDay };
}
const hours = (from, n = 3) => `${String(from).padStart(2, '0')}–${String((from + n) % 24).padStart(2, '0')}`;
const clockAll = clockOf(now);
const groupRows = GROUPS.map((g) => {
  const rows = now.filter((e) => e.group === g.id);
  const prev = before.filter((e) => e.group === g.id);
  return { ...g, n: rows.length, prev: prev.length, clock: clockOf(rows) };
}).filter((g) => g.n + g.prev > 0);
const burglary = groupRows.find((g) => g.id === 'inbrott');

// ---- Where ----
const areaMap = new Map();
for (const e of placed(events)) {
  const name = districtOf(e.lat, e.lng);
  if (!name) continue;
  const a = areaMap.get(name) ?? { name, n: 0, prev: 0, night: 0, timed: 0, groups: {} };
  if (e.m === M) {
    a.n += 1;
    a.groups[e.group] = (a.groups[e.group] ?? 0) + 1;
    if (e.c !== false) {
      a.timed += 1;
      if (isNight(e.h)) a.night += 1;
    }
  } else if (e.m === P) a.prev += 1;
  areaMap.set(name, a);
}
const areas = [...areaMap.values()].filter((a) => a.n >= 2).sort((a, b) => b.n - a.n || b.prev - a.prev).slice(0, 12);
const areaRisers = [...areaMap.values()]
  .filter((a) => a.n >= 4 && a.n - a.prev * scale >= 3)
  .sort((a, b) => (b.n - b.prev * scale) - (a.n - a.prev * scale))
  .slice(0, 3);

// ---- Series of break-ins ----
const burglaries = placed(events).filter((e) => e.group === 'inbrott').sort((a, b) => a.at - b.at);
const candidates = burglaries.map((first) => burglaries.filter((e) =>
  e.at >= first.at && e.at - first.at <= WAVE_DAYS * DAY_MS && km(first.lat, first.lng, e.lat, e.lng) <= WAVE_KM));
const used = new Set();
const waves = [];
const monthEnd = Date.parse(`${M}-01T00:00:00Z`) + daysIn(M) * DAY_MS;
for (const c of candidates.filter((c) => c.length >= WAVE_MIN).sort((a, b) => b.length - a.length || a[0].at - b[0].at)) {
  if (c.some((e) => used.has(e)) || !c.some((e) => e.m === M)) continue;
  const lat = c.reduce((a, e) => a + e.lat, 0) / c.length;
  const lng = c.reduce((a, e) => a + e.lng, 0) / c.length;
  // How many break-ins there usually are within the same distance in a week, the series left out;
  // where there are many anyway, a few more is no series
  const others = burglaries.filter((e) => !c.includes(e) && km(lat, lng, e.lat, e.lng) <= WAVE_KM).length;
  const usual = (others / (daysIn(M) + daysIn(P) - WAVE_DAYS)) * 7;
  if (c.length < WAVE_TIMES_USUAL * usual) continue;
  c.forEach((e) => used.add(e));
  waves.push({
    events: c,
    lat,
    lng,
    area: districtOf(lat, lng) ?? 'okänt område',
    from: c[0].day,
    to: c.at(-1).day,
    night: timed(c).filter((e) => isNight(e.h)).length,
    usual,
    ongoing: monthEnd - c.at(-1).at <= 3 * DAY_MS,
  });
}
waves.sort((a, b) => a.events[0].at - b.events[0].at);

// ---- The customer's areas ----
const zones = (data.zones ?? []).map((z) => {
  const inside = (e) => e.lat !== null && km(Number(z.lat), Number(z.lng), e.lat, e.lng) <= Number(z.km);
  const rows = now.filter(inside);
  const prev = before.filter(inside);
  const groups = GROUPS.map((g) => ({ ...g, n: rows.filter((e) => e.group === g.id).length })).filter((g) => g.n);
  return {
    ...z,
    lat: Number(z.lat),
    lng: Number(z.lng),
    km: Number(z.km),
    rows,
    prev: prev.length,
    groups,
    night: timed(rows).filter((e) => isNight(e.h)).length,
    timed: timed(rows).length,
    waves: waves.filter((w) => km(Number(z.lat), Number(z.lng), w.lat, w.lng) <= Number(z.km) + WAVE_KM).length,
  };
});
const zoneAlerts = zones.reduce((a, z) => a + z.rows.length, 0);

// ---- How fast ----
const median = (xs) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
// Minutes from the event until CrimeAlert had it; rows stored days later were filled in afterwards
const waits = now.filter((e) => e.wait !== null && e.wait !== undefined).map((e) => Number(e.wait)).filter((x) => x >= 0 && x < 2 * 24 * 60);
const waitMedian = median(waits);
const within15 = share(waits.filter((x) => x <= 15).length, waits.length);
const within60 = share(waits.filter((x) => x <= 60).length, waits.length);
const minutes = (n) => (n < 90 ? `${fmt(n)} minuter` : `${(n / 60).toLocaleString('sv-SE', { maximumFractionDigits: 1 })} timmar`);

// ---- Sentences ----
const total = now.length;
const totalChange = pct(total, before.length * scale);
const nightShare = share(clockAll.night, clockAll.total);
const fmtDate = (day) => `${Number(day.slice(8, 10))} ${monthName(day)}`;
// "3–8 november", "28 oktober–2 november"
const span = (w) => (w.from === w.to ? fmtDate(w.from)
  : w.from.slice(0, 7) === w.to.slice(0, 7) ? `${Number(w.from.slice(8, 10))}–${fmtDate(w.to)}` : `${fmtDate(w.from)}–${fmtDate(w.to)}`);
// "3 nov 02.27"
const shortWhen = (e) => `${Number(e.t.slice(8, 10))} ${monthName(e.m).slice(0, 3)} ${e.t.slice(11, 13)}.${e.t.slice(14, 16)}`;
const biggest = [...waves].sort((a, b) => b.events.length - a.events.length)[0];
const summary = [
  `Polisen rapporterade ${fmt(total)} inbrott, larm, stölder, skadegörelser, bränder och rån i ${K} i ${monthName(M)}.`,
  totalChange === null ? '' : Math.abs(totalChange) < 5
    ? `Det är ungefär lika många som i ${monthName(P)}.`
    : `Det är ${Math.abs(totalChange)} procent ${totalChange > 0 ? 'fler' : 'färre'} per dag än i ${monthName(P)}.`,
  clockAll.total ? `${nightShare} procent hände på natten, mellan klockan 22 och 06.${burglary?.clock.total ? ` För inbrott var det ${share(burglary.clock.night, burglary.clock.total)} procent.` : ''}` : '',
  burglary?.clock.total ? `Flest inbrott kom på ${DAYS[burglary.clock.topDay]}ar och klockan ${hours(burglary.clock.peak.from)}.` : '',
  areas.length ? `Av händelserna med känd plats skedde flest i ${list(areas.slice(0, 3).map((a) => a.name))}.` : '',
  waves.length
    ? `Vi hittade ${waves.length === 1 ? 'en inbrottsserie' : `${waves.length} inbrottsserier`}. ${waves.length === 1 ? 'Den' : 'Den största'} var i ${biggest.area} med ${biggest.events.length} inbrott ${span(biggest)}.`
    : 'Vi hittade ingen inbrottsserie.',
  zones.length ? `I era ${zones.length} områden kom ${fmt(zoneAlerts)} händelser. Det hade blivit lika många notiser i appen.` : '',
].filter(Boolean);

// ---- Charts (inline SVG) ----
const C = { ink: '#1b1f24', muted: '#5f6670', faint: '#9aa1ab', grid: '#e7e9ec', now: '#257de0', day: '#c3c8cf', zone: '#c2410c', paper: '#f7f8fa' };
// One hue, light to dark (sequential)
const shade = (n, max) => {
  if (!n) return '#f3f5f7';
  const t = 0.15 + 0.85 * (n / max);
  const mix = (a, b) => Math.round(a + (b - a) * t);
  return `rgb(${mix(222, 12)},${mix(235, 74)},${mix(250, 150)})`;
};

function heatmap(grid) {
  const w = 680, left = 40, top = 6, cell = (w - left) / 24, ch = 20;
  const max = Math.max(...grid.flat(), 1);
  const cells = grid.map((row, d) => row.map((n, hr) =>
    `<rect x="${left + hr * cell + 1}" y="${top + d * ch + 1}" width="${cell - 2}" height="${ch - 2}" rx="2" fill="${shade(n, max)}"/>`).join('')
    + `<text x="${left - 6}" y="${top + d * ch + 14}" text-anchor="end" class="ax">${DAYS_SHORT[d]}</text>`).join('');
  const night = [[0, NIGHT_TO], [NIGHT_FROM, 24]].map(([a, b]) =>
    `<line x1="${left + a * cell + 1}" x2="${left + b * cell - 1}" y1="${top + 7 * ch + 3}" y2="${top + 7 * ch + 3}" stroke="${C.ink}" stroke-width="2"/>`).join('');
  const hrs = [0, 3, 6, 9, 12, 15, 18, 21].map((hr) => `<text x="${left + hr * cell + cell / 2}" y="${top + 7 * ch + 16}" text-anchor="middle" class="ax">${String(hr).padStart(2, '0')}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${top + 7 * ch + 22}" width="100%">${cells}${night}${hrs}</svg>`;
}

function hourChart(byHour) {
  const w = 680, h = 170, left = 30, bottom = 22, top = 16;
  const max = Math.max(...byHour, 1);
  const step = (w - left) / 24;
  const bw = step - 6;
  const y = (n) => top + (h - top - bottom) * (1 - n / max);
  const labelled = new Set(byHour.map((n, i) => ({ n, i })).sort((a, b) => b.n - a.n).slice(0, 3).filter((x) => x.n).map((x) => x.i));
  const bars = byHour.map((n, hr) => {
    const x = left + hr * step + 3;
    const yy = y(n);
    const ht = h - bottom - yy;
    const bar = ht > 4
      ? `<path d="M${x},${h - bottom} v${-(ht - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${ht - 4} z" fill="${isNight(hr) ? C.now : C.day}"/>`
      : `<rect x="${x}" y="${h - bottom - Math.max(ht, 1)}" width="${bw}" height="${Math.max(ht, 1)}" fill="${isNight(hr) ? C.now : C.day}"/>`;
    return `${bar}${labelled.has(hr) ? `<text x="${x + bw / 2}" y="${yy - 4}" text-anchor="middle" class="v">${fmt(n)}</text>` : ''}
      ${hr % 3 === 0 ? `<text x="${x + bw / 2}" y="${h - 7}" text-anchor="middle" class="ax">${String(hr).padStart(2, '0')}</text>` : ''}`;
  }).join('');
  const grid = [0, Math.round(max / 2), max].map((t) => `<line x1="${left}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="${C.grid}"/><text x="${left - 6}" y="${y(t) + 3}" text-anchor="end" class="ax">${fmt(t)}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%">${grid}${bars}</svg>`;
}

// Squares of CELL_KM with the month's events, the districts with most of them named, and the customer's areas as rings
const CELL_KM = 0.5;
function map(rows) {
  const pts = placed(rows);
  if (!pts.length) return '';
  const lats = pts.map((e) => e.lat).sort((a, b) => a - b);
  const lngs = pts.map((e) => e.lng).sort((a, b) => a - b);
  const q = (xs, p) => xs[Math.min(xs.length - 1, Math.max(0, Math.round((xs.length - 1) * p)))];
  // Leave out the odd event far away, keep the customer's areas in view
  let [s, n, wst, e] = [q(lats, 0.02), q(lats, 0.98), q(lngs, 0.02), q(lngs, 0.98)];
  for (const z of zones) {
    const dLat = z.km / 111.2, dLng = z.km / (111.2 * Math.cos((z.lat * Math.PI) / 180));
    s = Math.min(s, z.lat - dLat); n = Math.max(n, z.lat + dLat); wst = Math.min(wst, z.lng - dLng); e = Math.max(e, z.lng + dLng);
  }
  const pad = 0.008;
  s -= pad; n += pad; wst -= pad * 1.6; e += pad * 1.6;
  const kx = 111.2 * Math.cos((((s + n) / 2) * Math.PI) / 180);
  const widthKm = (e - wst) * kx, heightKm = (n - s) * 111.2;
  const W = 680, H = Math.min(330, (W * heightKm) / widthKm);
  const px = Math.min(W / widthKm, H / heightKm);
  const offX = (W - widthKm * px) / 2;
  const X = (lng) => offX + (lng - wst) * kx * px;
  const Y = (lat) => (n - lat) * 111.2 * px;
  const cells = new Map();
  for (const p of pts) {
    const cx = Math.floor(((p.lng - wst) * kx) / CELL_KM), cy = Math.floor(((n - p.lat) * 111.2) / CELL_KM);
    if (cx < 0 || cy < 0 || cx * CELL_KM > widthKm || cy * CELL_KM > heightKm) continue;
    const key = `${cx},${cy}`;
    cells.set(key, (cells.get(key) ?? 0) + 1);
  }
  const max = Math.max(...cells.values(), 1);
  const size = CELL_KM * px;
  const squares = [...cells.entries()].map(([key, count]) => {
    const [cx, cy] = key.split(',').map(Number);
    return `<rect x="${offX + cx * size + 1}" y="${cy * size + 1}" width="${size - 2}" height="${size - 2}" rx="2" fill="${shade(count, max)}"/>`;
  }).join('');
  const named = new Set(areas.slice(0, 8).map((a) => a.name).filter((name) => !zones.some((z) => z.name.startsWith(name))));
  const labels = districts.filter(([name]) => named.has(name)).map(([name, lat, lng]) =>
    `<text x="${X(lng)}" y="${Y(lat)}" text-anchor="middle" class="place">${esc(name)}</text>`).join('');
  // Numbered, with the names in the key above the map, so they never cover a district's name
  const rings = zones.map((z, i) => {
    const r = z.km * px, tx = X(z.lng) + r * 0.71, ty = Y(z.lat) - r * 0.71;
    return `<circle cx="${X(z.lng)}" cy="${Y(z.lat)}" r="${r}" fill="none" stroke="${C.zone}" stroke-width="2" stroke-dasharray="5 3"/>
    <circle cx="${tx}" cy="${ty}" r="8" fill="${C.zone}"/><text x="${tx}" y="${ty + 3.5}" text-anchor="middle" class="num">${i + 1}</text>`;
  }).join('');
  const bar = `<line x1="${W - 12 - px}" x2="${W - 12}" y1="${H - 12}" y2="${H - 12}" stroke="${C.ink}" stroke-width="2"/><text x="${W - 12 - px / 2}" y="${H - 18}" text-anchor="middle" class="ax">1 km</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%"><rect width="${W}" height="${H}" rx="8" fill="${C.paper}"/>${squares}${rings}${labels}${bar}</svg>`;
}

function waveChart() {
  if (!waves.length) return '';
  const w = 680, left = 150, rowH = 26, top = 4;
  const start = Date.parse(`${M}-01T00:00:00Z`) - 7 * DAY_MS;
  const end = Date.parse(`${M}-01T00:00:00Z`) + daysIn(M) * DAY_MS;
  const x = (t) => left + ((t - start) / (end - start)) * (w - left - 10);
  const rows = waves.map((wv, i) => {
    const y = top + i * rowH + rowH / 2;
    const first = Math.max(wv.events[0].at, start);
    return `<text x="0" y="${y + 4}" class="lbl">${esc(wv.area)}, ${esc(span(wv).replace(/ ([a-zåäö]{3})[a-zåäö]*/g, ' $1'))}</text>
      <line x1="${x(first)}" x2="${x(wv.events.at(-1).at)}" y1="${y}" y2="${y}" stroke="${C.day}" stroke-width="2"/>
      ${wv.events.filter((e) => e.at >= start).map((e) => `<circle cx="${x(e.at)}" cy="${y}" r="5" fill="${e.c !== false && isNight(e.h) ? C.now : C.day}" stroke="#fff" stroke-width="2"/>`).join('')}`;
  }).join('');
  const ticks = [];
  for (let t = Date.parse(`${M}-01T00:00:00Z`); t < end; t += 7 * DAY_MS) {
    const d = new Date(t);
    ticks.push(`<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${top + waves.length * rowH}" stroke="${C.grid}"/><text x="${x(t)}" y="${top + waves.length * rowH + 14}" text-anchor="middle" class="ax">${d.getUTCDate()} ${monthName(M).slice(0, 3)}</text>`);
  }
  return `<svg viewBox="0 0 ${w} ${top + waves.length * rowH + 20}" width="100%">${ticks.join('')}${rows}</svg>`;
}

const legendSwatch = (color, text, kind = 'box') => `<span class="key">${
  kind === 'line' ? `<svg width="14" height="10"><line x1="0" x2="14" y1="5" y2="5" stroke="${color}" stroke-width="2"/></svg>`
  : kind === 'ring' ? `<svg width="14" height="14"><circle cx="7" cy="7" r="5" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 2"/></svg>`
  : kind === 'dot' ? `<svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="${color}"/></svg>`
  : `<svg width="12" height="12"><rect width="12" height="12" rx="3" fill="${color}"/></svg>`}${text}</span>`;

// ---- Page ----
const pctCell = (n, of) => (of >= 5 ? `${share(n, of)} %` : '–');
const topGroup = (a) => Object.entries(a.groups).sort((x, y) => y[1] - x[1])[0]?.[0];
const html = `<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><title>Säkerhetsrapport ${esc(K)} ${monthLong(M)}</title>
<style>
  @page { size: A4; margin: 16mm 15mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; color: ${C.ink}; font-size: 10.5pt; line-height: 1.45; margin: 0; background: #fff; }
  h1 { font-size: 26pt; margin: 0; letter-spacing: -0.02em; }
  h2 { font-size: 13.5pt; margin: 22px 0 4px; }
  h2 + .sub { color: ${C.muted}; margin: 0 0 10px; font-size: 9.5pt; }
  h3 { font-size: 11pt; margin: 14px 0 4px; }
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
  svg .place { font-size: 10px; font-weight: 600; fill: ${C.ink}; paint-order: stroke; stroke: #fff; stroke-width: 3px; }
  svg .num { font-size: 10px; font-weight: 700; fill: #fff; }
  .keys { display: flex; gap: 16px; font-size: 8.5pt; color: ${C.muted}; margin: 4px 0 8px; }
  .key { display: inline-flex; align-items: center; gap: 5px; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th { text-align: right; font-weight: 600; color: ${C.muted}; border-bottom: 1px solid ${C.ink}; padding: 5px 6px; }
  th:first-child, td:first-child { text-align: left; }
  td { text-align: right; padding: 5px 6px; border-bottom: 1px solid ${C.grid}; font-variant-numeric: tabular-nums; }
  td.me { font-weight: 700; }
  td.zero { color: ${C.faint}; }
  .list { margin: 0; padding: 0; list-style: none; font-size: 9.5pt; }
  .list li { padding: 4px 0; border-bottom: 1px solid ${C.grid}; }
  .note { color: ${C.muted}; font-size: 8.5pt; }
  .wave { border: 1px solid ${C.grid}; border-radius: 8px; padding: 10px 14px; margin: 8px 0; break-inside: avoid; }
  .wave .head { display: flex; justify-content: space-between; gap: 12px; }
  .when { margin: 0; font-size: 9pt; }
  .wave .tag { font-size: 8pt; font-weight: 700; color: ${C.zone}; border: 1px solid ${C.zone}; border-radius: 4px; padding: 0 5px; white-space: nowrap; }
  .zone-card { border: 1px solid ${C.grid}; border-left: 3px solid ${C.zone}; border-radius: 8px; padding: 10px 14px; margin: 8px 0; break-inside: avoid; }
  .facts { display: flex; gap: 22px; margin: 6px 0; font-size: 9.5pt; }
  .facts b { font-size: 13pt; display: block; }
  .block { break-inside: avoid; }
  .break { break-before: page; }
  .about p { margin: 0 0 6px; }
  ${data.demo ? `body::before { content: 'EXEMPEL MED PÅHITTADE SIFFROR'; position: fixed; top: 45%; left: 0; right: 0; text-align: center; font-size: 30pt; font-weight: 800; color: rgba(194,65,12,0.18); transform: rotate(-24deg); }` : ''}
</style></head><body>

<section>
  <div class="brand"><b>CRIMEALERT · SÄKERHETSRAPPORT</b><span>Underlag: Polisens publicerade händelser</span></div>
  <h1>${esc(K)}, ${monthLong(M)}</h1>
  <p class="lead">Var och när inbrott, larm, stölder, skadegörelse, bränder och rån händer. För planering av bevakning och ronder.</p>

  <div class="tiles">
    <div class="tile"><div class="n">${fmt(total)}</div><div class="t">händelser i ${monthName(M)}</div></div>
    <div class="tile"><div class="n">${signed(totalChange)}</div><div class="t">per dag mot ${monthName(P)}</div></div>
    <div class="tile"><div class="n">${nightShare} %</div><div class="t">på natten, klockan 22–06</div></div>
    <div class="tile"><div class="n">${fmt(waves.length)}</div><div class="t">inbrottsserier</div></div>
  </div>

  <div class="summary">${summary.map((t) => `<p>${esc(t)}</p>`).join('')}</div>

  <h2>Var det händer</h2>
  <p class="sub">Händelser i ${monthName(M)} där Polisen angett gata eller stadsdel (${fmt(placed(now).length)} av ${fmt(total)}), i rutor om ${fmt(CELL_KM * 1000)} × ${fmt(CELL_KM * 1000)} meter. Mörkare ruta betyder fler händelser.</p>
  ${zones.length ? `<div class="keys">${zones.map((z, i) => legendSwatch(C.zone, `${i + 1} ${esc(z.name)}`, 'ring')).join('')}</div>` : ''}
  ${map(now)}
</section>

<section class="block">
  <h2>Stadsdelar</h2>
  <p class="sub">De stadsdelar med flest händelser i ${monthName(M)}. Natt är klockan 22–06.</p>
  <table>
    <tr><th>Stadsdel</th><th>Totalt</th><th>Inbrott</th><th>Stöld</th><th>Skadegörelse</th><th>Brand</th><th>Rån</th><th>Natt</th><th>${monthName(P)}</th></tr>
    ${areas.map((a) => {
      const g = (...ids) => ids.reduce((s, id) => s + (a.groups[id] ?? 0), 0);
      const cell = (n) => `<td class="${n ? '' : 'zero'}">${fmt(n)}</td>`;
      return `<tr><td>${esc(a.name)}</td><td class="me">${fmt(a.n)}</td>${cell(g('inbrott'))}${cell(g('stold', 'fordon'))}${cell(g('skada'))}${cell(g('brand'))}${cell(g('ran'))}<td>${pctCell(a.night, a.timed)}</td><td>${fmt(a.prev)}</td></tr>`;
    }).join('')}
  </table>
  ${areaRisers.length ? `<p class="note" style="margin-top:8px">Ökat mest mot ${monthName(P)}: ${esc(list(areaRisers.map((a) => `${a.name} (${fmt(a.n)} mot ${fmt(a.prev)})`)))}.</p>` : ''}
</section>

<section class="block">
  <h2>När det händer</h2>
  <p class="sub">Alla händelser i ${monthName(M)} per veckodag och timme. Mörkare ruta betyder fler. Strecket under visar natten, klockan 22–06.</p>
  ${heatmap(clockAll.grid)}
</section>

<section class="block">
  <h2>Nattmönster</h2>
  <p class="sub">Händelser per timme i ${monthName(M)}. Blått är natt, klockan 22–06.</p>
  <div class="keys">${legendSwatch(C.now, 'Natt')}${legendSwatch(C.day, 'Dag och kväll')}</div>
  ${hourChart(clockAll.byHour)}
  <table style="margin-top:10px">
    <tr><th>Typ</th><th>${monthName(M)}</th><th>Mot ${monthName(P)}</th><th>Natt</th><th>Vanligaste tid</th><th>Vanligaste dag</th></tr>
    ${groupRows.map((g) => `<tr><td>${esc(g.label)}</td><td class="me">${fmt(g.n)}</td><td>${signed(change(g.n, g.prev))}</td><td>${pctCell(g.clock.night, g.clock.total)}</td><td>${g.clock.total >= 5 ? `kl. ${hours(g.clock.peak.from)}` : '–'}</td><td>${g.clock.total >= 5 ? DAYS[g.clock.topDay] : '–'}</td></tr>`).join('')}
  </table>
  <p class="note">Förändring visas bara när det finns minst 20 händelser att jämföra. Vanligaste tid är de tre timmar i följd med flest händelser.</p>
</section>

<section class="block">
  <h2>Inbrottsserier</h2>
  <p class="sub">Minst ${WAVE_MIN} inbrott inom ${fmt(WAVE_KM)} kilometer på ${WAVE_DAYS} dagar, med minst ett i ${monthName(M)}. Bara inbrott där Polisen angett gata eller stadsdel.</p>
  ${waves.length ? `<div class="keys">${legendSwatch(C.now, 'Inbrott på natten', 'dot')}${legendSwatch(C.day, 'Inbrott på dagen eller okänd tid', 'dot')}</div>${waveChart()}` : '<p>Inga serier den här månaden.</p>'}
  ${waves.map((w) => `<div class="wave">
    <div class="head"><b>${esc(w.area)}: ${fmt(w.events.length)} inbrott ${esc(span(w))}</b>${w.ongoing ? '<span class="tag">KAN PÅGÅ</span>' : ''}</div>
    <p class="note" style="margin:2px 0 6px">${fmt(w.night)} av ${fmt(w.events.length)} på natten. Vanligtvis ${w.usual < 1 ? 'färre än ett inbrott' : `cirka ${fmt(w.usual)} inbrott`} i veckan inom samma avstånd.</p>
    <p class="when">${esc(w.events.map((e) => `${shortWhen(e)} ${lower(e.cat)}`).join(' · '))}</p>
  </div>`).join('')}
</section>

${zones.length ? `<section>
  <h2>Era områden</h2>
  <p class="sub">Händelser i ${monthName(M)} inom den radie ni valt runt varje område. Varje händelse här hade blivit en notis i appen.</p>
  ${zones.map((z) => `<div class="zone-card">
    <b>${esc(z.name)}</b> <span class="note">inom ${z.km < 1 ? `${fmt(z.km * 1000)} m` : `${z.km.toLocaleString('sv-SE')} km`}</span>
    <div class="facts">
      <div><b>${fmt(z.rows.length)}</b>händelser</div>
      <div><b>${fmt(z.prev)}</b>i ${monthName(P)}</div>
      <div><b>${pctCell(z.night, z.timed)}</b>på natten</div>
      <div><b>${fmt(z.waves)}</b>${z.waves === 1 ? 'inbrottsserie' : 'inbrottsserier'} nära</div>
    </div>
    ${z.groups.length ? `<p class="note" style="margin:0 0 4px">${esc(z.groups.map((g) => `${g.label}: ${fmt(g.n)}`).join(' · '))}</p>` : ''}
    <p class="when">${z.rows.length ? `Senaste: ${esc(z.rows.slice(-6).reverse().map((e) => `${shortWhen(e)} ${lower(e.cat)}`).join(' · '))}` : 'Inga händelser med känd plats.'}</p>
  </div>`).join('')}
</section>` : ''}

<section class="block">
  <h2>Notiser i appen</h2>
  <p class="sub">Tid från händelsen, enligt Polisens rubrik, tills CrimeAlert hade den, i ${monthName(M)}.</p>
  ${waitMedian !== null ? `<div class="facts">
    <div><b>${minutes(waitMedian)}</b>i mitten (median)</div>
    <div><b>${within15} %</b>inom 15 minuter</div>
    <div><b>${within60} %</b>inom en timme</div>
  </div>` : ''}
  <p>Med CrimeAlert-appen får era väktare en notis när Polisen rapporterar en händelse nära de platser ni valt. Ni väljer själva radie, vilka typer av händelser som ska ge notis och tider då appen ska vara tyst.</p>
  <p class="note">Notiserna är ingen ersättning för era egna larm. CrimeAlert får händelsen först när Polisen publicerar den, och det styr Polisen. Ibland går det på några minuter, ibland tar det flera timmar.</p>
</section>

<section class="block">
  <h2>Om underlaget</h2>
  <div class="about note">
    <p>Rapporten bygger på de händelser Polisen publicerar på polisen.se. Det är ett urval: Polisen skriver om det som är akut eller av allmänt intresse, inte om alla anmälda brott. Siffrorna visar därför vad Polisen rapporterat, inte all brottslighet.</p>
    <p>Med i rapporten: inbrott och försök, olaga intrång, larm (inbrott, överfall och brand), stölder, fordonsstölder, skadegörelse, bränder och rån. Tiden är den som står i Polisens rubrik. Platsen är den Polisen anger, avrundad till ungefär 100 meter. Stadsdel bestäms av närmaste stadsdel och är ungefärlig.</p>
    <p>En inbrottsserie är minst ${WAVE_MIN} inbrott inom ${fmt(WAVE_KM)} kilometer på ${WAVE_DAYS} dagar. Det betyder inte att samma personer ligger bakom.</p>
    <p>Framtagen ${esc(data.made ?? '')} av CrimeAlert. Frågor om rapporten: svara på mejlet den kom med.</p>
  </div>
</section>
</body></html>`;

const htmlPath = output.replace(/\.pdf$/i, '') + '.html';
writeFileSync(htmlPath, html);
await toPdf(html, output, `CrimeAlert · Säkerhetsrapport ${K} ${monthLong(M)}`);
console.log(`Klar: ${output} och ${htmlPath}`);
