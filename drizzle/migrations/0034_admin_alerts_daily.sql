-- Equivalent schedule change to 20261209120000_admin_alerts_daily.sql.
-- Preserve the existing HTTP callback and its credentials.
SELECT cron.alter_job(6, schedule := '0 20,21 * * *');