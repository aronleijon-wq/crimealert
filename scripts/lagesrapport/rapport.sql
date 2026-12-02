-- Lägesrapport: all data for one kommun's monthly report in a single JSON cell.
-- Run in Lovable (SQL editor), copy the cell "rapport" and save it as a .json file, then:
--   node scripts/lagesrapport/build.mjs rapport.json rapport.pdf
-- Change the rows in "k" (the first is the report's kommun, the rest are compared with it)
-- and the dates in "p" (the month the report is about, and the day weekly trends start).
-- Only counts and Polisen's own public titles leave the database, never anything about users.
WITH p AS (
  SELECT timestamp '2026-11-01' AS m_start,   -- the report's month (Swedish time)
         timestamp '2026-12-01' AS m_end,
         timestamp '2026-10-01' AS prev_start, -- the month before, to compare with
         timestamp '2026-09-28' AS weeks_from  -- weekly trend from here (the archive's first day)
),
k(kommun, pat, ord) AS (VALUES
  ('Malmö', 'malmö', 0),
  ('Göteborg', 'göteborg', 1),
  ('Stockholm', 'stockholm', 2),
  ('Uppsala', 'uppsala', 3),
  ('Helsingborg', 'helsingborg', 4)
),
e AS (
  SELECT a.title, a.area, a.lat, a.lng, a.location_precision,
         coalesce(nullif(a.original_type, ''), a.type) AS cat,
         (a.time AT TIME ZONE 'Europe/Stockholm') AS lt
  FROM public.police_events_archive a, p
  WHERE (a.time AT TIME ZONE 'Europe/Stockholm') >= least(p.weeks_from, p.prev_start)
    AND (a.time AT TIME ZONE 'Europe/Stockholm') < p.m_end
    AND coalesce(nullif(a.original_type, ''), a.type) !~* 'sammanfattning'
),
ek AS (
  SELECT e.*, k.kommun, k.ord FROM e JOIN k ON
    (e.area IS NOT NULL AND e.area !~* 'län$' AND e.area ~* ('\m' || k.pat || 's?\M'))
    OR e.title ~* (',\s*' || k.pat || '\s*$')
)
SELECT json_build_object(
  'kommun', (SELECT kommun FROM k WHERE ord = 0),
  'compare', (SELECT json_agg(kommun ORDER BY ord) FROM k WHERE ord > 0),
  'month', (SELECT to_char(m_start, 'YYYY-MM') FROM p),
  'prev', (SELECT to_char(prev_start, 'YYYY-MM') FROM p),
  'made', to_char(now() AT TIME ZONE 'Europe/Stockholm', 'YYYY-MM-DD HH24:MI'),
  -- per kommun, month and Polisen category
  'months', (SELECT json_agg(x) FROM (
      SELECT ek.kommun, to_char(lt, 'YYYY-MM') AS m, cat, count(*) AS n
      FROM ek, p WHERE lt >= p.prev_start GROUP BY 1, 2, 3) x),
  -- all of Sweden, per month and category
  'riket', (SELECT json_agg(x) FROM (
      SELECT to_char(lt, 'YYYY-MM') AS m, cat, count(*) AS n
      FROM e, p WHERE lt >= p.prev_start GROUP BY 1, 2) x),
  -- per kommun and week (Monday)
  'weeks', (SELECT json_agg(x) FROM (
      SELECT ek.kommun, to_char(date_trunc('week', lt), 'YYYY-MM-DD') AS w, count(*) AS n
      FROM ek, p WHERE lt >= p.weeks_from GROUP BY 1, 2) x),
  -- the report's kommun, the report's month: weekday (1 = Monday) and hour
  'clock', (SELECT json_agg(x) FROM (
      SELECT extract(isodow FROM lt)::int AS d, extract(hour FROM lt)::int AS h, count(*) AS n
      FROM ek, p WHERE ord = 0 AND lt >= p.m_start GROUP BY 1, 2) x),
  -- the report's kommun, events placed on a street or district, rounded to about 100 m
  'points', (SELECT json_agg(x) FROM (
      SELECT round(lat::numeric, 3) AS lat, round(lng::numeric, 3) AS lng, to_char(lt, 'YYYY-MM') AS m, cat, count(*) AS n
      FROM ek, p WHERE ord = 0 AND lt >= p.prev_start AND lat IS NOT NULL
        AND location_precision IN ('street', 'district') GROUP BY 1, 2, 3, 4) x),
  -- the report's kommun, the report's month: the most serious events, with Polisen's title
  'serious', (SELECT json_agg(x ORDER BY x.t) FROM (
      SELECT to_char(lt, 'YYYY-MM-DD HH24:MI') AS t, cat, title
      FROM ek, p WHERE ord = 0 AND lt >= p.m_start
        AND cat ~* 'skottlossning|detonation|explosion|sprängning|mord|dråp|^rån') x)
) AS rapport;
