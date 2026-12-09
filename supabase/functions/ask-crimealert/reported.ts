// Fråga AI with Pro: Polisens listor över anmälda brott, the same numbers as Djupanalys. Every crime
// reported, month by month per kommun (reported_month_kommuner, reported_crime_series) and per area
// inside a kommun (reported_crime_areas, from Polisen's monthly file). The database functions check
// Pro themselves, so index.ts calls them as the asking user; these are the plain parts, testable.
import { KOMMUN_POPULATION } from '../_shared/data/population.ts';
import { REGSO } from '../_shared/data/regso.ts';
import { monthName } from '../_shared/monthlyCrimes.ts';

/** The groups the crime codes are put in (src/lib/reportedCrimes crimeCategory), "Ej brott" left out */
export const REPORTED_GROUPS = [
  'Inbrott', 'Stöld', 'Bedrägeri', 'Skadegörelse', 'Våld', 'Hot och ofredande', 'Rån', 'Sexualbrott', 'Narkotika', 'Trafikbrott', 'Vapen', 'Övrigt',
];
const SORTS = ['alla', ...REPORTED_GROUPS];

/** A month holding this many days of lists is whole (src/lib/reportedCrimeSummary WHOLE_MONTH_LISTS) */
export const WHOLE_MONTH_DAYS = 19;
/** A month from Polisen's monthly file has every day; dygnslistor 20 to 23 */
const MONTHLY_FILE_DAYS = 28;
const MAX_AREAS = 8;
/** Areas with fewer reports are not named as the most hit, so one crime never stands out */
const MIN_AREA_REPORTS = 5;

export interface MonthInfo { month: string; days: number; first_day: string; last_day: string }
export interface SeriesRow { month: string; category: string; reports: number }
export interface MonthKommunRow {
  kommun: string;
  reports: number;
  previous: number;
  last_year: number;
  categories: Record<string, number>;
  previous_categories: Record<string, number>;
  last_year_categories: Record<string, number>;
}
export interface AreaRow { deso: string; category: string; reports: number }

const round1 = (n: number) => Math.round(n * 10) / 10;
const per100k = (n: number, pop: number) => round1((n / pop) * 100_000);
const percent = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const SWEDEN_POPULATION = Object.values(KOMMUN_POPULATION).reduce((a, b) => a + b, 0);

/** "2026-11-01" → "2026-11" */
const key = (month: string) => month.slice(0, 7);
/** "2026-11" → "november 2026" */
export const monthLabel = (month: string) => `${monthName(key(month))} ${month.slice(0, 4)}`;
/** The month before, or a year before: "2026-11" → "2026-10" / "2025-11" */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = key(month).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const sortOf = (value: unknown) => (SORTS.includes(String(value)) ? String(value) : 'alla');
const countOf = (row: Pick<MonthKommunRow, 'reports' | 'categories'> | undefined, sort: string, which: 'now' | 'previous' | 'last_year' = 'now') => {
  if (!row) return 0;
  const r = row as MonthKommunRow;
  if (sort === 'alla') return which === 'now' ? r.reports : which === 'previous' ? r.previous : r.last_year;
  const cats = which === 'now' ? r.categories : which === 'previous' ? r.previous_categories : r.last_year_categories;
  return Number(cats?.[sort] ?? 0);
};

/** The month the answers are about: the newest whole month, else the newest; null before any upload */
export function chosenMonth(months: MonthInfo[]): MonthInfo | null {
  const sorted = [...months].sort((a, b) => b.month.localeCompare(a.month));
  return sorted.find((m) => m.days >= WHOLE_MONTH_DAYS) ?? sorted[0] ?? null;
}
/**
 * The months the areas are counted over: the newest months from Polisen's monthly files (every day of
 * the month; dygnslistor have no areas), one after another, as many as asked (1 to 12, 3 unless said)
 */
export function areaMonths(months: MonthInfo[], asked: number): { from: string; to: string; months: number } | null {
  const want = Math.min(12, Math.max(1, Math.round(asked) || 3));
  const sorted = [...months].sort((a, b) => b.month.localeCompare(a.month));
  const start = sorted.findIndex((m) => m.days >= MONTHLY_FILE_DAYS);
  if (start < 0) return null;
  const run = [sorted[start]];
  for (const m of sorted.slice(start + 1)) {
    if (run.length >= want || m.days < MONTHLY_FILE_DAYS || key(m.month) !== shiftMonth(run[run.length - 1].month, -1)) break;
    run.push(m);
  }
  return { from: run[run.length - 1].month, to: run[0].last_day, months: run.length };
}

const isWhole = (months: MonthInfo[], month: string) => (months.find((m) => key(m.month) === key(month))?.days ?? 0) >= WHOLE_MONTH_DAYS;

const SOURCE = 'Polisens listor över anmälda brott';
const OBS = 'Alla brott som anmäldes och registrerades hos Polisen, inte bara de händelser Polisen publicerar. Ett brott räknas när det registreras, ibland långt efter att det hände. Fler anmälningar kan också bero på att fler anmäler.';

// ---- The tools ----

export const REPORTED_TOOLS = [
  {
    name: 'anmalda_brott_kommun',
    description: 'Alla anmälda brott i en kommun enligt Polisens listor, för den senaste hela månaden: antal och per 100 000 invånare, hela landets nivå, kommunens plats bland alla kommuner, jämfört med månaden innan och samma månad i fjol, per sort och månad för månad det senaste året. Det bästa underlaget för hur mycket brott det är i en kommun nu och om det ökar eller minskar.',
    strict: true,
    input_schema: {
      type: 'object' as const,
      properties: {
        kommun: { type: 'string', description: 'Kommunens namn, till exempel "Malmö".' },
        sort: { type: 'string', enum: SORTS, description: 'Vilken sorts brott, eller "alla".' },
      },
      required: ['kommun', 'sort'],
      additionalProperties: false,
    },
  },
  {
    name: 'anmalda_brott_ranking',
    description: 'Rangordnar kommunerna efter anmälda brott per 100 000 invånare enligt Polisens listor, för den senaste hela månaden, högst eller lägst först, med förändringen mot samma månad i fjol och hela landets nivå. Använd för var i Sverige något är vanligast eller ovanligast just nu.',
    strict: true,
    input_schema: {
      type: 'object' as const,
      properties: {
        sort: { type: 'string', enum: SORTS, description: 'Vilken sorts brott, eller "alla".' },
        ordning: { type: 'string', enum: ['hogst', 'lagst'], description: '"hogst" eller "lagst" först.' },
        min_invanare: { type: 'integer', description: 'Ta bara med kommuner med minst så många invånare, till exempel 20000 eller 50000, 0 för alla.' },
      },
      required: ['sort', 'ordning', 'min_invanare'],
      additionalProperties: false,
    },
  },
  {
    name: 'anmalda_brott_omraden',
    description: 'Anmälda brott per område inom en kommun (SCB:s områden, ungefär stadsdelar eller delar av en ort) enligt Polisens månadsfiler, de senaste månaderna: de områden där det anmäldes mest eller minst i förhållande till områdets storlek, med de vanligaste sorterna. Använd för frågor om var i en kommun det är mest eller minst brott, eller hur det är i en viss stadsdel.',
    strict: true,
    input_schema: {
      type: 'object' as const,
      properties: {
        kommun: { type: 'string', description: 'Kommunens namn, till exempel "Stockholm".' },
        sort: { type: 'string', enum: SORTS, description: 'Vilken sorts brott, eller "alla".' },
        ordning: { type: 'string', enum: ['mest', 'minst'], description: '"mest" eller "minst" först.' },
        manader: { type: 'integer', description: 'Hur många månader bakåt, 1 till 12. Gärna 3 eller fler, så att enstaka brott inte avgör.' },
        omrade: { type: 'string', description: 'Ett område eller en stadsdel att leta efter, till exempel "Rinkeby", eller tom text för alla.' },
      },
      required: ['kommun', 'sort', 'ordning', 'manader', 'omrade'],
      additionalProperties: false,
    },
  },
];

/** anmalda_brott_kommun: the months uploaded, the kommun's last year month by month, every kommun in the chosen month */
export function reportedKommun(
  input: { sort?: unknown },
  kommun: string,
  months: MonthInfo[],
  series: SeriesRow[],
  all: MonthKommunRow[],
) {
  const chosen = chosenMonth(months);
  if (!chosen) return { error: 'Polisens listor över anmälda brott finns inte uppladdade än.' };
  const sort = sortOf(input.sort);
  const pop = KOMMUN_POPULATION[kommun];
  const row = all.find((r) => r.kommun === kommun);
  const count = countOf(row, sort);
  const sweden = all.reduce((n, r) => n + countOf(r, sort), 0);

  // Its place among all kommuner per invånare, highest first
  const ranked = all
    .filter((r) => KOMMUN_POPULATION[r.kommun])
    .map((r) => ({ kommun: r.kommun, rate: countOf(r, sort) / KOMMUN_POPULATION[r.kommun] }))
    .sort((a, b) => b.rate - a.rate);
  const place = ranked.findIndex((r) => r.kommun === kommun);

  const prevKey = shiftMonth(chosen.month, -1);
  const lyKey = shiftMonth(chosen.month, -12);
  const comparison = (k: string, which: 'previous' | 'last_year') => {
    const uploaded = months.some((m) => key(m.month) === k);
    if (!uploaded) return null;
    const before = countOf(row, sort, which);
    const whole = isWhole(months, k);
    return {
      manad: monthLabel(k),
      antal: before,
      hel_manad: whole,
      forandring_procent: whole && chosen.days >= WHOLE_MONTH_DAYS ? percent(count, before) : null,
    };
  };

  const byMonth = new Map<string, number>();
  for (const s of series) {
    if (sort !== 'alla' && s.category !== sort) continue;
    byMonth.set(key(s.month), (byMonth.get(key(s.month)) ?? 0) + s.reports);
  }
  const perGroup = sort === 'alla'
    ? REPORTED_GROUPS
      .map((g) => {
        const n = countOf(row, g);
        const s = all.reduce((t, r) => t + countOf(r, g), 0);
        return { sort: g, antal: n, per_100_000_invanare: pop ? per100k(n, pop) : null, riket_per_100_000_invanare: per100k(s, SWEDEN_POPULATION) };
      })
      .filter((g) => g.antal > 0)
      .sort((a, b) => b.antal - a.antal)
    : undefined;

  return {
    kalla: SOURCE,
    kommun,
    invanare: pop ?? null,
    manad: monthLabel(chosen.month),
    hel_manad: chosen.days >= WHOLE_MONTH_DAYS,
    sort,
    antal: count,
    per_100_000_invanare: pop ? per100k(count, pop) : null,
    riket_per_100_000_invanare: per100k(sweden, SWEDEN_POPULATION),
    ganger_rikets_niva: pop && sweden ? round1((count / pop) / (sweden / SWEDEN_POPULATION)) : null,
    plats_bland_kommunerna: place >= 0 ? { plats: place + 1, av: ranked.length, forklaring: '1 = flest per invånare' } : null,
    manaden_innan: comparison(prevKey, 'previous'),
    samma_manad_i_fjol: comparison(lyKey, 'last_year'),
    ...(perGroup ? { per_sort: perGroup } : {}),
    manad_for_manad: [...months]
      .filter((m) => m.month <= chosen.month)
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, 13)
      .map((m) => ({ manad: monthLabel(m.month), antal: byMonth.get(key(m.month)) ?? 0, hel_manad: m.days >= WHOLE_MONTH_DAYS })),
    obs: `${OBS} Jämför bara hela månader med varandra.`,
  };
}

/** anmalda_brott_ranking: every kommun in the chosen month */
export function reportedRanking(input: { sort?: unknown; ordning?: unknown; min_invanare?: unknown }, months: MonthInfo[], all: MonthKommunRow[]) {
  const chosen = chosenMonth(months);
  if (!chosen) return { error: 'Polisens listor över anmälda brott finns inte uppladdade än.' };
  const sort = sortOf(input.sort);
  const lowest = input.ordning === 'lagst';
  const minPop = Math.max(0, Math.round(Number(input.min_invanare) || 0));
  const lyWhole = isWhole(months, shiftMonth(chosen.month, -12));
  const sweden = all.reduce((n, r) => n + countOf(r, sort), 0);
  const byKommun = new Map(all.map((r) => [r.kommun, r]));
  // Every kommun, those without reports too, so "lägst" means something
  const rows = Object.entries(KOMMUN_POPULATION)
    .filter(([, pop]) => pop >= minPop)
    .map(([kommun, invanare]) => {
      const r = byKommun.get(kommun);
      const antal = countOf(r, sort);
      return {
        kommun,
        antal,
        invanare,
        per_100_000_invanare: per100k(antal, invanare),
        forandring_mot_i_fjol_procent: lyWhole ? percent(antal, countOf(r, sort, 'last_year')) : null,
      };
    })
    .sort((a, b) => (lowest ? a.per_100_000_invanare - b.per_100_000_invanare : b.per_100_000_invanare - a.per_100_000_invanare) || b.invanare - a.invanare);
  return {
    kalla: SOURCE,
    manad: monthLabel(chosen.month),
    hel_manad: chosen.days >= WHOLE_MONTH_DAYS,
    sort,
    ...(minPop ? { bara_kommuner_med_minst_invanare: minPop } : {}),
    riket_per_100_000_invanare: per100k(sweden, SWEDEN_POPULATION),
    kommuner_i_urvalet: rows.length,
    [lowest ? 'lagst' : 'hogst']: rows.slice(0, 10),
    obs: OBS,
  };
}

// SCB's DeSO areas (700 to 2 700 people each) per named RegSO area: a rough measure of its size
const desoCount = new Map<number, number>();
for (const i of Object.values(REGSO.d)) desoCount.set(i, (desoCount.get(i) ?? 0) + 1);

const fold = (s: string) => s.toLocaleLowerCase('sv-SE').replace(/[^a-zåäö0-9]+/g, ' ').trim();

/** anmalda_brott_omraden: one kommun's reports per DeSO and group for the period */
export function reportedAreas(
  input: { sort?: unknown; ordning?: unknown; omrade?: unknown },
  kommun: string,
  period: { from: string; to: string; months: number },
  rows: AreaRow[],
) {
  const sort = sortOf(input.sort);
  const least = input.ordning === 'minst';
  const wanted = fold(String(input.omrade ?? ''));
  const areas = new Map<number, { total: number; groups: Map<string, number> }>();
  let kommunTotal = 0;
  for (const r of rows) {
    if (sort !== 'alla' && r.category !== sort) continue;
    kommunTotal += r.reports;
    const i = REGSO.d[r.deso];
    if (i === undefined) continue;
    const a = areas.get(i) ?? { total: 0, groups: new Map() };
    a.total += r.reports;
    a.groups.set(r.category, (a.groups.get(r.category) ?? 0) + r.reports);
    areas.set(i, a);
  }
  if (!rows.length) {
    return { error: `Det finns inga uppgifter per område för ${kommun} under perioden. De kommer från Polisens månadsfiler, som inte alltid är uppladdade för de senaste månaderna.` };
  }
  // Every named area in the kommun, those without reports too, by the DeSO code's kommun number
  const kommunCode = rows[0].deso.slice(0, 4);
  const all = REGSO.r
    .map(([code, name], i) => ({ code, name, i }))
    .filter((a) => a.code.startsWith(kommunCode))
    .map((a) => {
      const found = areas.get(a.i);
      const total = found?.total ?? 0;
      const size = desoCount.get(a.i) ?? 1;
      return {
        omrade: a.name,
        antal: total,
        smaomraden: size,
        per_smaomrade: round1(total / size),
        vanligast: found ? [...found.groups].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([g, n]) => ({ sort: g, antal: n })) : [],
      };
    });
  const perDesoKommun = all.length ? round1(kommunTotal / all.reduce((n, a) => n + a.smaomraden, 0)) : null;
  const ordered = [...all]
    .filter((a) => least || a.antal >= MIN_AREA_REPORTS)
    .sort((a, b) => (least ? a.per_smaomrade - b.per_smaomrade : b.per_smaomrade - a.per_smaomrade) || b.smaomraden - a.smaomraden);
  const matching = wanted ? all.filter((a) => fold(a.omrade).includes(wanted)) : [];
  return {
    kalla: 'Polisens månadsfiler över anmälda brott, per SCB-område',
    kommun,
    period: `${period.from} till ${period.to} (${period.months} ${period.months === 1 ? 'månad' : 'månader'})`,
    sort,
    antal_i_kommunen: kommunTotal,
    omraden_i_kommunen: all.length,
    kommunen_per_smaomrade: perDesoKommun,
    ...(wanted ? { sokt_omrade: matching.length ? matching.slice(0, 5) : `Inget område i ${kommun} heter något med "${String(input.omrade)}".` } : {}),
    [least ? 'minst' : 'mest']: ordered.slice(0, MAX_AREAS),
    obs: 'Områdena är SCB:s regionala statistikområden. Ett småområde har 700 till 2 700 invånare, så "per_smaomrade" jämför områden av olika storlek ungefär, inte exakt per invånare. Brott anmäls där de registreras, och i centrum och handelsområden med få boende blir siffrorna höga utan att det är farligare att bo där. Med få brott kan skillnaderna vara slumpen.',
  };
}
