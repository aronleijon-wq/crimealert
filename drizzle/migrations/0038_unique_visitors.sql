-- Besök: how many people visit each day, next to page_stats' page views (one person reading four
-- pages is one visit and four page views). Counted without cookies and without storing anything
-- that points at a person: each day gets a secret of its own (visitor_salts), and a visitor is a
-- hash of that day's secret, the IP address and the browser. The IP address is never stored.
-- When a new day starts, yesterday's secret and hashes are deleted, so a visitor can't be followed
-- from one day to the next; only the day's numbers stay (visitor_counts, kept 400 days).
-- Crawlers and link previews (bot in the browser's name) count neither as visits nor page views.

CREATE TABLE IF NOT EXISTS public.visitor_salts (
  day date PRIMARY KEY,
  salt text NOT NULL
);
CREATE TABLE IF NOT EXISTS public.visitor_hashes (
  day date NOT NULL,
  visitor text NOT NULL,
  PRIMARY KEY (day, visitor)
);
CREATE TABLE IF NOT EXISTS public.visitor_counts (
  day date NOT NULL,
  device text NOT NULL,
  visitors integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, device)
);
ALTER TABLE public.visitor_salts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visitor_hashes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visitor_counts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.visitor_salts, public.visitor_hashes, public.visitor_counts FROM anon, authenticated;
GRANT ALL ON public.visitor_salts, public.visitor_hashes, public.visitor_counts TO service_role;

-- The same as before (20261003111420), and the day's visitors counted once each
CREATE OR REPLACE FUNCTION public.track_page_view(_page text, _device text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  headers json := nullif(current_setting('request.headers', true), '')::json;
  agent text := coalesce(headers->>'user-agent', '');
  address text := coalesce(
    nullif(btrim(headers->>'cf-connecting-ip'), ''),
    nullif(btrim(split_part(coalesce(headers->>'x-forwarded-for', ''), ',', 1)), ''),
    nullif(btrim(headers->>'x-real-ip'), '')
  );
  today date := (now() AT TIME ZONE 'Europe/Stockholm')::date;
  day_salt text;
BEGIN
  IF _page IS NULL OR length(_page) > 80 OR _page !~ '^/' OR _device NOT IN ('mobile', 'desktop') THEN
    RETURN;
  END IF;
  -- Crawlers, link previews and page tests are not visitors
  IF agent ~* '(bot|crawl|spider|slurp|headless|lighthouse|pagespeed|facebookexternalhit|embedly|preview)' THEN
    RETURN;
  END IF;

  INSERT INTO public.page_stats (day, page, device, views)
  VALUES (today, _page, _device, 1)
  ON CONFLICT (day, page, device) DO UPDATE SET views = page_stats.views + 1;

  IF address IS NULL THEN RETURN; END IF;

  SELECT salt INTO day_salt FROM public.visitor_salts WHERE day = today;
  IF day_salt IS NULL THEN
    INSERT INTO public.visitor_salts (day, salt)
      VALUES (today, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
      ON CONFLICT (day) DO NOTHING;
    SELECT salt INTO day_salt FROM public.visitor_salts WHERE day = today;
    -- A new day: yesterday's secret and hashes go, only the numbers stay
    DELETE FROM public.visitor_salts WHERE day < today;
    DELETE FROM public.visitor_hashes WHERE day < today;
    DELETE FROM public.visitor_counts WHERE day < today - 400;
  END IF;

  INSERT INTO public.visitor_hashes (day, visitor)
    VALUES (today, encode(sha256(convert_to(day_salt || '|' || address || '|' || agent, 'UTF8')), 'hex'))
    ON CONFLICT DO NOTHING;
  IF FOUND THEN
    INSERT INTO public.visitor_counts (day, device, visitors)
      VALUES (today, _device, 1)
      ON CONFLICT (day, device) DO UPDATE SET visitors = visitor_counts.visitors + 1;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.track_page_view(text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.track_page_view(text, text) TO anon, authenticated;
