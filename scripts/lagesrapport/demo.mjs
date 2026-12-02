// Made-up data in the shape sql.mjs's query gives, to try the report builders without the
// database. The reports say "EXEMPEL MED PÅHITTADE SIFFROR" across every page.
//   node scripts/lagesrapport/demo.mjs Helsingborg 2026-11 > demo.json
//   node scripts/lagesrapport/kommun.mjs demo.json demo.pdf
import { daysIn, districtsOf, pop, shiftMonth, similarKommuner } from './shared.mjs';

const [kommun, month] = process.argv.slice(2);
if (!kommun || !month) {
  console.error('Användning: node scripts/lagesrapport/demo.mjs <kommun> <månad, t.ex. 2026-11>');
  process.exit(1);
}

// The same numbers every time
let seed = 20261;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (weights) => {
  const all = Object.entries(weights);
  let r = rand() * all.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of all) if ((r -= w) <= 0) return k;
  return all.at(-1)[0];
};

/** Polisen's kinds, with about how common they are and at what hours */
const KINDS = {
  'Trafikolycka': [14, 'day'], 'Trafikolycka, personskada': [3, 'day'], 'Misshandel': [8, 'night'], 'Misshandel, grov': [2, 'night'],
  'Stöld': [6, 'day'], 'Inbrott': [4, 'day'], 'Stöld/inbrott': [2, 'day'], 'Skadegörelse': [5, 'night'], 'Brand': [4, 'any'],
  'Narkotikabrott': [3, 'any'], 'Rattfylleri': [4, 'night'], 'Olaga hot': [3, 'any'], 'Rån': [2, 'night'], 'Bråk': [2, 'night'],
  'Försvunnen person': [2, 'any'], 'Brand automatlarm': [1, 'any'], 'Övrigt': [3, 'any'], 'Skottlossning': [0.4, 'night'],
};
const hourFor = (when) => {
  if (when === 'day') return 7 + Math.floor(rand() * 11);
  if (when === 'night') return (18 + Math.floor(rand() * 10)) % 24;
  return Math.floor(rand() * 24);
};

/** A few districts get more, so the report has something to find */
const districts = districtsOf(kommun);
const names = districts.map(([name]) => name);
const hot = [...['Drottninghög', 'Centrum', 'Söder', 'Dalhem'].filter((n) => names.includes(n)), ...names].slice(0, 4);
const districtWeights = Object.fromEntries(names.map((name, i) => [name, hot.includes(name) ? 6 - hot.indexOf(name) : i < 15 ? 1 : 0.3]));
const coords = Object.fromEntries(districts.map(([name, lat, lng]) => [name, [lat, lng]]));

const prev = shiftMonth(month, -1);
const events = (k, m, perMonth) => {
  const out = [];
  const n = Math.round(perMonth * (0.85 + rand() * 0.3));
  for (let i = 0; i < n; i += 1) {
    const cat = pick(Object.fromEntries(Object.entries(KINDS).map(([c, [w]]) => [c, w])));
    const day = 1 + Math.floor(rand() * daysIn(m));
    const h = hourFor(KINDS[cat][1]);
    out.push({ kommun: k, m, cat, day, h });
  }
  return out;
};

const places = [kommun, ...similarKommuner(kommun)];
const all = [];
for (const k of places) {
  const perMonth = (pop(k) / 100000) * (k === kommun ? 34 : 26 + rand() * 12);
  all.push(...events(k, prev, perMonth), ...events(k, month, perMonth * (k === kommun ? 1.15 : 1)));
}

const group = (rows, keyOf) => {
  const map = new Map();
  for (const r of rows) {
    const key = JSON.stringify(keyOf(r));
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()].map(([key, n]) => ({ ...JSON.parse(key), n }));
};
const mine = all.filter((e) => e.kommun === kommun);
const dateOf = (e) => `${e.m}-${String(e.day).padStart(2, '0')}`;
const monday = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const riketScale = 10_600_000 / 100000 * 30;

// About two in three events have a street or district; most of them in a named district
const points = mine.filter(() => rand() < 0.65).map((e) => {
  const name = pick(districtWeights);
  const [lat, lng] = coords[name] ?? [0, 0];
  const j = () => (rand() - 0.5) * 0.008;
  return { lat: +(lat + j()).toFixed(3), lng: +(lng + j()).toFixed(3), m: e.m, cat: e.cat, h: e.h };
});

const out = {
  demo: true,
  kommun,
  compare: places.slice(1),
  month,
  prev,
  made: `${month}-01 07:00`.replace(month, shiftMonth(month, 1)),
  timeFromTitle: true,
  months: group(all, (e) => ({ kommun: e.kommun, m: e.m, cat: e.cat })),
  riket: Object.entries(KINDS).flatMap(([cat, [w]]) => [prev, month].map((m) => ({ m, cat, n: Math.round(w * riketScale / 70 * (0.9 + rand() * 0.2)) }))),
  weeks: group(all.filter((e) => e.m === month || e.m === prev), (e) => ({ kommun: e.kommun, w: monday(dateOf(e)) })),
  clock: group(mine.filter((e) => e.m === month), (e) => ({ d: ((new Date(`${dateOf(e)}T12:00:00Z`).getUTCDay() + 6) % 7) + 1, h: e.h })),
  points: group(points, (p) => p),
  serious: mine.filter((e) => e.m === month && /^rån|skottlossning/i.test(e.cat)).sort((a, b) => a.day - b.day || a.h - b.h).map((e) => ({
    t: `${dateOf(e)} ${String(e.h).padStart(2, '0')}:00`,
    cat: e.cat,
    title: `${e.day} ${['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'][Number(month.slice(5)) - 1]} ${String(e.h).padStart(2, '0')}.00, ${e.cat}, ${kommun}`,
  })),
};
process.stdout.write(JSON.stringify(out, null, 1));
