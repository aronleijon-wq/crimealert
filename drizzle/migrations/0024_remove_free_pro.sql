UPDATE public.pro_status p
SET pro_until = NULL, checked_at = now() - interval '7 days'
FROM auth.users u
WHERE u.id = p.user_id
  AND lower(u.email) IN ('stefanlasse67@gmail.com', 'mykhailo@inphiz.com')
  AND p.pro_until = 'infinity'::timestamptz;