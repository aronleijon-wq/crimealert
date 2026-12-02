-- Fastighetsrapport: events around a list of properties, as a single JSON cell.
-- Run in Lovable (SQL editor), copy the cell "fastighet" and save it as a .json file, then:
--   node scripts/lagesrapport/fastighet.mjs fastighet.json fastighet.pdf
--
-- Change three things:
--   "p": the report week (its Monday), the radius in metres, and the kommun
--   "f": the properties, one row each: name, lat, lng. Use the customer's own buildings or
--        well-known places, never a private person's home.
-- Only Polisen's own public titles and times leave the database, never anything about users.
--
-- The column "sammanfattning" can be read straight in Lovable: per property, events within the
-- radius this week, last week, the last 4 weeks (this week included), an ordinary week, and the
-- nearest events of the last 4 weeks. Everything else is for fastighet.mjs.
WITH p AS (
  SELECT date '2026-11-23' AS vecka,        -- Monday of the report week (Swedish time)
         300 AS radie,                      -- metres around each property
         1000 AS omrade,                    -- metres: the surrounding area ("stadsdelen") to compare with
         date '2026-09-28' AS fran,         -- the archive's first day: an ordinary week is counted from here
         'Malmö' AS kommun, 'malmö' AS pat  -- the kommun, for how many events could be placed at all
),
f(namn, lat, lng) AS (VALUES
  ('Rosengårds centrum', 55.5860, 13.0455),
  ('Möllevångstorget', 55.5910, 13.0090),
  ('Sevedsplan', 55.5828, 13.0149),
  ('Nydalatorget', 55.5733, 13.0203),
  ('Västra Hamnen', 55.6128, 12.9833)
),
-- "time" is when Polisen published the event; when it happened is in the title
-- ("8 november 23.36, Mordbrand, Malmö"), so that is used whenever the title has it
pub AS (
  SELECT a.title, a.area, a.lat, a.lng, a.location_precision,
         coalesce(nullif(a.original_type, ''), a.type) AS cat,
         (a.time AT TIME ZONE 'Europe/Stockholm') AS pt,
         regexp_match(a.title, '^(\d{1,2}) ([a-zåäö]+) (\d{1,2})[.:](\d{2})') AS tm
  FROM public.police_events_archive a, p
  WHERE (a.time AT TIME ZONE 'Europe/Stockholm') >= p.fran - interval '2 days'
    AND (a.time AT TIME ZONE 'Europe/Stockholm') < p.vecka + interval '9 days'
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
-- Every source in one list. Traffic is left out: it says nothing about a building.
-- When Polisen's daily lists (all reported crimes) arrive, add them here with UNION ALL and the
-- same columns, with their own name in "src"; fastighet.mjs counts every source.
ev AS (
  SELECT 'polisen' AS src, e.*, p.kommun AS kommun
  FROM e, p
  WHERE e.lt >= p.fran AND e.lt < p.vecka + interval '7 days'
    AND e.cat !~* 'trafik|rattfylleri'
),
-- Only events Polisen placed on a street or district can be measured from a building
near AS (
  SELECT f.namn, ev.src, ev.cat, ev.title, ev.lt,
    round(6371000 * 2 * asin(sqrt(
      power(sin(radians(ev.lat - f.lat) / 2), 2)
      + cos(radians(f.lat)) * cos(radians(ev.lat)) * power(sin(radians(ev.lng - f.lng) / 2), 2))))::int AS m
  FROM f JOIN ev ON ev.location_precision IN ('street', 'district') AND ev.lat IS NOT NULL
    AND abs(ev.lat - f.lat) < 0.02 AND abs(ev.lng - f.lng) < 0.035
),
n AS (SELECT near.* FROM near, p WHERE near.m <= p.omrade),
inside AS (SELECT n.* FROM n, p WHERE n.m <= p.radie)
SELECT json_build_object(
  'kommun', (SELECT kommun FROM p),
  'vecka', (SELECT to_char(vecka, 'YYYY-MM-DD') FROM p),
  'fran', (SELECT to_char(fran, 'YYYY-MM-DD') FROM p),
  'radie', (SELECT radie FROM p),
  'omrade', (SELECT omrade FROM p),
  'made', to_char(now() AT TIME ZONE 'Europe/Stockholm', 'YYYY-MM-DD HH24:MI'),
  'timeFromTitle', true,
  'fastigheter', (SELECT json_agg(json_build_object('namn', namn, 'lat', lat, 'lng', lng)) FROM f),
  -- for reading in Lovable
  'sammanfattning', (SELECT json_agg(x) FROM (
      SELECT f.namn,
        count(i.*) FILTER (WHERE i.lt >= p.vecka) AS denna_vecka,
        count(i.*) FILTER (WHERE i.lt >= p.vecka - 7 AND i.lt < p.vecka) AS forra_veckan,
        count(i.*) FILTER (WHERE i.lt >= p.vecka - 21) AS fyra_veckor,
        round(count(i.*) FILTER (WHERE i.lt < p.vecka)::numeric / greatest((p.vecka - p.fran) / 7, 1), 1) AS vanlig_vecka,
        count(i.*) FILTER (WHERE i.lt >= p.vecka - 21 AND i.cat ~* 'brand') AS brand_4v,
        count(i.*) FILTER (WHERE i.lt >= p.vecka - 21 AND i.cat ~* 'skadegörelse') AS skadegorelse_4v,
        count(i.*) FILTER (WHERE i.lt >= p.vecka - 21 AND i.cat ~* 'inbrott') AS inbrott_4v,
        (SELECT json_agg(json_build_object('m', y.m, 'tid', to_char(y.lt, 'YYYY-MM-DD HH24:MI'), 'rubrik', y.title) ORDER BY y.m)
         FROM (SELECT * FROM inside WHERE inside.namn = f.namn AND inside.lt >= p.vecka - 21 ORDER BY m LIMIT 5) y) AS narmast
      FROM f CROSS JOIN p LEFT JOIN inside i ON i.namn = f.namn
      GROUP BY f.namn, p.vecka, p.fran) x),
  -- every event within the surrounding area of a property, with its distance in metres
  'events', (SELECT json_agg(json_build_object('f', namn, 'm', m, 't', to_char(lt, 'YYYY-MM-DD HH24:MI'),
      'cat', cat, 'title', title, 'src', src) ORDER BY namn, lt) FROM n),
  -- the whole kommun per week and source: how many events there were, and how many had a place
  -- precise enough for a radius
  'kommunWeeks', (SELECT json_agg(x) FROM (
      SELECT ev.src, to_char(date_trunc('week', ev.lt), 'YYYY-MM-DD') AS w, count(*) AS n,
        count(*) FILTER (WHERE ev.location_precision IN ('street', 'district') AND ev.lat IS NOT NULL) AS placed
      FROM ev, p
      WHERE (ev.area IS NOT NULL AND ev.area !~* 'län$' AND ev.area ~* ('\m' || p.pat || 's?\M'))
         OR ev.title ~* (',\s*' || p.pat || '\s*$')
      GROUP BY 1, 2) x)
) AS fastighet;
