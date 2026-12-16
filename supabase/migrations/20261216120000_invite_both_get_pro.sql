-- Invite a friend, both ways: the friend who makes an account through a link now gets 7 days of
-- Pro too, not only the one who invited (who still gets 7 days for up to 8 friends). The same
-- rules as before (20261107090000_invites.sql): a new account (made in the last 7 days), with a
-- confirmed e-mail, once per account, never one's own code, never back to the one who invited you.
-- The friend's days come even when the one who invited has had their 8.

CREATE OR REPLACE FUNCTION public.redeem_invite(_code text)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  confirmed timestamptz;
  joined timestamptz;
  inviter uuid;
  earned integer;
  until timestamptz;
  mine timestamptz;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
BEGIN
  IF uid IS NULL THEN RETURN 'signed_out'; END IF;
  SELECT email_confirmed_at, created_at INTO confirmed, joined FROM auth.users WHERE id = uid;
  IF confirmed IS NULL THEN RETURN 'unconfirmed'; END IF;

  -- Locks the inviter's row, so two friends at once can't both take the eighth place
  SELECT user_id, rewarded INTO inviter, earned
    FROM public.invite_codes
    WHERE code = upper(regexp_replace(coalesce(_code, ''), '[^A-Za-z0-9]', '', 'g'))
    FOR UPDATE;
  IF inviter IS NULL THEN RETURN 'invalid'; END IF;
  IF inviter = uid THEN RETURN 'self'; END IF;
  IF EXISTS (SELECT 1 FROM public.invites WHERE invitee_id = uid) THEN RETURN 'already'; END IF;
  IF joined < now() - interval '7 days' THEN RETURN 'too_old'; END IF;
  -- Not back to the one who invited you
  IF EXISTS (SELECT 1 FROM public.invites WHERE invitee_id = inviter AND inviter_id = uid) THEN RETURN 'self'; END IF;

  BEGIN
    INSERT INTO public.invites (invitee_id, inviter_id, rewarded) VALUES (uid, inviter, earned < 8);
  EXCEPTION WHEN unique_violation THEN
    RETURN 'already';
  END;

  -- The one who invited: 7 days, for up to 8 friends
  IF earned < 8 THEN
    UPDATE public.invite_codes
      SET rewarded = rewarded + 1,
          pro_until = greatest(coalesce(pro_until, now()), now()) + interval '7 days'
      WHERE user_id = inviter
      RETURNING pro_until INTO until;
    -- What the archive's rules and the push sender read at once. checked_at is left as it was
    -- (or old, for a new row), so the next check also asks Stripe and Apple.
    INSERT INTO public.pro_status (user_id, pro_until, checked_at)
      VALUES (inviter, until, 'epoch')
      ON CONFLICT (user_id) DO UPDATE SET pro_until = greatest(public.pro_status.pro_until, EXCLUDED.pro_until);
  END IF;

  -- The friend: 7 days too, kept on their own invite row (made here if they have none yet)
  WHILE NOT EXISTS (SELECT 1 FROM public.invite_codes WHERE user_id = uid) LOOP
    SELECT string_agg(substr(alphabet, 1 + floor(random() * 32)::int, 1), '') INTO candidate FROM generate_series(1, 8);
    BEGIN
      INSERT INTO public.invite_codes (user_id, code) VALUES (uid, candidate) ON CONFLICT (user_id) DO NOTHING;
    EXCEPTION WHEN unique_violation THEN
      -- Someone else has that code; draw another
    END;
  END LOOP;
  UPDATE public.invite_codes
    SET pro_until = greatest(coalesce(pro_until, now()), now()) + interval '7 days'
    WHERE user_id = uid
    RETURNING pro_until INTO mine;
  INSERT INTO public.pro_status (user_id, pro_until, checked_at)
    VALUES (uid, mine, 'epoch')
    ON CONFLICT (user_id) DO UPDATE SET pro_until = greatest(public.pro_status.pro_until, EXCLUDED.pro_until);

  RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_invite(text) FROM public;
GRANT EXECUTE ON FUNCTION public.redeem_invite(text) TO authenticated;
