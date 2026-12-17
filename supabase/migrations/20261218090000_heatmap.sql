-- Värmekartan on the map page (components/heatmap): the reported crimes of the latest whole month
-- per DeSO area (SCB's 6 000-odd small areas), from Polisens månadsfil (reported_crime_area_counts).
-- Everyone sees how many; which crimes they are is Pro (heatmap_areas). Areas with fewer than 5
-- are left out, so a single crime in a small area never stands out. "Ej brott" (lost property and
-- the like) is not counted.
--
-- The month's sums are kept in heatmap_month_sums, made again at most every six hours, so the
-- map page never sums hundreds of thousands of rows for each visitor.

CREATE TABLE IF NOT EXISTS public.heatmap_month_sums (
  month date NOT NULL,
  deso text NOT NULL,
  reports integer NOT NULL,
  made_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (month, deso)
);
ALTER TABLE public.heatmap_month_sums ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.heatmap_month_sums FROM anon, authenticated;
GRANT ALL ON public.heatmap_month_sums TO service_role;

-- The latest month the monthly file covers whole (28 days or more registered), else the latest
CREATE OR REPLACE FUNCTION public.heatmap_latest_month()
RETURNS date
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(
    (SELECT max(month) FROM public.reported_crime_month_days WHERE days >= 28),
    (SELECT date_trunc('month', max(list_date))::date FROM public.reported_crime_area_counts)
  )
$$;
REVOKE ALL ON FUNCTION public.heatmap_latest_month() FROM public;

-- { month: "2026-11-01", areas: { "0180C4040": 162, ... } } for everyone. One value, not rows, so
-- the 6 000 areas come in one answer.
CREATE OR REPLACE FUNCTION public.heatmap_month()
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m date := public.heatmap_latest_month();
  made timestamptz;
BEGIN
  IF m IS NULL THEN RETURN jsonb_build_object('month', NULL, 'areas', '{}'::jsonb); END IF;
  SELECT min(made_at) INTO made FROM public.heatmap_month_sums WHERE month = m;
  IF made IS NULL OR made < now() - interval '6 hours' THEN
    -- One visitor makes the sums again; the others read them as they were meanwhile
    IF pg_try_advisory_xact_lock(hashtext('heatmap_month_sums')) THEN
      DELETE FROM public.heatmap_month_sums WHERE month = m OR month < m - interval '13 months';
      INSERT INTO public.heatmap_month_sums (month, deso, reports)
        SELECT m, a.deso, sum(a.reports)::integer
        FROM public.reported_crime_area_counts a JOIN public.crime_codes c ON c.id = a.code_id
        WHERE a.list_date >= m AND a.list_date < (m + interval '1 month')::date AND c.category <> 'Ej brott'
        GROUP BY a.deso
        HAVING sum(a.reports) >= 5;
    END IF;
  END IF;
  RETURN jsonb_build_object(
    'month', m,
    'areas', coalesce((SELECT jsonb_object_agg(deso, reports) FROM public.heatmap_month_sums WHERE month = m), '{}'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.heatmap_month() FROM public;
GRANT EXECUTE ON FUNCTION public.heatmap_month() TO anon, authenticated;

-- Which crimes, for the areas a tap on the map covers: Pro (and admin) only, as the rest of the
-- reported crimes. The groups as the site names them, largest first.
CREATE OR REPLACE FUNCTION public.heatmap_areas(_desos text[], _month date)
RETURNS TABLE (category text, reports integer)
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
    SELECT c.category, sum(a.reports)::integer
    FROM public.reported_crime_area_counts a JOIN public.crime_codes c ON c.id = a.code_id
    WHERE a.deso = ANY (_desos[1:400])
      AND a.list_date >= _month AND a.list_date < (_month + interval '1 month')::date
      AND c.category <> 'Ej brott'
    GROUP BY 1
    ORDER BY 2 DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.heatmap_areas(text[], date) FROM public;
GRANT EXECUTE ON FUNCTION public.heatmap_areas(text[], date) TO authenticated;

NOTIFY pgrst, 'reload schema';
