// What the reports in scripts/lagesrapport share: numbers and words in Swedish, a kommun's
// districts, and turning a page of HTML into a PDF.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** The JSON cell from a report's SQL, saved as a file: as copied, or as a row with a "rapport" column */
export function readReport(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  return raw.rapport ?? (Array.isArray(raw) ? raw[0].rapport : raw);
}

// ---- Numbers and words ----
export const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
export const monthName = (m) => MONTHS[Number(m.slice(5, 7)) - 1];
export const monthLong = (m) => `${monthName(m)} ${m.slice(0, 4)}`;
export const DAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
export const DAYS_SHORT = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'];
export const fmt = (n) => Math.round(n).toLocaleString('sv-SE');
export const fmt1 = (n) => n.toLocaleString('sv-SE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const pct = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);
export const signed = (p) => (p === null ? '–' : `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)} %`);
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const daysIn = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
export const lower = (s) => s.charAt(0).toLocaleLowerCase('sv-SE') + s.slice(1);
export const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} och ${xs.at(-1)}`);
/** "Misshandel, grov" and "Trafikolycka, singel" count with their main kind */
export const mainKind = (cat) => cat.split(',')[0].trim();

export const isoWeek = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d - first) / 86400000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
};

/** Kilometres between two points, close enough within a city */
export const km = (a, b, c, d) => {
  const x = (d - b) * Math.cos(((a + c) / 2) * Math.PI / 180);
  return Math.hypot(c - a, x) * 111.2;
};

// ---- Districts ----
// Named parts of a city, from the site's district list (src/data/districts.json). Events with a
// street or district go to the nearest one within NEAR_KM; kvarter names are too small to say much.
export const NEAR_KM = 1.3;
const DISTRICT_NAMES = {
  'Malmö': ['Möllevången', 'Rosengård', 'Hyllie', 'Limhamn', 'Västra Hamnen', 'Gamla Staden', 'Värnhem', 'Kirseberg', 'Fosie', 'Husie', 'Oxie', 'Bunkeflostrand', 'Lindängen', 'Holma', 'Kroksbäck', 'Seved', 'Södervärn', 'Sofielund', 'Augustenborg', 'Nydala', 'Hermodsdal', 'Kronprinsen', 'Davidshall', 'Triangeln', 'Bellevue', 'Ribersborg', 'Slottsstaden', 'Lorensborg', 'Almhög', 'Persborg', 'Lugnet', 'Rådmansvången', 'Västervång', 'Herrgården', 'Törnrosen', 'Jägersro', 'Kastanjegården', 'Heleneholm', 'Söderkulla', 'Gullviksborg', 'Klagshamn', 'Tygelsjö', 'Bulltofta', 'Inre Hamnen', 'Kulladal', 'Videdal', 'Toftanäs', 'Djupadal', 'Nyhem', 'Segevång', 'Ellstorp', 'Rostorp', 'Ögårdsparken', 'Lönngården', 'Kryddgården', 'Apelgården', 'Östervärn', 'Annelund', 'Hindby', 'Käglinge', 'Stenkällan', 'Fåglavik', 'Mellanhedan', 'Fortuna'],
};

/** A kommun's districts as [name, lat, lng, kind], and a function giving the nearest one's name */
export function districtsOf(kommun) {
  const all = JSON.parse(readFileSync(new URL('../../src/data/districts.json', import.meta.url), 'utf8'))[kommun] ?? [];
  const wanted = new Set(DISTRICT_NAMES[kommun] ?? []);
  const districts = all.filter(([name, , , kind]) => (wanted.size ? wanted.has(name) : kind === 's'));
  const districtOf = (lat, lng) => {
    let best = null;
    for (const [name, dlat, dlng] of districts) {
      const dist = km(lat, lng, dlat, dlng);
      if (dist <= NEAR_KM && (!best || dist < best.dist)) best = { name, dist };
    }
    return best?.name ?? null;
  };
  return { districts, districtOf };
}

// ---- PDF ----
/** Writes the page as HTML next to the PDF, then prints it to the PDF with the footer text */
export async function writePdf(html, output, footer) {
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
    footerTemplate: `<div style="font-size:7.5pt;color:#9aa1ab;width:100%;padding:0 15mm;display:flex;justify-content:space-between"><span>${footer}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
  });
  await browser.close();
  console.log(`Klar: ${output} och ${htmlPath}`);
}
