-- Two more accounts no longer have free Pro (_shared/premium.ts FREE_PREMIUM_EMAILS). Their Pro
-- for good ends now; a subscription of their own, if any, is found again at the next check.
UPDATE public.pro_status p
SET pro_until = NULL, checked_at = now() - interval '7 days'
FROM auth.users u
WHERE u.id = p.user_id
  AND lower(u.email) IN ('stefanlasse67@gmail.com', 'mykhailo@inphiz.com')
  AND p.pro_until = 'infinity'::timestamptz;
