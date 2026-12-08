-- Polisen's crime headings in one area of a municipality (one or more DeSO areas), for Pro, so an
-- opened area in Djupanalys can show which crimes were reported there. Reads the counts already
-- stored per DeSO and crime code; nothing new is stored.
CREATE OR REPLACE FUNCTION public.reported_crime_area_crimes(_kommun text, _desos text[], _from date, _to date)
RETURNS TABLE (deso text, category text, crime text, reports integer)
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
    SELECT a.deso, c.category, c.crime, sum(a.reports)::integer
    FROM public.reported_crime_area_counts a JOIN public.crime_codes c ON c.id = a.code_id
    WHERE a.kommun = _kommun AND a.deso = ANY (_desos[1:50])
      AND a.list_date BETWEEN _from AND least(_to, _from + 400) AND c.category <> 'Ej brott'
    GROUP BY 1, 2, 3;
END;
$$;
REVOKE ALL ON FUNCTION public.reported_crime_area_crimes(text, text[], date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reported_crime_area_crimes(text, text[], date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
