-- Removes everything the game added to the database.
drop function if exists public.sparkle_delete(text, text);
drop function if exists public.sparkle_save(text, text, jsonb, boolean);
drop function if exists public.sparkle_load(text, text);
drop function if exists public.sparkle_status(text, text);
drop function if exists public.sparkle_redeem(text, text, text);
drop function if exists public.sparkle_link_customer(text, uuid);
drop function if exists public.sparkle_apply_invoice(text, timestamptz, text);
do $$ begin perform cron.unschedule('sparkle-purge'); exception when others then null; end $$;
drop function if exists public.sparkle_sync(text, text, jsonb, boolean);
drop function if exists public.sparkle_status_ip(text, text, text);
drop function if exists public.sparkle_key_get();
drop function if exists public.sparkle_key_put(text, jsonb, jsonb);
drop function if exists public.sparkle_event_seen(text);
drop function if exists public.sparkle_event_log(text, text, text, text);
drop function if exists public.sparkle_end_access(text, timestamptz);
drop schema if exists sparkle cascade;
