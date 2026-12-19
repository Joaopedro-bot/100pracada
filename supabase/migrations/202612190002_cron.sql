-- Em Supabase habilite Cron (pg_cron).
create extension if not exists pg_cron;
select cron.schedule('liga-da-galera-tick','1 second','select public.tick_rooms()');
