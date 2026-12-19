-- Sparkle Dino Castle: per kid sync with a safe merge, IP rate limits, inactive purge, token key store.
-- Run after sparkle_player_saves.sql, sparkle_billing.sql and sparkle_delete.sql. Remove with sparkle_remove.sql.

alter table sparkle.players add column if not exists last_seen_at timestamptz not null default now();

/* ---------- one row per kid ---------- */
create table if not exists sparkle.kids (
  player_id uuid not null references sparkle.players(id) on delete cascade,
  kid_key text not null,
  name text not null default '',
  avatar text not null default '',
  candy int not null default 0,
  mi int not null default 0,
  lvl jsonb not null default '{}'::jsonb,
  wins jsonb not null default '{}'::jsonb,
  st jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (player_id, kid_key)
);
alter table sparkle.kids enable row level security;

/* ---------- rate limit counters and token keys (never readable by anon) ---------- */
create table if not exists sparkle.rate (
  bucket text not null,
  ip text not null,
  win timestamptz not null,
  n int not null default 0,
  primary key (bucket, ip, win)
);
alter table sparkle.rate enable row level security;

create table if not exists sparkle.keys (
  id text primary key,
  public_jwk jsonb not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);
alter table sparkle.keys enable row level security;
revoke all on all tables in schema sparkle from public, anon, authenticated;

/* ---------- merge helpers: progress only ever grows ---------- */
create or replace function sparkle.num(j jsonb) returns numeric
language sql immutable as $$
  select case when jsonb_typeof(j) = 'number' then least(greatest((j #>> '{}')::numeric, 0), 10000000) else 0 end
$$;

create or replace function sparkle.max_obj(a jsonb, b jsonb) returns jsonb
language sql immutable as $$
  with x as (
    select case when jsonb_typeof(a) = 'object' then a else '{}'::jsonb end as oa,
           case when jsonb_typeof(b) = 'object' then b else '{}'::jsonb end as ob)
  select coalesce(jsonb_object_agg(k, greatest(sparkle.num(oa -> k), sparkle.num(ob -> k))), '{}'::jsonb)
  from x, lateral (select jsonb_object_keys(oa) as k union select jsonb_object_keys(ob)) keys
$$;

create or replace function sparkle.max_days(a jsonb, b jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from (select key, value from jsonb_each(sparkle.max_obj(a, b)) order by key desc limit 180) t
$$;

create or replace function sparkle.max_games(a jsonb, b jsonb) returns jsonb
language sql immutable as $$
  with x as (
    select case when jsonb_typeof(a) = 'object' then a else '{}'::jsonb end as ga,
           case when jsonb_typeof(b) = 'object' then b else '{}'::jsonb end as gb)
  select coalesce(jsonb_object_agg(k, sparkle.max_obj(ga -> k, gb -> k)), '{}'::jsonb)
  from x, lateral (select jsonb_object_keys(ga) as k union select jsonb_object_keys(gb)) keys
  where length(k) <= 24
$$;

create or replace function sparkle.merge_kid(a jsonb, b jsonb) returns jsonb
language plpgsql immutable as $$
declare
  w text; la numeric; lb numeric; lvl jsonb := '{}'::jsonb; wins jsonb := '{}'::jsonb;
begin
  foreach w in array array['reading', 'math', 'helpers'] loop
    la := sparkle.num(a #> array['lvl', w]); lb := sparkle.num(b #> array['lvl', w]);
    lvl := lvl || jsonb_build_object(w, greatest(1, least(5, greatest(la, lb))));
    wins := wins || jsonb_build_object(w,
      case when la > lb then sparkle.num(a #> array['wins', w])
           when lb > la then sparkle.num(b #> array['wins', w])
           else greatest(sparkle.num(a #> array['wins', w]), sparkle.num(b #> array['wins', w])) end);
  end loop;
  return jsonb_build_object(
    'name', coalesce(nullif(left(btrim(coalesce(b ->> 'name', '')), 16), ''), left(coalesce(a ->> 'name', ''), 16), ''),
    'avatar', coalesce(nullif(left(coalesce(b ->> 'avatar', ''), 24), ''), left(coalesce(a ->> 'avatar', ''), 24), ''),
    'candy', greatest(sparkle.num(a -> 'candy'), sparkle.num(b -> 'candy'))::int,
    'mi', greatest(sparkle.num(a -> 'mi'), sparkle.num(b -> 'mi'))::int,
    'lvl', lvl,
    'wins', wins,
    'st', jsonb_build_object('g', sparkle.max_games(a #> '{st,g}', b #> '{st,g}'), 'd', sparkle.max_days(a #> '{st,d}', b #> '{st,d}')));
end
$$;

/* ---------- client address and rate limits ---------- */
create or replace function sparkle.client_ip() returns text
language plpgsql stable as $$
declare h json; v text; i inet;
begin
  begin h := current_setting('request.headers', true)::json; exception when others then return null; end;
  if h is null then return null; end if;
  v := coalesce(nullif(btrim(h ->> 'cf-connecting-ip'), ''), nullif(btrim(h ->> 'x-real-ip'), ''),
                nullif(btrim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), ''));
  if v is null then return null; end if;
  begin i := v::inet; exception when others then return null; end;
  return host(i);
end
$$;

-- Counts one hit. Returns false once the bucket is over its limit. No address means no limit.
create or replace function sparkle.hit(p_bucket text, p_ip text, p_window interval, p_limit int) returns boolean
language plpgsql as $$
declare w timestamptz := date_bin(p_window, now(), timestamptz '2000-01-01'); c int;
begin
  if p_ip is null then return true; end if;
  insert into sparkle.rate(bucket, ip, win, n) values (p_bucket, p_ip, w, 1)
  on conflict (bucket, ip, win) do update set n = sparkle.rate.n + 1
  returning n into c;
  return c <= p_limit;
end
$$;

create or replace function sparkle.over(p_bucket text, p_ip text, p_window interval, p_limit int) returns boolean
language sql stable as $$
  select p_ip is not null and coalesce((select n from sparkle.rate
    where bucket = p_bucket and ip = p_ip and win = date_bin(p_window, now(), timestamptz '2000-01-01')), 0) >= p_limit
$$;

/* ---------- name and code check, now with limits and last seen ---------- */
drop function if exists sparkle.check_player(text, text);
create or replace function sparkle.check_player(p_name text, p_code text, p_ip text default null, out p_ok boolean, out p_err text, out p_row sparkle.players)
language plpgsql
as $$
declare
  v_key text := lower(btrim(coalesce(p_name, '')));
  v_ip text := coalesce(p_ip, sparkle.client_ip());
  r sparkle.players%rowtype;
begin
  p_ok := false;
  if not sparkle.hit('call', v_ip, interval '1 minute', 120) then p_err := 'rate_limited'; return; end if;
  if sparkle.over('fail', v_ip, interval '15 minutes', 10) then p_err := 'rate_limited'; return; end if;
  if length(v_key) < 1 or length(v_key) > 16 then p_err := 'bad_name'; return; end if;
  if p_code is null or p_code !~ '^[0-9]{4,6}$' then p_err := 'bad_code'; return; end if;
  select * into r from sparkle.players where name_key = v_key for update;
  if not found then p_err := 'not_found'; return; end if;
  if r.locked_until is not null and r.locked_until > now() then p_err := 'locked'; return; end if;
  if extensions.crypt(p_code, r.code_hash) <> r.code_hash then
    perform sparkle.hit('fail', v_ip, interval '15 minutes', 10);
    if r.fails + 1 >= 5 then
      update sparkle.players set fails = 0, locked_until = now() + interval '15 minutes' where id = r.id;
      p_err := 'locked';
    else
      update sparkle.players set fails = fails + 1 where id = r.id;
      p_err := 'wrong_code';
    end if;
    return;
  end if;
  if r.fails <> 0 then update sparkle.players set fails = 0 where id = r.id; end if;
  if r.last_seen_at < now() - interval '1 day' then update sparkle.players set last_seen_at = now() where id = r.id; end if;
  p_ok := true;
  p_row := r;
end
$$;
revoke all on function sparkle.check_player(text, text, text) from public, anon, authenticated;

/* ---------- sync: merge this device into the saved copy and return the result ---------- */
create or replace function public.sparkle_sync(p_name text, p_code text, p_payload jsonb default '{}'::jsonb, p_create boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_pid uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_ip text := sparkle.client_ip();
  v_created boolean := false;
  k text; kv jsonb; cur sparkle.kids%rowtype; m jsonb; n int; v_out jsonb;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) > 200000 then
    return jsonb_build_object('ok', false, 'error', 'bad_state');
  end if;
  select * into c from sparkle.check_player(p_name, p_code);
  if c.p_ok then
    v_pid := (c.p_row).id;
  elsif c.p_err = 'not_found' and p_create then
    if not sparkle.hit('newp', v_ip, interval '1 hour', 5) then return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
    insert into sparkle.players(name, name_key, code_hash, state)
    values (v_name, lower(v_name), extensions.crypt(p_code, extensions.gen_salt('bf')), '{}'::jsonb)
    on conflict (name_key) do nothing
    returning id into v_pid;
    if v_pid is null then return jsonb_build_object('ok', false, 'error', 'wrong_code'); end if;
    v_created := true;
  else
    return jsonb_build_object('ok', false, 'error', c.p_err);
  end if;

  if jsonb_typeof(p_payload -> 'kids') = 'object' then
    for k, kv in select key, value from jsonb_each(p_payload -> 'kids') loop
      if length(k) > 16 or jsonb_typeof(kv) <> 'object' then continue; end if;
      select * into cur from sparkle.kids where player_id = v_pid and kid_key = k for update;
      if found then
        m := sparkle.merge_kid(jsonb_build_object('name', cur.name, 'avatar', cur.avatar, 'candy', cur.candy, 'mi', cur.mi,
                                                   'lvl', cur.lvl, 'wins', cur.wins, 'st', cur.st), kv);
        update sparkle.kids set name = m ->> 'name', avatar = m ->> 'avatar', candy = (m ->> 'candy')::int, mi = (m ->> 'mi')::int,
               lvl = m -> 'lvl', wins = m -> 'wins', st = m -> 'st', updated_at = now()
         where player_id = v_pid and kid_key = k;
      else
        select count(*) into n from sparkle.kids where player_id = v_pid;
        if n >= 8 then continue; end if;
        m := sparkle.merge_kid('{}'::jsonb, kv);
        insert into sparkle.kids(player_id, kid_key, name, avatar, candy, mi, lvl, wins, st)
        values (v_pid, k, m ->> 'name', m ->> 'avatar', (m ->> 'candy')::int, (m ->> 'mi')::int, m -> 'lvl', m -> 'wins', m -> 'st');
      end if;
    end loop;
  end if;

  update sparkle.players
     set state = case when jsonb_typeof(p_payload -> 'consent') = 'object' then jsonb_build_object('consent', p_payload -> 'consent') else state end,
         updated_at = now()
   where id = v_pid;

  select coalesce(jsonb_object_agg(kid_key, jsonb_build_object('name', name, 'avatar', avatar, 'candy', candy, 'mi', mi,
                                                                  'lvl', lvl, 'wins', wins, 'st', st)), '{}'::jsonb)
    into v_out from sparkle.kids where player_id = v_pid;
  return jsonb_build_object('ok', true, 'created', v_created, 'kids', v_out,
                            'name', (select name from sparkle.players where id = v_pid),
                            'consent', (select state -> 'consent' from sparkle.players where id = v_pid));
end
$$;

/* Older cached pages still call save and load. Keep them working on top of sync. */
create or replace function public.sparkle_save(p_name text, p_code text, p_state jsonb, p_force boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare kids jsonb;
begin
  if p_state is null or jsonb_typeof(p_state) <> 'object' then return jsonb_build_object('ok', false, 'error', 'bad_state'); end if;
  kids := case when jsonb_typeof(p_state -> 'kids') = 'object' then p_state -> 'kids'
               else jsonb_build_object(lower(btrim(coalesce(p_name, ''))), p_state) end;
  return public.sparkle_sync(p_name, p_code, jsonb_build_object('kids', kids, 'consent', p_state -> 'consent'), true) - 'kids';
end
$$;

create or replace function public.sparkle_load(p_name text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare r jsonb; cur jsonb;
begin
  r := public.sparkle_sync(p_name, p_code, '{}'::jsonb, false);
  if not (r ->> 'ok')::boolean then return r; end if;
  cur := coalesce(r -> 'kids' -> lower(btrim(p_name)), (select value from jsonb_each(r -> 'kids') limit 1), '{}'::jsonb);
  return jsonb_build_object('ok', true, 'name', r ->> 'name',
    'state', cur || jsonb_build_object('v', 2, 'rv', 2, 'name', r ->> 'name', 'kids', r -> 'kids', 'consent', r -> 'consent'));
end
$$;

/* ---------- status for the token function, which forwards the real client address ---------- */
create or replace function public.sparkle_status_ip(p_name text, p_code text, p_ip text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare c record; v_ip text;
begin
  begin v_ip := host(p_ip::inet); exception when others then v_ip := null; end;
  select * into c from sparkle.check_player(p_name, p_code, v_ip);
  if not c.p_ok then return jsonb_build_object('ok', false, 'error', c.p_err); end if;
  return sparkle.status_json((c.p_row).id);
end
$$;

/* ---------- signing key store (service role only) ---------- */
create or replace function public.sparkle_key_get()
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'public', public_jwk, 'private', private_jwk)
  from sparkle.keys order by created_at desc limit 1
$$;
create or replace function public.sparkle_key_put(p_id text, p_public jsonb, p_private jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into sparkle.keys(id, public_jwk, private_jwk) values (p_id, p_public, p_private) on conflict (id) do nothing
$$;

/* ---------- purge profiles idle for 24 months with no active plan ---------- */
create or replace function sparkle.purge_inactive() returns int
language plpgsql as $$
declare n int;
begin
  with gone as (
    delete from sparkle.players p
     where coalesce(p.last_seen_at, p.updated_at) < now() - interval '24 months'
       and (p.promo_until is null or p.promo_until < now())
       and not exists (select 1 from sparkle.billing b where b.player_id = p.id and b.paid_until > now())
    returning 1)
  select count(*) into n from gone;
  delete from sparkle.rate where win < now() - interval '2 days';
  return n;
end
$$;
revoke all on function sparkle.purge_inactive() from public, anon, authenticated;

select cron.schedule('sparkle-purge', '17 4 * * *', 'select sparkle.purge_inactive()');

revoke all on function public.sparkle_sync(text, text, jsonb, boolean) from public;
revoke all on function public.sparkle_save(text, text, jsonb, boolean) from public;
revoke all on function public.sparkle_load(text, text) from public;
revoke all on function public.sparkle_status_ip(text, text, text) from public, anon, authenticated;
revoke all on function public.sparkle_key_get() from public, anon, authenticated;
revoke all on function public.sparkle_key_put(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.sparkle_sync(text, text, jsonb, boolean) to anon, authenticated;
grant execute on function public.sparkle_save(text, text, jsonb, boolean) to anon, authenticated;
grant execute on function public.sparkle_load(text, text) to anon, authenticated;
grant execute on function public.sparkle_status_ip(text, text, text) to service_role;
grant execute on function public.sparkle_key_get() to service_role;
grant execute on function public.sparkle_key_put(text, jsonb, jsonb) to service_role;

-- Pin the search path on the internal helpers.
alter function sparkle.num(jsonb) set search_path = '';
alter function sparkle.max_obj(jsonb, jsonb) set search_path = '';
alter function sparkle.max_days(jsonb, jsonb) set search_path = '';
alter function sparkle.max_games(jsonb, jsonb) set search_path = '';
alter function sparkle.merge_kid(jsonb, jsonb) set search_path = '';
alter function sparkle.client_ip() set search_path = '';
alter function sparkle.hit(text, text, interval, int) set search_path = '';
alter function sparkle.over(text, text, interval, int) set search_path = '';
alter function sparkle.check_player(text, text, text) set search_path = '';
alter function sparkle.purge_inactive() set search_path = '';
alter function sparkle.status_json(uuid) set search_path = '';

-- Refunds and cancellations (applied after the sync migration)
create table if not exists sparkle.stripe_events (
  id text primary key, type text not null, customer text, note text, at timestamptz not null default now());
alter table sparkle.stripe_events enable row level security;
revoke all on sparkle.stripe_events from public, anon, authenticated;
create or replace function public.sparkle_event_seen(p_id text)
returns boolean language sql security definer set search_path = '' as $$
  select exists (select 1 from sparkle.stripe_events where id = p_id) $$;
create or replace function public.sparkle_event_log(p_id text, p_type text, p_customer text, p_note text)
returns void language sql security definer set search_path = '' as $$
  insert into sparkle.stripe_events(id, type, customer, note) values (p_id, p_type, p_customer, p_note) on conflict (id) do nothing $$;
create or replace function public.sparkle_end_access(p_customer text, p_until timestamptz)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update sparkle.billing set paid_until = least(coalesce(paid_until, p_until), p_until), updated_at = now()
   where customer = p_customer and (paid_until is null or paid_until > p_until);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.sparkle_event_seen(text) from public, anon, authenticated;
revoke all on function public.sparkle_event_log(text, text, text, text) from public, anon, authenticated;
revoke all on function public.sparkle_end_access(text, timestamptz) from public, anon, authenticated;
grant execute on function public.sparkle_event_seen(text) to service_role;
grant execute on function public.sparkle_event_log(text, text, text, text) to service_role;
grant execute on function public.sparkle_end_access(text, timestamptz) to service_role;
