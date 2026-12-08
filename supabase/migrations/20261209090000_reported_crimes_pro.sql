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

-- For everyone: the months uploaded, with how many days each holds and which. No numbers of crimes.
CREATE OR REPLACE FUNCTION public.reported_crime_months()
RETURNS TABLE (month date, days integer, first_day date, last_day date)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT date_trunc('month', r.list_date)::date, count(DISTINCT r.list_date)::integer, min(r.list_date), max(r.list_date)
  FROM public.reported_crime_counts r
  GROUP BY 1
  ORDER BY 1 DESC;
$$;
REVOKE ALL ON FUNCTION public.reported_crime_months() FROM public;
GRANT EXECUTE ON FUNCTION public.reported_crime_months() TO anon, authenticated;

-- Every municipality in one month (Pro): its reports, the month before, and its reports per group,
-- for Djupanalys to rank and compare them. One row per municipality, so it fits in one answer.
CREATE OR REPLACE FUNCTION public.reported_month_kommuner(_month date)
RETURNS TABLE (kommun text, reports integer, previous integer, categories jsonb)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  start date := date_trunc('month', _month)::date;
BEGIN
  IF NOT public.can_see_reported_crimes() THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN QUERY
    WITH per AS (
      SELECT r.kommun AS k, c.category AS g,
        coalesce(sum(r.reports) FILTER (WHERE r.list_date >= start), 0) AS now_n,
        coalesce(sum(r.reports) FILTER (WHERE r.list_date < start), 0) AS prev_n
      FROM public.reported_crime_counts r
      JOIN public.crime_codes c ON c.id = r.code_id AND c.category <> 'Ej brott'
      WHERE r.kommun <> '' AND r.list_date >= (start - interval '1 month')::date AND r.list_date < (start + interval '1 month')::date
      GROUP BY 1, 2
    )
    SELECT per.k, sum(per.now_n)::integer, sum(per.prev_n)::integer,
      coalesce(jsonb_object_agg(per.g, per.now_n) FILTER (WHERE per.now_n > 0), '{}'::jsonb)
    FROM per
    GROUP BY per.k;
END;
$$;
REVOKE ALL ON FUNCTION public.reported_month_kommuner(date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reported_month_kommuner(date) TO authenticated;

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
