-- Removes everything the game added to the database.
drop function if exists public.sparkle_delete(text, text);
drop function if exists public.sparkle_save(text, text, jsonb, boolean);
drop function if exists public.sparkle_load(text, text);
drop function if exists public.sparkle_status(text, text);
drop function if exists public.sparkle_redeem(text, text, text);
drop function if exists public.sparkle_link_customer(text, uuid);
drop function if exists public.sparkle_apply_invoice(text, timestamptz, text);
drop schema if exists sparkle cascade;
