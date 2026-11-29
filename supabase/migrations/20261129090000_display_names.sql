-- Other people's usernames, for comments, chats and the admin's moderation. Since profiles were
-- closed to their owners (20260504171929) every other author showed as "Anonym". This gives back
-- the one thing meant to be public, the username, and nothing else of a profile.
CREATE OR REPLACE FUNCTION public.display_names(_ids uuid[])
RETURNS TABLE (id uuid, display_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.display_name
  FROM public.profiles p
  WHERE p.id = ANY (_ids[1:500])
    AND p.display_name IS NOT NULL AND btrim(p.display_name) <> '';
$$;
REVOKE ALL ON FUNCTION public.display_names(uuid[]) FROM public;
GRANT EXECUTE ON FUNCTION public.display_names(uuid[]) TO anon, authenticated;
