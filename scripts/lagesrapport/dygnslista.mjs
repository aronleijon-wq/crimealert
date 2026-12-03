// Månadsrapport from Polisens dygnslista: every reported crime in a kommun, from the sums that
// dygnslista.py writes.
//   node --experimental-strip-types scripts/lagesrapport/dygnslista.mjs dygnslista.json rapport.pdf
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { KOMMUN_POPULATION, POPULATION_YEAR } from '../../supabase/functions/_shared/data/population.ts';

const [input, output = 'rapport.pdf'] = process.argv.slice(2);
if (!input) {
  console.error('Användning: node --experimental-strip-types scripts/lagesrapport/dygnslista.mjs dygnslista.json rapport.pdf');
  process.exit(1);
}
const d = JSON.parse(readFileSync(input, 'utf8'));
const K = d.kommun;
const people = KOMMUN_POPULATION[K];

const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const DAYS = ['måndagar', 'tisdagar', 'onsdagar', 'torsdagar', 'fredagar', 'lördagar', 'söndagar'];
const DAYS_SHORT = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'];
const month = `${MONTHS[Number(d.from.slice(5, 7)) - 1]} ${d.from.slice(0, 4)}`;
const fmt = (n) => Math.round(n).toLocaleString('sv-SE');
const share = (n, of) => Math.round((n / of) * 100);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const lower = (s) => s.charAt(0).toLocaleLowerCase('sv-SE') + s.slice(1);
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} och ${xs.at(-1)}`);

// "1209 Skadegörelse, övrigt klotter" → "Skadegörelse, övrigt klotter", cut at a comma when long
const codeLabel = (code) => {
  const text = code.replace(/^\d+\s+/, '').replace(/\.$/, '');
  if (text.length <= 64) return text;
  const cut = text.slice(0, 64).lastIndexOf(',');
  return cut > 20 ? text.slice(0, cut) : `${text.slice(0, 61)}…`;
};
// Polisen's category names, as a reader says them
const CATEGORY = {
  'Tillgreppsbrott (exkl i butik)': 'Stöld och inbrott (ej i butik)',
  'Bedrägeribrott m.m.': 'Bedrägerier',
  'Övriga BrB-brott': 'Övriga brott enligt brottsbalken',
  'Övriga specialstraffrättsliga brott': 'Övriga brott enligt speciallagar',
  'Tillgrepp i butik': 'Stöld i butik',
  'Skadegörelsebrott': 'Skadegörelse',
};
const catLabel = (c) => CATEGORY[c] ?? c;

const theme = Object.fromEntries(d.themes.map(([id, label, n]) => [id, { label, n }]));
const SERIOUS = ['mord', 'mordforsok', 'ran', 'sprang', 'sexualbrott', 'misshandel', 'hot'];
const PROPERTY = ['klotter', 'skadegorelse', 'inbrott_kallare', 'inbrott_bostad', 'inbrott', 'cykel', 'fordon', 'brand'];

// Postorter: what each has more of than the kommun as a whole
const MIN_PLACE = 150;
const MIN_THEME = 15;
const places = d.places.filter(([p]) => p !== 'Okänd ort');
const standsOut = (counts, total) => {
  let best = null;
  for (const [id, n] of Object.entries(counts)) {
    if (id === 'alla' || n < MIN_THEME || !theme[id]) continue;
    const ratio = (n / total) / (theme[id].n / d.total);
    if (ratio >= 1.5 && (!best || ratio > best.ratio)) best = { id, n, ratio };
  }
  return best;
};
const placeRows = places.filter(([, n]) => n >= MIN_PLACE).map(([name, n, counts]) => {
  const top = Object.entries(counts).filter(([id]) => id !== 'alla' && theme[id]).sort((a, b) => b[1] - a[1])[0];
  return { name, n, top: top ? theme[top[0]].label : '–', out: standsOut(counts, n) };
});
const smallPlaces = places.filter(([, n]) => n < MIN_PLACE).reduce((a, [, n]) => a + n, 0)
  + (d.places.find(([p]) => p === 'Okänd ort')?.[1] ?? 0);

const cats = d.categories;
const weekdayTotal = d.weekday.reduce((a, b) => a + b, 0);
const busiest = d.weekday.map((n, i) => ({ n, i })).sort((a, b) => b.n - a.n)[0];
const quietest = d.weekday.map((n, i) => ({ n, i })).sort((a, b) => a.n - b.n)[0];
const outs = placeRows.filter((r) => r.out).sort((a, b) => b.out.ratio - a.out.ratio);

const summary = [
  `Polisen skrev in ${fmt(d.total)} anmälda brott i ${K} i ${month.split(' ')[0]}. Det är ${fmt((d.total / people) * 100000)} per 100 000 invånare.`,
  `Vanligast var ${list(cats.slice(0, 3).map(([c]) => lower(catLabel(c))))}. Skadegörelse stod för ${share(cats[0][1], d.total)} procent, och klotter ensamt för ${share(theme.klotter.n, d.total)} procent.`,
  `${fmt(theme.inbrott_kallare.n)} inbrott i källare och vind och ${fmt(theme.cykel.n)} cykelstölder anmäldes.`,
  `Bland de grövsta brotten fanns ${theme.mord.n} fall av mord, dråp eller misshandel med dödlig utgång och ${theme.mordforsok.n} mordförsök.`,
  outs.length ? `${outs[0].name} sticker ut med ${lower(theme[outs[0].out.id].label)}: ${(outs[0].out.ratio).toLocaleString('sv-SE', { maximumFractionDigits: 1 })} gånger så stor andel som i hela kommunen.` : '',
].filter(Boolean);

// ---- Charts ----
const C = { ink: '#1b1f24', muted: '#5f6670', faint: '#9aa1ab', grid: '#e7e9ec', bar: '#257de0' };

function hbars(rows, { labelW = 260, w = 680 } = {}) {
  const rowH = 24, numW = 80;
  const max = Math.max(...rows.map((r) => r.n), 1);
  const barW = w - labelW - numW;
  const body = rows.map((r, i) => {
    const y = i * rowH;
    const len = Math.max((barW * r.n) / max, 2);
    return `<text x="0" y="${y + 15}" class="lbl">${esc(r.label)}</text>
      <rect x="${labelW}" y="${y + 5}" width="${len}" height="13" rx="3" fill="${C.bar}"/>
      <text x="${labelW + len + 6}" y="${y + 15}" class="v">${fmt(r.n)}</text>
      ${r.note ? `<text x="${w}" y="${y + 15}" text-anchor="end" class="ax">${esc(r.note)}</text>` : ''}`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${rows.length * rowH}" width="100%">${body}</svg>`;
}

function weekdayChart() {
  const w = 680, h = 150, left = 10, bottom = 22, top = 16;
  const max = Math.max(...d.weekday, 1);
  const step = (w - left) / 7, bw = 52;
  const bars = d.weekday.map((n, i) => {
    const x = left + i * step + (step - bw) / 2;
    const ht = ((h - top - bottom) * n) / max;
    const y = h - bottom - ht;
    return `<path d="M${x},${h - bottom} v${-(ht - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${ht - 4} z" fill="${C.bar}"/>
      <text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" class="v">${fmt(n)}</text>
      <text x="${x + bw / 2}" y="${h - 6}" text-anchor="middle" class="ax">${DAYS_SHORT[i]}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%"><line x1="0" x2="${w}" y1="${h - bottom}" y2="${h - bottom}" stroke="${C.grid}"/>${bars}</svg>`;
}

const themeTable = (ids) => `<table><tr><th>Typ</th><th>Antal</th><th>Per 100 000</th></tr>${ids.map((id) =>
  `<tr><td>${esc(theme[id].label)}</td><td class="me">${fmt(theme[id].n)}</td><td>${((theme[id].n / people) * 100000).toLocaleString('sv-SE', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}</td></tr>`).join('')}</table>`;

const html = `<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><title>Månadsrapport ${esc(K)} ${month}</title>
<style>
  @page { size: A4; margin: 16mm 15mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; color: ${C.ink}; font-size: 10.5pt; line-height: 1.45; margin: 0; background: #fff; }
  h1 { font-size: 26pt; margin: 0; letter-spacing: -0.02em; }
  h2 { font-size: 13.5pt; margin: 22px 0 4px; }
  h2 + .sub { color: ${C.muted}; margin: 0 0 10px; font-size: 9.5pt; }
  h3 { font-size: 11pt; margin: 0 0 6px; }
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
  svg .lbl { font-size: 10.5px; fill: ${C.ink}; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th { text-align: right; font-weight: 600; color: ${C.muted}; border-bottom: 1px solid ${C.ink}; padding: 5px 6px; }
  th:first-child, td:first-child { text-align: left; }
  td { text-align: right; padding: 5px 6px; border-bottom: 1px solid ${C.grid}; font-variant-numeric: tabular-nums; }
  td.me { font-weight: 700; }
  td.out { background: #fde7dc; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .note { color: ${C.muted}; font-size: 8.5pt; }
  .block { break-inside: avoid; }
  .about p { margin: 0 0 6px; }
</style></head><body>

<section>
  <div class="brand"><b>CRIMEALERT · MÅNADSRAPPORT</b><span>Underlag: Polisens dygnslistor, alla anmälda brott</span></div>
  <h1>${esc(K)}, ${month}</h1>
  <p class="lead">Alla brott som anmäldes till Polisen i kommunen under månaden.</p>
  <div class="tiles">
    <div class="tile"><div class="n">${fmt(d.total)}</div><div class="t">anmälda brott</div></div>
    <div class="tile"><div class="n">${fmt((d.total / people) * 100000)}</div><div class="t">per 100 000 invånare</div></div>
    <div class="tile"><div class="n">${fmt(theme.klotter.n)}</div><div class="t">klotter, ${share(theme.klotter.n, d.total)} % av alla brott</div></div>
    <div class="tile"><div class="n">${fmt(theme.misshandel.n)}</div><div class="t">misshandel</div></div>
  </div>
  <div class="summary">${summary.map((s) => `<p>${esc(s)}</p>`).join('')}</div>

  <h2>Brott per kategori</h2>
  <p class="sub">Polisens egna kategorier, med andel av alla anmälda brott.</p>
  ${hbars(cats.filter(([, n]) => n >= 10).map(([c, n]) => ({ label: catLabel(c), n, note: `${share(n, d.total)} %` })))}
</section>

<section class="block">
  <h2>De vanligaste brotten</h2>
  <p class="sub">De femton brottskoder som anmäldes oftast.</p>
  ${hbars(d.codes.map(([c, n]) => ({ label: codeLabel(c), n })), { labelW: 380 })}
</section>

<section class="block">
  <h2>Grova brott och brott mot fastigheter</h2>
  <p class="sub">Brottskoderna grupperade som man brukar prata om dem.</p>
  <div class="two">
    <div><h3>Våld och grova brott</h3>${themeTable(SERIOUS)}<p class="note">Därtill ${fmt(d.weapons)} brott med skjutvapen eller grovt vapenbrott.</p></div>
    <div><h3>Fastigheter och egendom</h3>${themeTable(PROPERTY)}</div>
  </div>
</section>

<section class="block">
  <h2>Per postort</h2>
  <p class="sub">Postorter med minst ${MIN_PLACE} brott. Rött är en typ som är minst 1,5 gånger så vanlig som i hela kommunen.</p>
  <table>
    <tr><th>Postort</th><th>Brott</th><th>Andel</th><th>Vanligast</th><th>Sticker ut</th></tr>
    ${placeRows.map((r) => `<tr><td>${esc(r.name)}</td><td class="me">${fmt(r.n)}</td><td>${share(r.n, d.total)} %</td><td>${esc(r.top)}</td><td class="${r.out ? 'out' : ''}">${r.out ? `${esc(theme[r.out.id].label)} (${fmt(r.out.n)})` : ''}</td></tr>`).join('')}
  </table>
  <p class="note">Övriga postorter och okänd ort: ${fmt(smallPlaces)} brott. Postorten Stockholm omfattar bland annat innerstaden.</p>
</section>

<section class="block">
  <h2>Veckodag</h2>
  <p class="sub">Brott med känt datum, efter veckodagen då brottet begicks (${fmt(weekdayTotal)} av ${fmt(d.total)}).</p>
  ${weekdayChart()}
  <p class="note">Flest brott begicks på ${DAYS[busiest.i]}, färst på ${DAYS[quietest.i]}.${busiest.n < quietest.n * 1.25 ? ' Skillnaden mellan dagarna är liten.' : ''}</p>
</section>

<section class="block">
  <h2>Om underlaget</h2>
  <div class="about note">
    <p>Rapporten bygger på Polisens dygnslistor med alla brott som skrevs in ${d.from.slice(8)}–${d.to.slice(8)} ${month}. Ett brott kan ha begåtts tidigare än det anmäldes. Av brotten med känt datum begicks ${share(d.age.recent, d.age.known)} procent högst en månad före anmälan och ${share(d.age.older, d.age.known)} procent tidigare.</p>
    <p>Siffrorna gäller anmälda brott. Alla brott anmäls inte, och en anmälan är inte samma sak som att ett brott är bevisat. Platsen anges som postort, inte adress. Invånarantal från SCB (${POPULATION_YEAR}).</p>
    <p>Jämförelser med förra månaden och med andra kommuner kommer när fler månader och kommuner finns i underlaget.</p>
    <p>Framtagen av CrimeAlert. Frågor om rapporten: svara på mejlet den kom med.</p>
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
  footerTemplate: `<div style="font-size:7.5pt;color:#9aa1ab;width:100%;padding:0 15mm;display:flex;justify-content:space-between"><span>CrimeAlert · Månadsrapport ${esc(K)} ${month}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
});
await browser.close();
console.log(`Klar: ${output} och ${htmlPath}`);
