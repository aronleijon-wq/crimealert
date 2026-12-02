-- Säkerhetsrapport: one kommun's property crime for a month, for security companies, in one JSON cell.
-- Run in Lovable (SQL editor), copy the cell "rapport" and save it as a .json file, then:
--   node scripts/lagesrapport/sakerhet.mjs rapport.json rapport.pdf
-- Change the kommun in "k", the dates in "p" and the customer's own areas in "z"
-- (a name, the middle as lat/lng, and a radius in km; leave "z" empty for none).
-- Only Polisen's public events leave the database (place rounded to about 100 m), never anything about users.
WITH p AS (
  SELECT timestamp '2026-11-01' AS m_start,   -- the report's month (Swedish time)
         timestamp '2026-12-01' AS m_end,
         timestamp '2026-10-01' AS prev_start  -- the month before, to compare with
),
k(kommun, pat) AS (VALUES ('Malmö', 'malmö')),
z(name, lat, lng, km) AS (VALUES
  ('Fosie industriområde', 55.5735, 13.0275, 1.0),
  ('Hyllie centrum', 55.5630, 12.9760, 1.0),
  ('Västra Hamnen', 55.6145, 12.9760, 1.0)
),
-- "time" is when Polisen published the event; when it happened is in the title
-- ("8 november 23.36, Inbrott, Malmö"), so that is used whenever the title has it
pub AS (
  SELECT a.title, a.area, a.lat, a.lng, a.location_precision, a.created_at, a.time,
         coalesce(nullif(a.original_type, ''), a.type) AS cat,
         (a.time AT TIME ZONE 'Europe/Stockholm') AS pt,
         regexp_match(a.title, '^(\d{1,2}) ([a-zåäö]+) (\d{1,2})[.:](\d{2})') AS tm
  FROM public.police_events_archive a, p
  WHERE (a.time AT TIME ZONE 'Europe/Stockholm') >= p.prev_start - interval '2 days'
    AND (a.time AT TIME ZONE 'Europe/Stockholm') < p.m_end + interval '2 days'
    -- break-ins, alarms, theft, damage, fires, robbery and trespass; not Polisen's daily summaries
    AND coalesce(nullif(a.original_type, ''), a.type) ~* 'inbrott|larm|stöld|skadegörelse|brand|^rån|intrång|hemfrid'
    AND coalesce(nullif(a.original_type, ''), a.type) !~* 'sammanfattning'
),
named AS (
  SELECT pub.*, array_position(ARRAY['januari','februari','mars','april','maj','juni','juli','augusti',
    'september','oktober','november','december'], lower(tm[2])) AS mo
  FROM pub
),
e AS (
  SELECT title, area, lat, lng, location_precision, cat, created_at, time,
    CASE WHEN mo IS NOT NULL AND tm[3]::int < 24 AND tm[4]::int < 60 THEN make_timestamp(
      extract(year FROM pt)::int - CASE WHEN mo = 12 AND extract(month FROM pt) = 1 THEN 1 ELSE 0 END,
      mo, tm[1]::int, tm[3]::int, tm[4]::int, 0) ELSE pt END AS lt,
    (tm IS NOT NULL AND mo IS NOT NULL) AS clock_known
  FROM named
  WHERE tm IS NULL OR mo IS NULL OR tm[1]::int BETWEEN 1 AND 31
),
ek AS (
  SELECT e.* FROM e, k WHERE
    (e.area IS NOT NULL AND e.area !~* 'län$' AND e.area ~* ('\m' || k.pat || 's?\M'))
    OR e.title ~* (',\s*' || k.pat || '\s*$')
)
SELECT json_build_object(
  'kind', 'sakerhet',
  'kommun', (SELECT kommun FROM k),
  'month', (SELECT to_char(m_start, 'YYYY-MM') FROM p),
  'prev', (SELECT to_char(prev_start, 'YYYY-MM') FROM p),
  'made', to_char(now() AT TIME ZONE 'Europe/Stockholm', 'YYYY-MM-DD HH24:MI'),
  'zones', (SELECT coalesce(json_agg(json_build_object('name', name, 'lat', lat, 'lng', lng, 'km', km)), '[]') FROM z),
  -- one row per event: when it happened, Polisen's category, the place rounded to about 100 m,
  -- and minutes from the event to Polisen's publication and from there to CrimeAlert
  'events', (SELECT coalesce(json_agg(x ORDER BY x.t), '[]') FROM (
      SELECT to_char(lt, 'YYYY-MM-DD HH24:MI') AS t, clock_known AS c, cat,
             CASE WHEN location_precision IN ('street', 'district') THEN round(lat::numeric, 3) END AS lat,
             CASE WHEN location_precision IN ('street', 'district') THEN round(lng::numeric, 3) END AS lng,
             CASE WHEN clock_known THEN round(extract(epoch FROM ((time AT TIME ZONE 'Europe/Stockholm') - lt)) / 60) END AS pol,
             round(extract(epoch FROM (created_at - time)) / 60) AS us
      FROM ek, p WHERE lt >= p.prev_start AND lt < p.m_end) x)
) AS rapport;
