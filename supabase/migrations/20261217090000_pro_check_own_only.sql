-- has_pro and is_posting_banned answered for any account: a signed-in user could ask whether
-- someone else has Pro, or is shut out from writing. The database's own rules only ever ask about
-- the one signed in (auth.uid()), so now they answer only that, or an admin or the server
-- (service role). Otherwise the same as before (20261107090000_invites, 20261020200000_moderation).

CREATE OR REPLACE FUNCTION public.has_pro(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (_user_id = auth.uid() OR auth.role() = 'service_role' OR public.has_role(auth.uid(), 'admin'))
    AND (
      EXISTS (SELECT 1 FROM public.pro_status WHERE user_id = _user_id AND pro_until > now())
      OR EXISTS (SELECT 1 FROM public.apple_subscriptions WHERE user_id = _user_id AND expires_at > now())
      OR EXISTS (SELECT 1 FROM public.invite_codes WHERE user_id = _user_id AND pro_until > now())
    )
$$;
REVOKE ALL ON FUNCTION public.has_pro(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.has_pro(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_posting_banned(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (_user_id = auth.uid() OR auth.role() = 'service_role' OR public.has_role(auth.uid(), 'admin'))
    AND EXISTS (SELECT 1 FROM public.posting_bans WHERE user_id = _user_id)
$$;
REVOKE ALL ON FUNCTION public.is_posting_banned(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.is_posting_banned(uuid) TO authenticated, service_role;
