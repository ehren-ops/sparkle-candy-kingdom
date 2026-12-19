-- Removes everything the game added to the database.
drop function if exists public.sparkle_save(text, text, jsonb, boolean);
drop function if exists public.sparkle_load(text, text);
drop schema if exists sparkle cascade;
