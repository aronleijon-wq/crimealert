ALTER TABLE public.community_reports ADD COLUMN IF NOT EXISTS review_reason text;
CREATE INDEX IF NOT EXISTS community_reports_pending_idx ON public.community_reports (created_at) WHERE status = 'pending';
DROP POLICY IF EXISTS "Admins can update reports" ON public.community_reports;
CREATE POLICY "Admins can update reports" ON public.community_reports FOR UPDATE TO authenticated USING (public.has_role((SELECT auth.uid()), 'admin')) WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
CREATE OR REPLACE FUNCTION public.community_reports_visible()
RETURNS TABLE (id uuid, title text, description text, category text, area text, status text, lat double precision, lng double precision, created_at timestamptz, image_url text, event_id text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
SELECT r.id, r.title, r.description, r.category, r.area, r.status, r.lat, r.lng, r.created_at, r.image_url, r.event_id FROM public.community_reports r
WHERE r.user_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR (auth.uid() IS NOT NULL AND r.status <> 'pending' AND NOT public.content_hidden('community_report', r.id, r.user_id))
$$;
REVOKE ALL ON FUNCTION public.community_reports_visible() FROM public;
GRANT EXECUTE ON FUNCTION public.community_reports_visible() TO anon, authenticated;
CREATE OR REPLACE FUNCTION public.live_reports()
RETURNS TABLE (id uuid, category text, area text, lat double precision, lng double precision, created_at timestamptz, event_id text, reporter integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
SELECT r.id, r.category, r.area, r.lat, r.lng, r.created_at, r.event_id, (dense_rank() OVER (ORDER BY md5(r.user_id::text || now()::text)))::integer AS reporter
FROM public.community_reports r WHERE r.created_at > now() - interval '90 minutes' AND r.lat IS NOT NULL AND r.lng IS NOT NULL AND auth.uid() IS NOT NULL AND r.status <> 'pending' AND (r.user_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR NOT public.content_hidden('community_report', r.id, r.user_id)) ORDER BY r.created_at DESC LIMIT 1000
$$;
REVOKE ALL ON FUNCTION public.live_reports() FROM public;
GRANT EXECUTE ON FUNCTION public.live_reports() TO authenticated;