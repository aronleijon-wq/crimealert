-- The owner's mail about new accounts and Pro becomes one summary a day at 22, Swedish time
-- (functions/admin-alerts). Run at 20 and 21 UTC: 22 in Sweden in summer and in winter; the
-- function sends only from the run that is 22 in Sweden, once a day.
-- The bearer token is the public anon key, as for the other schedules.
SELECT cron.unschedule('crimealert-admin-alerts')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'crimealert-admin-alerts');
SELECT cron.schedule(
  'crimealert-admin-alerts',
  '0 20,21 * * *',
  $$
  SELECT net.http_post(
    url := 'https://pqoiwiiydtikouzjrllx.supabase.co/functions/v1/admin-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBxb2l3aWl5ZHRpa291empybGx4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE0MzQzMTEsImV4cCI6MjA4NzAxMDMxMX0._hZ5CWcDEpWPgk6hSUBHbsbA1ymu7LYfXkFUxgACohk'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
