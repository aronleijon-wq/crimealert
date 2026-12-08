-- The events Polisen published about one kommun in a period, for the reports to kommuner and
-- companies (admin): when each happened, its kind, area and Polisen's public title. "time" is when
-- Polisen published the event; when it happened is in the title ("8 november 23.36, Mordbrand,
-- Malmö"), so that is used whenever the title has it (has_time). The ILIKE only narrows the rows
-- down; the report matches the kommun with the site's own rules (lib/policeTiming).
CREATE OR REPLACE FUNCTION public.report_events(_kommun text, _from date, _to date)
RETURNS TABLE (happened timestamp, has_time boolean, category text, area text, title text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  IF length(_kommun) NOT BETWEEN 2 AND 40 OR _to < _from OR _to > _from + 400 THEN
    RAISE EXCEPTION 'bad input';
  END IF;
  RETURN QUERY
    WITH pub AS (
      SELECT a.title, a.area,
             coalesce(nullif(a.original_type, ''), a.type) AS cat,
             (a.time AT TIME ZONE 'Europe/Stockholm') AS pt,
             regexp_match(a.title, '^(\d{1,2}) ([a-zåäö]+) (\d{1,2})[.:](\d{2})') AS tm
      FROM public.police_events_archive a
      WHERE a.time >= (_from::timestamp - interval '3 days') AT TIME ZONE 'Europe/Stockholm'
        AND a.time < (_to::timestamp + interval '3 days') AT TIME ZONE 'Europe/Stockholm'
        AND (a.area ILIKE '%' || replace(replace(replace(_kommun, '\', '\\'), '%', '\%'), '_', '\_') || '%'
          OR a.title ILIKE '%' || replace(replace(replace(_kommun, '\', '\\'), '%', '\%'), '_', '\_') || '%')
        AND coalesce(nullif(a.original_type, ''), a.type) !~* 'sammanfattning'
    ),
    named AS (
      SELECT pub.*, array_position(ARRAY['januari','februari','mars','april','maj','juni','juli','augusti',
        'september','oktober','november','december'], lower(pub.tm[2])) AS mo
      FROM pub
    ),
    timed AS (
      -- From the first of the month plus days and time, so a day the month lacks cannot fail
      SELECT CASE WHEN n.mo IS NOT NULL AND n.tm[1]::int BETWEEN 1 AND 31 AND n.tm[3]::int < 24 AND n.tm[4]::int < 60
               THEN make_date(
                 extract(year FROM n.pt)::int - CASE WHEN n.mo = 12 AND extract(month FROM n.pt) = 1 THEN 1 ELSE 0 END,
                 n.mo, 1)::timestamp
                 + make_interval(days => n.tm[1]::int - 1, hours => n.tm[3]::int, mins => n.tm[4]::int)
               ELSE n.pt END AS lt,
             (n.mo IS NOT NULL) AS timed,
             n.cat, n.area, n.title
      FROM named n
    )
    SELECT t.lt, t.timed, t.cat, t.area, t.title
    FROM timed t
    WHERE t.lt >= _from::timestamp AND t.lt < _to::timestamp + interval '1 day'
    ORDER BY t.lt
    LIMIT 20000;
END;
$$;
REVOKE ALL ON FUNCTION public.report_events(text, date, date) FROM public;
GRANT EXECUTE ON FUNCTION public.report_events(text, date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
