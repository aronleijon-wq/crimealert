-- How late crimes are reported: Polisen's monthly file has each crime's date next to the day it
-- was registered. Per area and crime code we keep how many had a crime date and how many came more
-- than a week after it, so the reports can show which crimes are found late (break-ins into
-- basement storage, graffiti). Upload the monthly file again after this to fill them in.

ALTER TABLE public.reported_crime_area_counts
  ADD COLUMN IF NOT EXISTS dated integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late integer NOT NULL DEFAULT 0;

-- As in 20261208090000, now also adding up dated and late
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
  INSERT INTO public.reported_crime_area_counts (list_date, deso, kommun, code_id, reports, dated, late)
    SELECT x.d, x.deso, left(coalesce(max(x.kommun), ''), 40), c.id, sum(x.reports)::integer,
      sum(least(greatest(coalesce(x.dated, 0), 0), x.reports))::integer,
      sum(least(greatest(coalesce(x.late, 0), 0), x.reports))::integer
    FROM jsonb_to_recordset(_rows) AS x(d date, crime text, kommun text, deso text, reports integer, dated integer, late integer)
    JOIN public.crime_codes c ON c.crime = left(x.crime, 300)
    WHERE x.reports > 0 AND x.d BETWEEN _from AND _to AND x.deso ~ '^[0-9]{4}[A-C][0-9]{4}$'
    GROUP BY x.d, x.deso, c.id
    ON CONFLICT (list_date, deso, code_id) DO UPDATE SET
      reports = public.reported_crime_area_counts.reports + EXCLUDED.reports,
      dated = public.reported_crime_area_counts.dated + EXCLUDED.dated,
      late = public.reported_crime_area_counts.late + EXCLUDED.late;
  RETURN added;
END;
$$;
REVOKE ALL ON FUNCTION public.import_reported_month(date, date, jsonb, boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.import_reported_month(date, date, jsonb, boolean) TO authenticated;

-- How late one municipality's crimes were reported in a period, per crime code: of the reports with
-- a crime date, how many came more than a week after it (admin)
CREATE OR REPLACE FUNCTION public.reported_crime_delays(_kommun text, _from date, _to date)
RETURNS TABLE (category text, crime text, reports integer, dated integer, late integer)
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
    SELECT c.category, c.crime, sum(a.reports)::integer, sum(a.dated)::integer, sum(a.late)::integer
    FROM public.reported_crime_area_counts a JOIN public.crime_codes c ON c.id = a.code_id
    WHERE a.kommun = _kommun AND a.list_date BETWEEN _from AND least(_to, _from + 400) AND c.category <> 'Ej brott'
    GROUP BY 1, 2;
END;
$$;
REVOKE ALL ON FUNCTION public.reported_crime_delays(text, date, date) FROM public;
GRANT EXECUTE ON FUNCTION public.reported_crime_delays(text, date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
