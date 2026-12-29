-- Wakes the reminder sender once a minute. Run once in the Supabase SQL Editor, after schema.sql
-- and after the "remind" function is deployed. It needs a secret stored in the database's vault
-- under the name remind_secret, the same value as the function's REMIND_SECRET:
--   select vault.create_secret('a-long-random-string', 'remind_secret');
-- The value is never written in this file.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('atlas-reminders', '* * * * *', $$
  select net.http_post(
    url := 'https://yagsuspgzpyeybjijogh.supabase.co/functions/v1/remind',
    headers := jsonb_build_object('content-type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'remind_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  )
$$);
