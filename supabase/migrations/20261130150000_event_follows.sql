-- Följ händelse: whoever follows an event (or any comment thread) hears when someone writes in it
-- (send-push-notifications, mode "reply"), without having to write there first. Each person sees
-- and changes only their own follows.
CREATE TABLE IF NOT EXISTS public.event_follows (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  incident_id text NOT NULL CHECK (char_length(incident_id) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, incident_id)
);
CREATE INDEX IF NOT EXISTS idx_event_follows_incident ON public.event_follows (incident_id);

ALTER TABLE public.event_follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own follows: read" ON public.event_follows;
CREATE POLICY "Own follows: read" ON public.event_follows
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Own follows: add" ON public.event_follows;
CREATE POLICY "Own follows: add" ON public.event_follows
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Own follows: remove" ON public.event_follows;
CREATE POLICY "Own follows: remove" ON public.event_follows
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- No one follows more than 500 things: an old follow goes when a new one would pass that
CREATE OR REPLACE FUNCTION public.event_follows_cap()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.event_follows
  WHERE user_id = NEW.user_id
    AND incident_id IN (
      SELECT incident_id FROM public.event_follows
      WHERE user_id = NEW.user_id
      ORDER BY created_at DESC
      OFFSET 499
    );
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS event_follows_cap ON public.event_follows;
CREATE TRIGGER event_follows_cap BEFORE INSERT ON public.event_follows
  FOR EACH ROW EXECUTE FUNCTION public.event_follows_cap();
