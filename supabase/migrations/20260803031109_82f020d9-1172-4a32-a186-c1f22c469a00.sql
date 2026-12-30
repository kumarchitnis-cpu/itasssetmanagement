SELECT cron.unschedule('warranty-alerts-daily') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'warranty-alerts-daily');

SELECT cron.schedule(
  'warranty-alerts-daily',
  '0 9 * * *',
  $$
  SELECT net.http_post(
    url := 'https://ogircmobvtbrrncarmpl.supabase.co/functions/v1/warranty-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '3f0c512983c03fce99e5bb4a2b0d6bcdabc34d04a6cae4cd'
    ),
    body := '{}'::jsonb
  );
  $$
);
