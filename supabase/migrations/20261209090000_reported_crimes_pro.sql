-- All reported crimes (Polisens listor över anmälda brott) become part of Pro: Djupanalys compares
-- the municipalities month by month, and the municipality pages and monthly reports show them in
-- full. Without Pro, the site shows only Polisen's published events, so the numbers are guarded
-- here and not only on the page. Which months exist stays open to everyone, so a page can say
-- that there is something to unlock.

-- Pro (pro_status or an App Store subscription) or admin
CREATE OR REPLACE FUNCTION public.can_see_reported_crimes()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (public.has_pro(auth.uid()) OR public.has_role(auth.uid(), 'admin'));
$$;
REVOKE ALL ON FUNCTION public.can_see_reported_crimes() FROM public;
GRANT EXECUTE ON FUNCTION public.can_see_reported_crimes() TO authenticated;

-- The municipality page and the monthly report now read every municipality's month at once
-- (reported_month_kommuner), to compare with the country
DROP FUNCTION IF EXISTS public.kommun_reported_week(text);
DROP FUNCTION IF EXISTS public.kommun_reported_month(text, date);

-- Sums per month, municipality and group, so Djupanalys stays quick with years of history
-- (reported_crime_counts has a row per day, municipality and crime code: millions over the years).
-- refresh_reported_crime_sums fills them; the admin page calls it after each upload.
CREATE TABLE IF NOT EXISTS public.reported_crime_month_sums (
  month date NOT NULL,
  -- '' where Polisen wrote "ÖVRIGA"; the pages compare only named municipalities
  kommun text NOT NULL,
  category text NOT NULL,
  reports integer NOT NULL,
  PRIMARY KEY (month, kommun, category)
);
CREATE TABLE IF NOT EXISTS public.reported_crime_month_days (
  month date PRIMARY KEY,
  -- Days with reports registered: a whole month has 28 to 31 from the monthly file, about 21 from dygnslistor
  days integer NOT NULL,
  first_day date NOT NULL,
  last_day date NOT NULL
);
ALTER TABLE public.reported_crime_month_sums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reported_crime_month_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reported_crime_month_sums, public.reported_crime_month_days FROM anon, authenticated;
GRANT ALL ON public.reported_crime_month_sums, public.reported_crime_month_days TO service_role;

-- Sums the months from _from to _to again (all months without them). Admin, or this migration.
CREATE OR REPLACE FUNCTION public.refresh_reported_crime_sums(_from date DEFAULT NULL, _to date DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m_from date := date_trunc('month', coalesce(_from, date '1900-01-01'))::date;
  m_to date := (date_trunc('month', coalesce(_to, date '2999-12-01')) + interval '1 month')::date;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  DELETE FROM public.reported_crime_month_sums WHERE month >= m_from AND month < m_to;
  DELETE FROM public.reported_crime_month_days WHERE month >= m_from AND month < m_to;
  INSERT INTO public.reported_crime_month_sums (month, kommun, category, reports)
    SELECT date_trunc('month', r.list_date)::date, r.kommun, c.category, sum(r.reports)::integer
    FROM public.reported_crime_counts r JOIN public.crime_codes c ON c.id = r.code_id
    WHERE r.list_date >= m_from AND r.list_date < m_to AND c.category <> 'Ej brott'
    GROUP BY 1, 2, 3;
  INSERT INTO public.reported_crime_month_days (month, days, first_day, last_day)
    SELECT date_trunc('month', r.list_date)::date, count(DISTINCT r.list_date)::integer, min(r.list_date), max(r.list_date)
    FROM public.reported_crime_counts r
    WHERE r.list_date >= m_from AND r.list_date < m_to
    GROUP BY 1;
END;
$$;
REVOKE ALL ON FUNCTION public.refresh_reported_crime_sums(date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.refresh_reported_crime_sums(date, date) TO authenticated;
SELECT public.refresh_reported_crime_sums();

-- For everyone: the months uploaded, with how many days each holds and which. No numbers of crimes.
CREATE OR REPLACE FUNCTION public.reported_crime_months()
RETURNS TABLE (month date, days integer, first_day date, last_day date)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.month, d.days, d.first_day, d.last_day FROM public.reported_crime_month_days d ORDER BY 1 DESC;
$$;
REVOKE ALL ON FUNCTION public.reported_crime_months() FROM public;
GRANT EXECUTE ON FUNCTION public.reported_crime_months() TO anon, authenticated;

-- Every municipality in one month (Pro): its reports in all and per group, the same for the month
-- before and for the same month a year earlier, for Djupanalys to rank, compare and find changes.
-- One row per municipality, so it fits in one answer.
CREATE OR REPLACE FUNCTION public.reported_month_kommuner(_month date)
RETURNS TABLE (kommun text, reports integer, previous integer, last_year integer, categories jsonb, previous_categories jsonb, last_year_categories jsonb)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m date := date_trunc('month', _month)::date;
  prev date := (date_trunc('month', _month) - interval '1 month')::date;
  ly date := (date_trunc('month', _month) - interval '1 year')::date;
BEGIN
  IF NOT public.can_see_reported_crimes() THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN QUERY
    WITH per AS (
      SELECT s.kommun AS k, s.category AS g,
        coalesce(sum(s.reports) FILTER (WHERE s.month = m), 0) AS now_n,
        coalesce(sum(s.reports) FILTER (WHERE s.month = prev), 0) AS prev_n,
        coalesce(sum(s.reports) FILTER (WHERE s.month = ly), 0) AS ly_n
      FROM public.reported_crime_month_sums s
      WHERE s.kommun <> '' AND s.month IN (m, prev, ly)
      GROUP BY 1, 2
    )
    SELECT per.k, sum(per.now_n)::integer, sum(per.prev_n)::integer, sum(per.ly_n)::integer,
      coalesce(jsonb_object_agg(per.g, per.now_n) FILTER (WHERE per.now_n > 0), '{}'::jsonb),
      coalesce(jsonb_object_agg(per.g, per.prev_n) FILTER (WHERE per.prev_n > 0), '{}'::jsonb),
      coalesce(jsonb_object_agg(per.g, per.ly_n) FILTER (WHERE per.ly_n > 0), '{}'::jsonb)
    FROM per
    GROUP BY per.k;
END;
$$;
REVOKE ALL ON FUNCTION public.reported_month_kommuner(date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reported_month_kommuner(date) TO authenticated;

-- Month by month and per group, for one municipality or (null) the whole country (Pro): the
-- trends in Djupanalys. At most ten years in one answer.
CREATE OR REPLACE FUNCTION public.reported_crime_series(_kommun text, _from date, _to date)
RETURNS TABLE (month date, category text, reports integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.can_see_reported_crimes() THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN QUERY
    SELECT s.month, s.category, sum(s.reports)::integer
    FROM public.reported_crime_month_sums s
    WHERE s.kommun <> '' AND (_kommun IS NULL OR s.kommun = _kommun)
      AND s.month BETWEEN date_trunc('month', _from)::date AND least(_to, _from + 3660)
    GROUP BY 1, 2
    ORDER BY 1, 2;
END;
$$;
REVOKE ALL ON FUNCTION public.reported_crime_series(text, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reported_crime_series(text, date, date) TO authenticated;

-- Crime codes and areas in one municipality: now for Pro too, not only admin
CREATE OR REPLACE FUNCTION public.reported_crime_details(_kommun text, _from date, _to date)
RETURNS TABLE (list_date date, category text, crime text, reports integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.can_see_reported_crimes() THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN QUERY
    SELECT r.list_date, c.category, c.crime, sum(r.reports)::integer
    FROM public.reported_crime_counts r JOIN public.crime_codes c ON c.id = r.code_id
    WHERE r.kommun = _kommun AND r.list_date BETWEEN _from AND least(_to, _from + 400) AND c.category <> 'Ej brott'
    GROUP BY 1, 2, 3
    ORDER BY 1, 4 DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.reported_crime_areas(_kommun text, _from date, _to date)
RETURNS TABLE (deso text, category text, reports integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.can_see_reported_crimes() THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN QUERY
    SELECT a.deso, c.category, sum(a.reports)::integer
    FROM public.reported_crime_area_counts a JOIN public.crime_codes c ON c.id = a.code_id
    WHERE a.kommun = _kommun AND a.list_date BETWEEN _from AND least(_to, _from + 400) AND c.category <> 'Ej brott'
    GROUP BY 1, 2;
END;
$$;

NOTIFY pgrst, 'reload schema';
