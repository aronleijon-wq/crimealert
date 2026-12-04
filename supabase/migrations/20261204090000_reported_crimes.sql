-- Polisens dygnslistor: every crime reported in Sweden, one row per report, as the owner
-- requests them from Polisen and uploads them on /admin (lib/reportedCrimes reads the Excel
-- file). No personal data: only the crime code, county, municipality and when it happened.
-- Only admins read and write it for now; Premium will read the summaries once it opens.
CREATE TABLE IF NOT EXISTS public.reported_crimes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- The list's date (the file name's date): reports registered for that list
  list_date date NOT NULL,
  -- Polisen's crime code in plain text, such as "Inbrottsstöld, fullbordat, i villa/radhus"
  crime text NOT NULL,
  -- Our group of it (lib/reportedCrimes crimeCategory), such as "Inbrott"; "Ej brott" for lost property and the like
  category text NOT NULL,
  lan text,
  -- One of the site's 290 municipality names, or null when Polisen wrote "ÖVRIGA"
  kommun text,
  occurred_from timestamp,
  occurred_to timestamp,
  -- Whether occurred_from has a clock time, not only a date
  has_time boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reported_crimes_list_date_idx ON public.reported_crimes (list_date);
CREATE INDEX IF NOT EXISTS reported_crimes_kommun_idx ON public.reported_crimes (kommun, list_date);

ALTER TABLE public.reported_crimes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reported_crimes FROM anon, authenticated;
GRANT ALL ON public.reported_crimes TO service_role;

-- Adds one list's rows. The first part of a list (_replace) removes what an earlier upload of the
-- same list left, so uploading a file again never counts its reports twice.
CREATE OR REPLACE FUNCTION public.import_reported_crimes(_list_date date, _rows jsonb, _replace boolean DEFAULT false)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  added integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  IF _replace THEN
    DELETE FROM public.reported_crimes WHERE list_date = _list_date;
  END IF;
  INSERT INTO public.reported_crimes (list_date, crime, category, lan, kommun, occurred_from, occurred_to, has_time)
  SELECT _list_date, left(x.crime, 300), left(x.category, 40), left(x.lan, 40), left(x.kommun, 40),
         x.occurred_from, x.occurred_to, coalesce(x.has_time, false)
  FROM jsonb_to_recordset(_rows) AS x(crime text, category text, lan text, kommun text,
                                       occurred_from timestamp, occurred_to timestamp, has_time boolean)
  WHERE x.crime IS NOT NULL AND x.crime <> '';
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added;
END;
$$;
REVOKE ALL ON FUNCTION public.import_reported_crimes(date, jsonb, boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.import_reported_crimes(date, jsonb, boolean) TO authenticated;

-- Which lists are uploaded, with their number of reports
CREATE OR REPLACE FUNCTION public.reported_crime_lists()
RETURNS TABLE (list_date date, reports integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN QUERY
    SELECT r.list_date, count(*)::integer FROM public.reported_crimes r GROUP BY 1 ORDER BY 1 DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.reported_crime_lists() FROM public;
GRANT EXECUTE ON FUNCTION public.reported_crime_lists() TO authenticated;

-- Reports per municipality and group for the lists from _from to _to, lost property and other
-- non-crimes left out. Null kommun is Polisen's "ÖVRIGA".
CREATE OR REPLACE FUNCTION public.reported_crime_stats(_from date, _to date)
RETURNS TABLE (kommun text, category text, reports integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN QUERY
    SELECT r.kommun, r.category, count(*)::integer
    FROM public.reported_crimes r
    WHERE r.list_date BETWEEN _from AND _to AND r.category <> 'Ej brott'
    GROUP BY 1, 2;
END;
$$;
REVOKE ALL ON FUNCTION public.reported_crime_stats(date, date) FROM public;
GRANT EXECUTE ON FUNCTION public.reported_crime_stats(date, date) TO authenticated;
