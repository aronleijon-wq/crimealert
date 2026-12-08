-- Polisens månadsfil: every crime registered in a month, per registration day, crime code and
-- DeSO area (SCB's 6 000-odd small areas with 700 to 2 700 people each, the finest level Polisen
-- gives out). The municipality sums go into reported_crime_counts like the dygnslistor, so every
-- page and report reads them as before; the areas go into reported_crime_area_counts.
-- The file is complete, so it replaces whatever was uploaded for its days, dygnslistor included.

CREATE TABLE IF NOT EXISTS public.reported_crime_area_counts (
  -- The day the reports were registered
  list_date date NOT NULL,
  -- SCB's DeSO code, such as "0180C4040": municipality code, A/B/C for countryside, other
  -- locality or main town, and a number
  deso text NOT NULL CHECK (deso ~ '^[0-9]{4}[A-C][0-9]{4}$'),
  kommun text NOT NULL DEFAULT '',
  code_id smallint NOT NULL REFERENCES public.crime_codes (id),
  reports integer NOT NULL CHECK (reports > 0),
  PRIMARY KEY (list_date, deso, code_id)
);
CREATE INDEX IF NOT EXISTS reported_crime_area_counts_kommun_idx ON public.reported_crime_area_counts (kommun, list_date);

ALTER TABLE public.reported_crime_area_counts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reported_crime_area_counts FROM anon, authenticated;
GRANT ALL ON public.reported_crime_area_counts TO service_role;

-- Adds part of a monthly file, summed per day, municipality, area and crime code in the browser.
-- The first part (_replace) clears _from to _to in both tables, dygnslistor included, so nothing
-- counts twice. Later parts add to the sums, since one day and municipality spans several parts.
CREATE OR REPLACE FUNCTION public.import_reported_month(_from date, _to date, _rows jsonb, _replace boolean DEFAULT false)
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
  IF _to < _from OR _to > _from + 400 THEN
    RAISE EXCEPTION 'bad period';
  END IF;
  INSERT INTO public.crime_codes (crime, category)
    SELECT DISTINCT ON (left(x.crime, 300)) left(x.crime, 300), left(coalesce(x.category, 'Övrigt'), 40)
    FROM jsonb_to_recordset(_rows) AS x(crime text, category text)
    WHERE coalesce(x.crime, '') <> ''
    ON CONFLICT (crime) DO UPDATE SET category = EXCLUDED.category;
  IF _replace THEN
    DELETE FROM public.reported_crime_counts WHERE list_date BETWEEN _from AND _to;
    DELETE FROM public.reported_crime_area_counts WHERE list_date BETWEEN _from AND _to;
  END IF;
  INSERT INTO public.reported_crime_counts (list_date, kommun, lan, code_id, reports)
    SELECT x.d, left(coalesce(x.kommun, ''), 40), left(coalesce(x.lan, ''), 40), c.id, sum(x.reports)::integer
    FROM jsonb_to_recordset(_rows) AS x(d date, crime text, lan text, kommun text, reports integer)
    JOIN public.crime_codes c ON c.crime = left(x.crime, 300)
    WHERE x.reports > 0 AND x.d BETWEEN _from AND _to
    GROUP BY 1, 2, 3, 4
    ON CONFLICT (list_date, kommun, lan, code_id) DO UPDATE SET reports = public.reported_crime_counts.reports + EXCLUDED.reports;
  GET DIAGNOSTICS added = ROW_COUNT;
  INSERT INTO public.reported_crime_area_counts (list_date, deso, kommun, code_id, reports)
    SELECT x.d, x.deso, left(coalesce(max(x.kommun), ''), 40), c.id, sum(x.reports)::integer
    FROM jsonb_to_recordset(_rows) AS x(d date, crime text, kommun text, deso text, reports integer)
    JOIN public.crime_codes c ON c.crime = left(x.crime, 300)
    WHERE x.reports > 0 AND x.d BETWEEN _from AND _to AND x.deso ~ '^[0-9]{4}[A-C][0-9]{4}$'
    GROUP BY x.d, x.deso, c.id
    ON CONFLICT (list_date, deso, code_id) DO UPDATE SET reports = public.reported_crime_area_counts.reports + EXCLUDED.reports;
  RETURN added;
END;
$$;
REVOKE ALL ON FUNCTION public.import_reported_month(date, date, jsonb, boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.import_reported_month(date, date, jsonb, boolean) TO authenticated;

-- One municipality's areas for a period: reports per area and group, non-crimes left out. For the
-- reports to kommuner and companies (admin).
CREATE OR REPLACE FUNCTION public.reported_crime_areas(_kommun text, _from date, _to date)
RETURNS TABLE (deso text, category text, reports integer)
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
    SELECT a.deso, c.category, sum(a.reports)::integer
    FROM public.reported_crime_area_counts a JOIN public.crime_codes c ON c.id = a.code_id
    WHERE a.kommun = _kommun AND a.list_date BETWEEN _from AND least(_to, _from + 400) AND c.category <> 'Ej brott'
    GROUP BY 1, 2;
END;
$$;
REVOKE ALL ON FUNCTION public.reported_crime_areas(text, date, date) FROM public;
GRANT EXECUTE ON FUNCTION public.reported_crime_areas(text, date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
