-- Sparkle Candy Kingdom: saved progress under a name and a code.
-- Self contained. Remove it all with sparkle_remove.sql.
-- The table lives in its own schema, locked to everyone except the two functions below.

create schema if not exists sparkle;

create table if not exists sparkle.players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,
  code_hash text not null,
  state jsonb not null default '{}'::jsonb,
  fails int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table sparkle.players enable row level security;
revoke all on schema sparkle from public, anon, authenticated;
revoke all on all tables in schema sparkle from public, anon, authenticated;

-- Save (or create) a player. p_force skips the "server copy has more treasures" check.
create or replace function public.sparkle_save(p_name text, p_code text, p_state jsonb, p_force boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_key text := lower(btrim(coalesce(p_name, '')));
  r sparkle.players%rowtype;
begin
  if length(v_name) < 1 or length(v_name) > 16 then return jsonb_build_object('ok', false, 'error', 'bad_name'); end if;
  if p_code is null or p_code !~ '^[0-9]{4,6}$' then return jsonb_build_object('ok', false, 'error', 'bad_code'); end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' or octet_length(p_state::text) > 200000 then return jsonb_build_object('ok', false, 'error', 'bad_state'); end if;

  select * into r from sparkle.players where name_key = v_key for update;
  if not found then
    insert into sparkle.players(name, name_key, code_hash, state)
    values (v_name, v_key, extensions.crypt(p_code, extensions.gen_salt('bf')), p_state);
    return jsonb_build_object('ok', true, 'created', true);
  end if;

  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;
  if extensions.crypt(p_code, r.code_hash) <> r.code_hash then
    if r.fails + 1 >= 5 then
      update sparkle.players set fails = 0, locked_until = now() + interval '15 minutes' where id = r.id;
      return jsonb_build_object('ok', false, 'error', 'locked');
    end if;
    update sparkle.players set fails = fails + 1 where id = r.id;
    return jsonb_build_object('ok', false, 'error', 'wrong_code');
  end if;

  if not p_force and coalesce((r.state->>'candy')::numeric, 0) > coalesce((p_state->>'candy')::numeric, 0) then
    return jsonb_build_object('ok', false, 'error', 'older', 'server_candy', coalesce((r.state->>'candy')::numeric, 0));
  end if;

  update sparkle.players set state = p_state, fails = 0, locked_until = null, updated_at = now() where id = r.id;
  return jsonb_build_object('ok', true, 'created', false);
end
$$;

-- Load a player's saved state.
create or replace function public.sparkle_load(p_name text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := lower(btrim(coalesce(p_name, '')));
  r sparkle.players%rowtype;
begin
  if length(v_key) < 1 or length(v_key) > 16 then return jsonb_build_object('ok', false, 'error', 'bad_name'); end if;
  if p_code is null or p_code !~ '^[0-9]{4,6}$' then return jsonb_build_object('ok', false, 'error', 'bad_code'); end if;

  select * into r from sparkle.players where name_key = v_key for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;
  if extensions.crypt(p_code, r.code_hash) <> r.code_hash then
    if r.fails + 1 >= 5 then
      update sparkle.players set fails = 0, locked_until = now() + interval '15 minutes' where id = r.id;
      return jsonb_build_object('ok', false, 'error', 'locked');
    end if;
    update sparkle.players set fails = fails + 1 where id = r.id;
    return jsonb_build_object('ok', false, 'error', 'wrong_code');
  end if;

  update sparkle.players set fails = 0, locked_until = null where id = r.id;
  return jsonb_build_object('ok', true, 'name', r.name, 'state', r.state);
end
$$;

revoke all on function public.sparkle_save(text, text, jsonb, boolean) from public;
revoke all on function public.sparkle_load(text, text) from public;
grant execute on function public.sparkle_save(text, text, jsonb, boolean) to anon, authenticated;
grant execute on function public.sparkle_load(text, text) to anon, authenticated;
