-- Polisens dygnslistor, stored compactly: instead of one row per report (reported_crimes, about
-- 1.8 million rows a year), one row per list, municipality and crime code with the number of
-- reports, and each crime code's text once (crime_codes). Nothing that the statistics show is lost.
-- The rows already uploaded move over, then the old table goes.

CREATE TABLE IF NOT EXISTS public.crime_codes (
  id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Polisen's crime code in plain text, such as "Inbrottsstöld, fullbordat, i villa/radhus"
  crime text NOT NULL UNIQUE,
  -- Our group of it (lib/reportedCrimes crimeCategory); "Ej brott" for lost property and the like
  category text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.reported_crime_counts (
  -- The list's date: reports registered for that list
  list_date date NOT NULL,
  -- One of the site's 290 municipality names, or '' where Polisen wrote "ÖVRIGA"
  kommun text NOT NULL DEFAULT '',
  lan text NOT NULL DEFAULT '',
  code_id smallint NOT NULL REFERENCES public.crime_codes (id),
  reports integer NOT NULL CHECK (reports > 0),
  PRIMARY KEY (list_date, kommun, lan, code_id)
);
CREATE INDEX IF NOT EXISTS reported_crime_counts_kommun_idx ON public.reported_crime_counts (kommun, list_date);

ALTER TABLE public.crime_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reported_crime_counts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crime_codes, public.reported_crime_counts FROM anon, authenticated;
GRANT ALL ON public.crime_codes, public.reported_crime_counts TO service_role;

-- Move what was uploaded into the old table
DO $$
BEGIN
  IF to_regclass('public.reported_crimes') IS NOT NULL THEN
    INSERT INTO public.crime_codes (crime, category)
      SELECT crime, max(category) FROM public.reported_crimes GROUP BY crime
      ON CONFLICT (crime) DO NOTHING;
    INSERT INTO public.reported_crime_counts (list_date, kommun, lan, code_id, reports)
      SELECT r.list_date, coalesce(r.kommun, ''), coalesce(r.lan, ''), c.id, count(*)::integer
      FROM public.reported_crimes r JOIN public.crime_codes c ON c.crime = r.crime
      GROUP BY 1, 2, 3, 4
      ON CONFLICT (list_date, kommun, lan, code_id) DO NOTHING;
  END IF;
END;
$$;
DROP FUNCTION IF EXISTS public.import_reported_crimes(date, jsonb, boolean);
DROP TABLE IF EXISTS public.reported_crimes;

-- Adds one list's counts, summed per municipality and crime code in the browser. The first part
-- of a list (_replace) removes an earlier upload of the same list, so nothing counts twice.
-- A crime code's group follows the newest upload, so a better grouping reaches old lists too.
CREATE OR REPLACE FUNCTION public.import_reported_crime_counts(_list_date date, _rows jsonb, _replace boolean DEFAULT false)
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
  INSERT INTO public.crime_codes (crime, category)
    SELECT DISTINCT ON (left(x.crime, 300)) left(x.crime, 300), left(coalesce(x.category, 'Övrigt'), 40)
    FROM jsonb_to_recordset(_rows) AS x(crime text, category text)
    WHERE coalesce(x.crime, '') <> ''
    ON CONFLICT (crime) DO UPDATE SET category = EXCLUDED.category;
  IF _replace THEN
    DELETE FROM public.reported_crime_counts WHERE list_date = _list_date;
  END IF;
  INSERT INTO public.reported_crime_counts (list_date, kommun, lan, code_id, reports)
    SELECT _list_date, left(coalesce(x.kommun, ''), 40), left(coalesce(x.lan, ''), 40), c.id, sum(x.reports)::integer
    FROM jsonb_to_recordset(_rows) AS x(crime text, lan text, kommun text, reports integer)
    JOIN public.crime_codes c ON c.crime = left(x.crime, 300)
    WHERE x.reports > 0
    GROUP BY 1, 2, 3, 4
    ON CONFLICT (list_date, kommun, lan, code_id) DO UPDATE SET reports = public.reported_crime_counts.reports + EXCLUDED.reports;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added;
END;
$$;
REVOKE ALL ON FUNCTION public.import_reported_crime_counts(date, jsonb, boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.import_reported_crime_counts(date, jsonb, boolean) TO authenticated;

-- Which lists are uploaded, with their number of reports (admin)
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
    SELECT r.list_date, sum(r.reports)::integer FROM public.reported_crime_counts r GROUP BY 1 ORDER BY 1 DESC;
END;
$$;

-- Reports per municipality and group for the lists from _from to _to, non-crimes left out (admin).
-- Null kommun is Polisen's "ÖVRIGA".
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
    SELECT nullif(r.kommun, ''), c.category, sum(r.reports)::integer
    FROM public.reported_crime_counts r JOIN public.crime_codes c ON c.id = r.code_id
    WHERE r.list_date BETWEEN _from AND _to AND c.category <> 'Ej brott'
    GROUP BY 1, 2;
END;
$$;

-- Everything about one municipality: reports per list, group and crime code. For the reports to
-- kommuner and companies (admin), and for Premium once it opens.
CREATE OR REPLACE FUNCTION public.reported_crime_details(_kommun text, _from date, _to date)
RETURNS TABLE (list_date date, category text, crime text, reports integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- When Premium opens, its subscribers are let in here too
  IF NOT public.has_role(auth.uid(), 'admin') THEN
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
REVOKE ALL ON FUNCTION public.reported_crime_details(text, date, date) FROM public;
GRANT EXECUTE ON FUNCTION public.reported_crime_details(text, date, date) TO authenticated;

-- For everyone, on the municipality page: the newest week of lists (the 7 days up to the newest
-- list), per group, with the week before and the whole country, so the page can compare.
CREATE OR REPLACE FUNCTION public.kommun_reported_week(_kommun text)
RETURNS TABLE (week_from date, week_to date, category text, reports integer, previous integer, riket integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH latest AS (SELECT max(list_date) AS d FROM public.reported_crime_counts)
  SELECT (l.d - 6), l.d, c.category,
    coalesce(sum(r.reports) FILTER (WHERE r.kommun = _kommun AND r.list_date > l.d - 7), 0)::integer,
    coalesce(sum(r.reports) FILTER (WHERE r.kommun = _kommun AND r.list_date <= l.d - 7), 0)::integer,
    coalesce(sum(r.reports) FILTER (WHERE r.list_date > l.d - 7), 0)::integer
  FROM latest l
  JOIN public.reported_crime_counts r ON r.list_date > l.d - 14
  JOIN public.crime_codes c ON c.id = r.code_id AND c.category <> 'Ej brott'
  GROUP BY 1, 2, 3;
$$;
REVOKE ALL ON FUNCTION public.kommun_reported_week(text) FROM public;
GRANT EXECUTE ON FUNCTION public.kommun_reported_week(text) TO anon, authenticated;

-- For everyone, on the monthly report: one month's reports in a municipality per group, the month
-- before, and how many lists each month has, so the page can say what the numbers rest on and
-- compare only whole months.
CREATE OR REPLACE FUNCTION public.kommun_reported_month(_kommun text, _month date)
RETURNS TABLE (category text, reports integer, previous integer, lists integer, previous_lists integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH m AS (SELECT date_trunc('month', _month)::date AS start),
  counted AS (
    SELECT count(DISTINCT r.list_date) FILTER (WHERE r.list_date >= m.start)::integer AS n,
      count(DISTINCT r.list_date) FILTER (WHERE r.list_date < m.start)::integer AS prev_n
    FROM public.reported_crime_counts r, m
    WHERE r.list_date >= (m.start - interval '1 month')::date AND r.list_date < (m.start + interval '1 month')::date
  )
  SELECT c.category,
    coalesce(sum(r.reports) FILTER (WHERE r.list_date >= m.start), 0)::integer,
    coalesce(sum(r.reports) FILTER (WHERE r.list_date < m.start), 0)::integer,
    (SELECT n FROM counted),
    (SELECT prev_n FROM counted)
  FROM m
  JOIN public.reported_crime_counts r
    ON r.kommun = _kommun AND r.list_date >= (m.start - interval '1 month')::date AND r.list_date < (m.start + interval '1 month')::date
  JOIN public.crime_codes c ON c.id = r.code_id AND c.category <> 'Ej brott'
  GROUP BY 1;
$$;
REVOKE ALL ON FUNCTION public.kommun_reported_month(text, date) FROM public;
GRANT EXECUTE ON FUNCTION public.kommun_reported_month(text, date) TO anon, authenticated;
