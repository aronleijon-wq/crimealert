// Made-up data in the shape sakerhet.sql gives, for an example report to show customers before
// there is a real one. The report says "EXEMPEL MED PÅHITTADE SIFFROR" across every page.
//   node scripts/lagesrapport/sakerhet-demo.mjs > demo.json
//   node scripts/lagesrapport/sakerhet.mjs demo.json sakerhet-exempel.pdf
import { districtsOf } from './shared.mjs';

const K = 'Malmö';
const { districts } = districtsOf(K);
const where = Object.fromEntries(districts.map(([name, lat, lng]) => [name, [lat, lng]]));

// The same numbers every time
let seed = 20261202;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const weighted = (pairs) => {
  let r = rnd() * pairs.reduce((a, [, w]) => a + w, 0);
  for (const [x, w] of pairs) if ((r -= w) <= 0) return x;
  return pairs.at(-1)[0];
};

// Where each kind tends to happen (district, weight)
const AREAS = {
  home: [['Limhamn', 4], ['Husie', 4], ['Oxie', 2], ['Bunkeflostrand', 2], ['Fosie', 3], ['Kirseberg', 2], ['Slottsstaden', 2], ['Hyllie', 2], ['Västra Hamnen', 2], ['Rosengård', 2], ['Möllevången', 2], ['Lorensborg', 1]],
  town: [['Gamla Staden', 5], ['Möllevången', 4], ['Triangeln', 3], ['Värnhem', 2], ['Hyllie', 3], ['Rosengård', 3], ['Södervärn', 2], ['Västra Hamnen', 2], ['Kronprinsen', 2], ['Fosie', 2]],
  night: [['Rosengård', 4], ['Herrgården', 3], ['Kryddgården', 2], ['Apelgården', 2], ['Persborg', 2], ['Fosie', 3], ['Södervärn', 2], ['Kastanjegården', 2], ['Möllevången', 2], ['Gamla Staden', 2]],
};
// Hours each kind tends to happen at (hour, weight)
const nightly = Array.from({ length: 24 }, (_, h) => [h, h >= 22 || h < 5 ? 5 : h < 7 ? 2 : h >= 18 ? 2 : 1]);
const daily = Array.from({ length: 24 }, (_, h) => [h, h >= 10 && h < 19 ? 5 : h >= 7 && h < 22 ? 2 : 0.4]);
const evening = Array.from({ length: 24 }, (_, h) => [h, h >= 19 || h < 2 ? 5 : h < 5 ? 2 : 1]);
const KINDS = [
  { cats: [['Inbrott', 4], ['Inbrott, försök', 2], ['Stöld/inbrott', 1]], n: [30, 36], areas: 'home', hours: nightly },
  { cats: [['Larm inbrott', 4], ['Larm överfall', 1]], n: [12, 14], areas: 'town', hours: nightly },
  { cats: [['Stöld', 5], ['Stöld, ringa', 2], ['Stöld, försök', 1]], n: [44, 46], areas: 'town', hours: daily },
  { cats: [['Motorfordon, stöld', 1]], n: [9, 11], areas: 'night', hours: nightly },
  { cats: [['Skadegörelse', 1]], n: [20, 24], areas: 'night', hours: evening },
  { cats: [['Brand', 3], ['Mordbrand', 1]], n: [15, 17], areas: 'night', hours: evening },
  { cats: [['Rån', 3], ['Rån väpnat', 1]], n: [6, 7], areas: 'town', hours: evening },
  { cats: [['Olaga intrång', 1]], n: [4, 5], areas: 'town', hours: nightly },
];

const near = ([lat, lng], km) => [lat + ((rnd() - 0.5) * 2 * km) / 111.2, lng + ((rnd() - 0.5) * 2 * km) / 63];
const pad = (n) => String(n).padStart(2, '0');
const events = [];
// Minutes from the event until CrimeAlert had it, spread as in real data (November 2026:
// a quarter within 7 minutes, half within 51, a tenth after more than 7 hours)
const WAIT_POINTS = [[0, 1], [0.25, 7], [0.5, 51], [0.9, 455], [1, 1440]];
const wait = () => {
  const r = rnd();
  const i = WAIT_POINTS.findIndex(([q]) => q >= r);
  const [q0, m0] = WAIT_POINTS[Math.max(i - 1, 0)], [q1, m1] = WAIT_POINTS[i];
  return Math.round(Math.exp(Math.log(m0) + ((r - q0) / (q1 - q0 || 1)) * (Math.log(m1) - Math.log(m0))));
};
function add(cat, y, m, d, h, min, place) {
  const precise = place && rnd() < 0.8;
  events.push({
    t: `${y}-${pad(m)}-${pad(d)} ${pad(h)}:${pad(min)}`,
    c: true,
    cat,
    lat: precise ? Math.round(place[0] * 1000) / 1000 : null,
    lng: precise ? Math.round(place[1] * 1000) / 1000 : null,
    wait: wait(),
  });
}

for (const [m, days, i] of [[10, 31, 0], [11, 30, 1]]) {
  for (const kind of KINDS) {
    for (let k = 0; k < kind.n[i]; k += 1) {
      const place = near(where[weighted(AREAS[kind.areas])], 0.9);
      add(weighted(kind.cats), 2026, m, 1 + Math.floor(rnd() * days), weighted(kind.hours), Math.floor(rnd() * 60), place);
    }
  }
}

// Three series of break-ins in November, the last one at the end of the month
const SERIES = [
  { at: where['Limhamn'], days: [3, 4, 6, 7, 8], km: 0.4 },
  { at: where['Husie'], days: [14, 15, 18, 19], km: 0.4 },
  { at: [55.5735, 13.0275], days: [27, 28, 30], km: 0.3 },
];
for (const s of SERIES) {
  for (const d of s.days) {
    const h = pick([23, 0, 1, 2, 3, 4, 2, 3]);
    const p = near(s.at, s.km);
    const cat = pick(['Inbrott', 'Inbrott', 'Inbrott, försök']);
    events.push({
      t: `2026-11-${pad(d)} ${pad(h)}:${pad(Math.floor(rnd() * 60))}`, c: true, cat,
      lat: Math.round(p[0] * 1000) / 1000, lng: Math.round(p[1] * 1000) / 1000, wait: wait(),
    });
  }
}
events.sort((a, b) => a.t.localeCompare(b.t));

console.log(JSON.stringify({
  demo: true,
  kind: 'sakerhet',
  kommun: K,
  month: '2026-11',
  prev: '2026-10',
  made: '2026-12-02 09:00',
  zones: [
    { name: 'Fosie industriområde', lat: 55.5735, lng: 13.0275, km: 1 },
    { name: 'Hyllie centrum', lat: 55.563, lng: 12.976, km: 1 },
    { name: 'Västra Hamnen', lat: 55.6145, lng: 12.976, km: 1 },
  ],
  events,
}, null, 1));
