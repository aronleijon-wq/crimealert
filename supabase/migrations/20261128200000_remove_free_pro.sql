-- carlmrski@gmail.com no longer has free Pro (_shared/premium.ts FREE_PREMIUM_EMAILS). The Pro it
-- was given for good ends now; a subscription of their own, if any, is found again at the next
-- check (check-subscription).
UPDATE public.pro_status p
SET pro_until = NULL, checked_at = now() - interval '7 days'
FROM auth.users u
WHERE u.id = p.user_id
  AND lower(u.email) = 'carlmrski@gmail.com'
  AND p.pro_until = 'infinity'::timestamptz;
