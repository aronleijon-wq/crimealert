// What the report builders share: numbers and dates in Swedish, Polisen's kinds in groups,
// districts, comparable kommuner, reading rapport.json and printing the PDF.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { THEMES } from '../../supabase/functions/_shared/themes.ts';
import { KOMMUN_POPULATION, POPULATION_YEAR } from '../../supabase/functions/_shared/data/population.ts';
import { LAN_KOMMUNER } from '../../supabase/functions/_shared/data/kommunLan.ts';

export { THEMES, KOMMUN_POPULATION, POPULATION_YEAR };

// ---- Numbers and dates ----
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
/** "2026-11" → "2026-10" (by = -1) */
export const shiftMonth = (m, by) => {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
export const isoWeek = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d - first) / 86400000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
};
export const per100k = (n, people) => (n / people) * 100000;

// ---- Kinds ----
export const themeId = (cat) => THEMES.find((t) => t.match.test(cat))?.id ?? null;
/** "Misshandel, grov" and "Trafikolycka, singel" count with their main kind */
export const mainKind = (cat) => cat.split(',')[0].trim();

// ---- Population and comparable kommuner ----
export const SWEDEN = Object.values(KOMMUN_POPULATION).reduce((a, b) => a + b, 0);
export const pop = (k) => KOMMUN_POPULATION[k];

/** Polisen's seven regions, by län. Regions publish differently much, so peers in the same region compare best. */
const REGIONS = {
  Nord: ['Norrbottens län', 'Västerbottens län', 'Jämtlands län', 'Västernorrlands län'],
  Mitt: ['Uppsala län', 'Gävleborgs län', 'Västmanlands län'],
  Stockholm: ['Stockholms län', 'Gotlands län'],
  Öst: ['Östergötlands län', 'Jönköpings län', 'Södermanlands län'],
  Väst: ['Västra Götalands län', 'Hallands län'],
  Syd: ['Skåne län', 'Blekinge län', 'Kronobergs län', 'Kalmar län'],
  Bergslagen: ['Värmlands län', 'Örebro län', 'Dalarnas län'],
};
export const lanOf = (kommun) => Object.keys(LAN_KOMMUNER).find((lan) => LAN_KOMMUNER[lan].includes(kommun)) ?? null;
export const regionOf = (kommun) => {
  const lan = lanOf(kommun);
  return Object.keys(REGIONS).find((r) => REGIONS[r].includes(lan)) ?? null;
};

/**
 * Kommuner of about the same size to compare with: the closest in number of inhabitants in the
 * same police region first (half of them), then in all of Sweden.
 */
export function similarKommuner(kommun, count = 4) {
  const people = pop(kommun);
  if (!people) throw new Error(`Okänd kommun: ${kommun}`);
  const byCloseness = Object.keys(KOMMUN_POPULATION)
    .filter((k) => k !== kommun)
    .sort((a, b) => Math.abs(Math.log(pop(a) / people)) - Math.abs(Math.log(pop(b) / people)) || a.localeCompare(b, 'sv'));
  const region = regionOf(kommun);
  const sameRegion = byCloseness.filter((k) => regionOf(k) === region).slice(0, Math.ceil(count / 2));
  const rest = byCloseness.filter((k) => !sameRegion.includes(k)).slice(0, count - sameRegion.length);
  return [...sameRegion, ...rest];
}

// ---- Districts ----
// Named parts of a city, from the site's district list (src/data/districts.json). Events with a
// street or district go to the nearest one within NEAR_KM; kvarter names are too small to say much.
export const NEAR_KM = 1.3;
const DISTRICT_NAMES = {
  'Malmö': ['Möllevången', 'Rosengård', 'Hyllie', 'Limhamn', 'Västra Hamnen', 'Gamla Staden', 'Värnhem', 'Kirseberg', 'Fosie', 'Husie', 'Oxie', 'Bunkeflostrand', 'Lindängen', 'Holma', 'Kroksbäck', 'Seved', 'Södervärn', 'Sofielund', 'Augustenborg', 'Nydala', 'Hermodsdal', 'Kronprinsen', 'Davidshall', 'Triangeln', 'Bellevue', 'Ribersborg', 'Slottsstaden', 'Lorensborg', 'Almhög', 'Persborg', 'Lugnet', 'Rådmansvången', 'Västervång', 'Herrgården', 'Törnrosen', 'Jägersro', 'Kastanjegården', 'Heleneholm', 'Söderkulla', 'Gullviksborg', 'Klagshamn', 'Tygelsjö', 'Bulltofta', 'Inre Hamnen', 'Kulladal', 'Videdal', 'Toftanäs', 'Djupadal', 'Nyhem', 'Segevång', 'Ellstorp', 'Rostorp', 'Ögårdsparken', 'Lönngården', 'Kryddgården', 'Apelgården', 'Östervärn', 'Annelund', 'Hindby', 'Käglinge', 'Stenkällan', 'Fåglavik', 'Mellanhedan', 'Fortuna'],
};
const km = (a, b, c, d) => {
  const x = (d - b) * Math.cos(((a + c) / 2) * Math.PI / 180);
  return Math.hypot(c - a, x) * 111.2;
};
/** The kommun's named districts as [name, lat, lng, kind] */
export function districtsOf(kommun) {
  const all = JSON.parse(readFileSync(new URL('../../src/data/districts.json', import.meta.url), 'utf8'))[kommun] ?? [];
  const wanted = new Set(DISTRICT_NAMES[kommun] ?? []);
  return all.filter(([name, , , kind]) => (wanted.size ? wanted.has(name) : kind === 's'));
}
/** A function from a point to the nearest district's name, or null when none is near */
export function districtFinder(districts) {
  return (lat, lng) => {
    let best = null;
    for (const [name, dlat, dlng] of districts) {
      const dist = km(lat, lng, dlat, dlng);
      if (dist <= NEAR_KM && (!best || dist < best.dist)) best = { name, dist };
    }
    return best?.name ?? null;
  };
}

// ---- Input and output ----
/** The JSON that sql.mjs's query gives, however it was copied out of Lovable */
export function readReport(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  return raw.rapport ?? (Array.isArray(raw) ? raw[0].rapport : raw);
}

/** Prints the page to an A4 PDF with Chromium, with a footer on every page */
export async function printPdf(html, output, footer) {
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
