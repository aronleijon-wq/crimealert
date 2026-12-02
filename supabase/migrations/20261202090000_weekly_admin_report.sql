-- A short report to the owner every Monday morning: last week's new accounts, trials, paying
-- customers, cancellations and MRR, numbers only (functions/admin-stats, mode "weekly").
-- 07:05 UTC is 08:05 in Sweden in winter and 09:05 in summer. admin-stats sends only on Mondays in
-- Sweden and once a week (admin_alert_log), however often it is called.
-- The bearer token is the public anon key, as for the other schedules.
SELECT cron.unschedule('crimealert-weekly-admin-report')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'crimealert-weekly-admin-report');
SELECT cron.schedule(
  'crimealert-weekly-admin-report',
  '5 7 * * 1',
  $$
  SELECT net.http_post(
    url := 'https://pqoiwiiydtikouzjrllx.supabase.co/functions/v1/admin-stats',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBxb2l3aWl5ZHRpa291empybGx4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE0MzQzMTEsImV4cCI6MjA4NzAxMDMxMX0._hZ5CWcDEpWPgk6hSUBHbsbA1ymu7LYfXkFUxgACohk'
    ),
    body := '{"mode":"weekly"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
