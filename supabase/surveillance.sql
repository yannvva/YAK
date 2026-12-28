-- À lancer une fois, après « npm run deploy:surveillance:supabase ».
-- Remplace MON-PROJET par l'identifiant de ton projet, et MOT-DE-PASSE-CRON par celui choisi à l'étape précédente.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('yak-surveillance', '*/30 * * * *', $$
  select net.http_post(url := 'https://MON-PROJET.supabase.co/functions/v1/surveillance', headers := jsonb_build_object('x-yak', 'MOT-DE-PASSE-CRON'), timeout_milliseconds := 120000)
$$);
-- Pour arrêter : select cron.unschedule('yak-surveillance');
