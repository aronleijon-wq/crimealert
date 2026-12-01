CREATE TABLE IF NOT EXISTS public.premium_interest (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.premium_interest TO authenticated;
GRANT ALL ON public.premium_interest TO service_role;
ALTER TABLE public.premium_interest ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own interest: read" ON public.premium_interest;
CREATE POLICY "Own interest: read" ON public.premium_interest
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Own interest: add" ON public.premium_interest;
CREATE POLICY "Own interest: add" ON public.premium_interest
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Own interest: remove" ON public.premium_interest;
CREATE POLICY "Own interest: remove" ON public.premium_interest
  FOR DELETE TO authenticated USING (auth.uid() = user_id);