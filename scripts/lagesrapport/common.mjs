// Shared by the kommun report (build.mjs), the property report (fastighet.mjs) and the security report (sakerhet.mjs).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

export const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
export const DAYS = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
export const DAYS_SHORT = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'];

export const fmt = (n) => Math.round(n).toLocaleString('sv-SE');
export const fmt1 = (n) => n.toLocaleString('sv-SE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const lower = (s) => s.charAt(0).toLocaleLowerCase('sv-SE') + s.slice(1);
export const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} och ${xs.at(-1)}`);

export const C = { ink: '#1b1f24', muted: '#5f6670', faint: '#9aa1ab', grid: '#e7e9ec', now: '#257de0', before: '#c3c8cf', accent: '#c2410c' };

/** Distance in km, good enough within a city */
export const km = (a, b, c, d) => {
  const x = (d - b) * Math.cos(((a + c) / 2) * Math.PI / 180);
  return Math.hypot(c - a, x) * 111.2;
};

/** ISO week number of a date given as YYYY-MM-DD */
export const isoWeek = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d - first) / 86400000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
};

// Named parts of a city, from the site's district list (src/data/districts.json). Events with a
// street or district go to the nearest one within NEAR_KM; kvarter names are too small to say much.
const NEAR_KM = 1.3;
const DISTRICT_NAMES = {
  'Malmö': ['Möllevången', 'Rosengård', 'Hyllie', 'Limhamn', 'Västra Hamnen', 'Gamla Staden', 'Värnhem', 'Kirseberg', 'Fosie', 'Husie', 'Oxie', 'Bunkeflostrand', 'Lindängen', 'Holma', 'Kroksbäck', 'Seved', 'Södervärn', 'Sofielund', 'Augustenborg', 'Nydala', 'Hermodsdal', 'Kronprinsen', 'Davidshall', 'Triangeln', 'Bellevue', 'Ribersborg', 'Slottsstaden', 'Lorensborg', 'Almhög', 'Persborg', 'Lugnet', 'Rådmansvången', 'Västervång', 'Herrgården', 'Törnrosen', 'Jägersro', 'Kastanjegården', 'Heleneholm', 'Söderkulla', 'Gullviksborg', 'Klagshamn', 'Tygelsjö', 'Bulltofta', 'Inre Hamnen', 'Kulladal', 'Videdal', 'Toftanäs', 'Djupadal', 'Nyhem', 'Segevång', 'Ellstorp', 'Rostorp', 'Ögårdsparken', 'Lönngården', 'Kryddgården', 'Apelgården', 'Östervärn', 'Annelund', 'Hindby', 'Käglinge', 'Stenkällan', 'Fåglavik', 'Mellanhedan', 'Fortuna'],
};

/** The kommun's stadsdelar as [name, lat, lng, kind] */
export function districtList(kommun) {
  const all = JSON.parse(readFileSync(new URL('../../src/data/districts.json', import.meta.url), 'utf8'))[kommun] ?? [];
  const wanted = new Set(DISTRICT_NAMES[kommun] ?? []);
  return all.filter(([name, , , kind]) => (wanted.size ? wanted.has(name) : kind === 's'));
}

/** Returns (lat, lng) => the name of the nearest stadsdel in the kommun, or null */
export function districtFinder(kommun) {
  const districts = districtList(kommun);
  return (lat, lng) => {
    let best = null;
    for (const [name, dlat, dlng] of districts) {
      const dist = km(lat, lng, dlat, dlng);
      if (dist <= NEAR_KM && (!best || dist < best.dist)) best = { name, dist };
    }
    return best?.name ?? null;
  };
}

/** The JSON cell from Lovable, pasted as it is or as {name: {...}} or [{name: {...}}] */
export function readCell(path, name) {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  return raw[name] ?? (Array.isArray(raw) ? raw[0][name] : raw);
}

/** Prints the page to an A4 PDF with a footer line and page numbers */
export async function toPdf(html, output, footer) {
  const require = createRequire(import.meta.url);
  let playwright;
  try { playwright = require('playwright'); } catch { playwright = require('/opt/node22/lib/node_modules/playwright'); }
  const browser = await playwright.chromium.launch();
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.pdf({
    path: output, format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="font-size:7.5pt;color:#9aa1ab;width:100%;padding:0 15mm;display:flex;justify-content:space-between"><span>${esc(footer)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
  });
  await browser.close();
}
