-- How many times each event is opened, per day and per where the visit came from (Google, Meta,
-- TikTok, the app, ...). Counted from lib/monitoring (trackEventView): clicking an event on the
-- map or in the list, opening its page, or "Läs mer" and the comments in the feed. Nothing about
-- the visitor is stored, only the event, the day, the source and a count. Kept 400 days.
-- Admins see the most opened events on /admin (components/admin/EventViewsPanel).
CREATE TABLE IF NOT EXISTS public.event_views (
  day date NOT NULL,
  incident_id text NOT NULL,
  source text NOT NULL,
  views integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, incident_id, source)
);
ALTER TABLE public.event_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_views FROM anon, authenticated;
GRANT ALL ON public.event_views TO service_role;

CREATE OR REPLACE FUNCTION public.track_event_view(_incident_id text, _source text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'Europe/Stockholm')::date;
BEGIN
  IF _incident_id IS NULL OR _incident_id !~ '^[A-Za-z0-9_.:-]{1,100}$'
     OR _source IS NULL OR _source !~ '^[a-z0-9][a-z0-9.-]{0,39}$' THEN
    RETURN;
  END IF;
  INSERT INTO public.event_views (day, incident_id, source, views)
  VALUES (today, _incident_id, _source, 1)
  ON CONFLICT (day, incident_id, source) DO UPDATE SET views = event_views.views + 1;
  DELETE FROM public.event_views WHERE day < today - 400;
END;
$$;
REVOKE ALL ON FUNCTION public.track_event_view(text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.track_event_view(text, text) TO anon, authenticated;

-- The most opened events in the last _days days (1 = today), with Polisen's title, place and time
-- when the event is in the archive, and where the visitors came from. Admins only.
CREATE OR REPLACE FUNCTION public.top_event_views(_days integer, _limit integer DEFAULT 20)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  since date := (now() AT TIME ZONE 'Europe/Stockholm')::date - least(greatest(_days, 1), 400);
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'incident_id', t.incident_id,
      'views', t.views,
      'sources', t.sources,
      'title', a.title,
      'area', a.area,
      'time', a.time,
      'category', coalesce(nullif(a.original_type, ''), a.type)
    ) ORDER BY t.views DESC, t.incident_id)
    FROM (
      SELECT v.incident_id,
             sum(v.views)::int AS views,
             (SELECT jsonb_agg(jsonb_build_object('source', s.source, 'views', s.views) ORDER BY s.views DESC, s.source)
              FROM (
                SELECT source, sum(views)::int AS views
                FROM public.event_views
                WHERE incident_id = v.incident_id AND day > since
                GROUP BY source
              ) s) AS sources
      FROM public.event_views v
      WHERE v.day > since
      GROUP BY v.incident_id
      ORDER BY sum(v.views) DESC, v.incident_id
      LIMIT least(greatest(_limit, 1), 100)
    ) t
    LEFT JOIN public.police_events_archive a ON a.id = t.incident_id
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.top_event_views(integer, integer) FROM public;
GRANT EXECUTE ON FUNCTION public.top_event_views(integer, integer) TO authenticated;
