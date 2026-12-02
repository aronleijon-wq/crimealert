// Prints the query that gives all data for one kommun's report, one month, as a single JSON cell.
//   node scripts/lagesrapport/sql.mjs Helsingborg 2026-11 > rapport.sql
//   node scripts/lagesrapport/sql.mjs Malmö 2026-11 Göteborg Stockholm   (own comparison kommuner)
// Run the query in Lovable (SQL editor), copy the cell "rapport" into a .json file, then build
// the PDF with build.mjs (lägesrapport) or kommun.mjs (kommunrapport).
// Without own comparison kommuner, four of about the same size are chosen (shared.mjs).
// Only counts and Polisen's own public titles leave the database, never anything about users.
import { pop, shiftMonth, similarKommuner } from './shared.mjs';

/** The first day the archive holds Polisen's events for (src/lib/crimeAtlas ARCHIVE_START) */
const ARCHIVE_START = '2026-09-28';

export function reportSql(kommun, month, compare = similarKommuner(kommun)) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error(`Månaden ska skrivas som 2026-11, inte ${month}`);
  for (const k of [kommun, ...compare]) if (!pop(k)) throw new Error(`Okänd kommun: ${k}`);
  const q = (s) => `'${s.replace(/'/g, "''")}'`;
  // Twelve weeks of trend, but never before the archive starts
  const twelveWeeks = new Date(Date.parse(`${month}-01T00:00:00Z`) - 84 * 86400000).toISOString().slice(0, 10);
  const weeksFrom = twelveWeeks > ARCHIVE_START ? twelveWeeks : ARCHIVE_START;
  const rows = [kommun, ...compare]
    .map((k, i) => `  (${q(k)}, ${q(k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))}, ${i})`)
    .join(',\n');
  return `-- Rapport: ${kommun}, ${month}, jämförd med ${compare.join(', ')}. Gjord av scripts/lagesrapport/sql.mjs.
WITH p AS (
  SELECT timestamp '${month}-01' AS m_start,
         timestamp '${shiftMonth(month, 1)}-01' AS m_end,
         timestamp '${shiftMonth(month, -1)}-01' AS prev_start,
         timestamp '${weeksFrom}' AS weeks_from
),
k(kommun, pat, ord) AS (VALUES
${rows}
),
-- "time" is when Polisen published the event; when it happened is in the title
-- ("8 november 23.36, Mordbrand, Malmö"), so that is used whenever the title has it
pub AS (
  SELECT a.title, a.area, a.lat, a.lng, a.location_precision,
         coalesce(nullif(a.original_type, ''), a.type) AS cat,
         (a.time AT TIME ZONE 'Europe/Stockholm') AS pt,
         regexp_match(a.title, '^(\\d{1,2}) ([a-zåäö]+) (\\d{1,2})[.:](\\d{2})') AS tm
  FROM public.police_events_archive a, p
  WHERE (a.time AT TIME ZONE 'Europe/Stockholm') >= least(p.weeks_from, p.prev_start) - interval '2 days'
    AND (a.time AT TIME ZONE 'Europe/Stockholm') < p.m_end + interval '2 days'
    AND coalesce(nullif(a.original_type, ''), a.type) !~* 'sammanfattning'
),
named AS (
  SELECT pub.*, array_position(ARRAY['januari','februari','mars','april','maj','juni','juli','augusti',
    'september','oktober','november','december'], lower(tm[2])) AS mo
  FROM pub
),
e AS (
  SELECT title, area, lat, lng, location_precision, cat,
    CASE WHEN mo IS NOT NULL AND tm[3]::int < 24 AND tm[4]::int < 60 THEN make_timestamp(
      extract(year FROM pt)::int - CASE WHEN mo = 12 AND extract(month FROM pt) = 1 THEN 1 ELSE 0 END,
      mo, tm[1]::int, tm[3]::int, tm[4]::int, 0) ELSE pt END AS lt
  FROM named
  WHERE tm IS NULL OR mo IS NULL OR tm[1]::int BETWEEN 1 AND 31
),
ek AS (
  SELECT e.*, k.kommun, k.ord FROM e JOIN k ON
    (e.area IS NOT NULL AND e.area !~* 'län$' AND e.area ~* ('\\m' || k.pat || 's?\\M'))
    OR e.title ~* (',\\s*' || k.pat || '\\s*$')
)
SELECT json_build_object(
  'kommun', (SELECT kommun FROM k WHERE ord = 0),
  'compare', (SELECT json_agg(kommun ORDER BY ord) FROM k WHERE ord > 0),
  'month', (SELECT to_char(m_start, 'YYYY-MM') FROM p),
  'prev', (SELECT to_char(prev_start, 'YYYY-MM') FROM p),
  'made', to_char(now() AT TIME ZONE 'Europe/Stockholm', 'YYYY-MM-DD HH24:MI'),
  'timeFromTitle', true,
  -- per kommun, month and Polisen category
  'months', (SELECT json_agg(x) FROM (
      SELECT ek.kommun, to_char(lt, 'YYYY-MM') AS m, cat, count(*) AS n
      FROM ek, p WHERE lt >= p.prev_start AND lt < p.m_end GROUP BY 1, 2, 3) x),
  -- all of Sweden, per month and category
  'riket', (SELECT json_agg(x) FROM (
      SELECT to_char(lt, 'YYYY-MM') AS m, cat, count(*) AS n
      FROM e, p WHERE lt >= p.prev_start AND lt < p.m_end GROUP BY 1, 2) x),
  -- per kommun and week (Monday)
  'weeks', (SELECT json_agg(x) FROM (
      SELECT ek.kommun, to_char(date_trunc('week', lt), 'YYYY-MM-DD') AS w, count(*) AS n
      FROM ek, p WHERE lt >= p.weeks_from AND lt < p.m_end GROUP BY 1, 2) x),
  -- the report's kommun, the report's month: weekday (1 = Monday) and hour
  'clock', (SELECT json_agg(x) FROM (
      SELECT extract(isodow FROM lt)::int AS d, extract(hour FROM lt)::int AS h, count(*) AS n
      FROM ek, p WHERE ord = 0 AND lt >= p.m_start AND lt < p.m_end GROUP BY 1, 2) x),
  -- the report's kommun, events placed on a street or district, rounded to about 100 m, with the hour
  'points', (SELECT json_agg(x) FROM (
      SELECT round(lat::numeric, 3) AS lat, round(lng::numeric, 3) AS lng, to_char(lt, 'YYYY-MM') AS m, cat,
             extract(hour FROM lt)::int AS h, count(*) AS n
      FROM ek, p WHERE ord = 0 AND lt >= p.prev_start AND lt < p.m_end AND lat IS NOT NULL
        AND location_precision IN ('street', 'district') GROUP BY 1, 2, 3, 4, 5) x),
  -- the report's kommun, the report's month: the most serious events, with Polisen's title
  'serious', (SELECT json_agg(x ORDER BY x.t) FROM (
      SELECT to_char(lt, 'YYYY-MM-DD HH24:MI') AS t, cat, title
      FROM ek, p WHERE ord = 0 AND lt >= p.m_start AND lt < p.m_end
        AND cat ~* 'skottlossning|detonation|explosion|sprängning|mord|dråp|^rån') x)
) AS rapport;
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [kommun, month, ...compare] = process.argv.slice(2);
  if (!kommun || !month) {
    console.error('Användning: node scripts/lagesrapport/sql.mjs <kommun> <månad, t.ex. 2026-11> [jämförelsekommuner …]');
    process.exit(1);
  }
  process.stdout.write(reportSql(kommun, month, compare.length ? compare : undefined));
}
