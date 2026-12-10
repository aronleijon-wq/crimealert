-- Which taps are slow (INP): lib/monitoring now sends with each visit's slowest tap what was
-- tapped and where the time went, and the admin page's summary (HealthPanel) lists the slowest.
-- The same summary as before (20261003111420), with 'slow_taps' added.
CREATE OR REPLACE FUNCTION public.monitoring_summary(_days integer DEFAULT 7)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  since timestamptz := now() - make_interval(days => greatest(1, least(_days, 30)));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN jsonb_build_object(
    'views_by_day', (
      SELECT coalesce(jsonb_agg(d ORDER BY d->>'day'), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('day', day, 'mobile', sum(views) FILTER (WHERE device = 'mobile'), 'desktop', sum(views) FILTER (WHERE device = 'desktop')) AS d
        FROM public.page_stats WHERE day >= since::date GROUP BY day
      ) days
    ),
    'top_pages', (
      SELECT coalesce(jsonb_agg(p ORDER BY (p->>'views')::int DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('page', page, 'views', sum(views)) AS p
        FROM public.page_stats WHERE day >= since::date GROUP BY page ORDER BY sum(views) DESC LIMIT 12
      ) pages
    ),
    'vitals', (
      SELECT coalesce(jsonb_agg(v), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('name', name, 'device', device, 'p75', percentile_cont(0.75) WITHIN GROUP (ORDER BY value), 'samples', count(*)) AS v
        FROM public.client_events WHERE kind = 'vital' AND created_at >= since GROUP BY name, device
      ) vitals
    ),
    'errors', (
      SELECT coalesce(jsonb_agg(e ORDER BY (e->>'count')::int DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('name', name, 'count', count(*), 'last_seen', max(created_at), 'pages', array_agg(DISTINCT page), 'detail', max(detail)) AS e
        FROM public.client_events WHERE kind = 'error' AND created_at >= since GROUP BY name ORDER BY count(*) DESC LIMIT 20
      ) errors
    ),
    -- The slowest taps (INP over 200 ms): what was tapped and where, the most common first.
    -- The detail is "click · button.ca-pe-chip [Följ händelsen] · vänta 12 · kod 180 · rita 60 ms";
    -- grouped on what was tapped, with one example of where the time went
    'slow_taps', (
      SELECT coalesce(jsonb_agg(t ORDER BY (t->>'count')::int DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object(
          'target', split_part(detail, ' · vänta', 1), 'page', page, 'device', device, 'count', count(*),
          'p75', percentile_cont(0.75) WITHIN GROUP (ORDER BY value), 'example', max(detail)) AS t
        FROM public.client_events
        WHERE kind = 'vital' AND name = 'INP' AND value > 200 AND detail IS NOT NULL AND created_at >= since
        GROUP BY split_part(detail, ' · vänta', 1), page, device ORDER BY count(*) DESC LIMIT 15
      ) taps
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.monitoring_summary(integer) FROM public;
GRANT EXECUTE ON FUNCTION public.monitoring_summary(integer) TO authenticated;
