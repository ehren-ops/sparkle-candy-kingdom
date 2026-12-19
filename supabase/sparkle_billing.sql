-- Sparkle Candy Kingdom: subscriptions and promo codes. Run after sparkle_player_saves.sql.
-- Access ends at the latest of: paid_until (from Stripe) and promo_until (from a promo code).

alter table sparkle.players add column if not exists promo_until timestamptz;
alter table sparkle.players add column if not exists trial_used boolean not null default false;

create table if not exists sparkle.billing (
  customer text primary key,
  player_id uuid references sparkle.players(id) on delete cascade,
  paid_until timestamptz,
  plan text,
  updated_at timestamptz not null default now()
);
create index if not exists billing_player_idx on sparkle.billing(player_id);

create table if not exists sparkle.promos (
  code text primary key,
  days int not null default 7,
  max_uses int not null default 1,
  uses int not null default 0,
  expires_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

alter table sparkle.billing enable row level security;
alter table sparkle.promos enable row level security;
revoke all on all tables in schema sparkle from public, anon, authenticated;

-- Shared check: finds the player and applies the same wrong-code lockout as save and load.
create or replace function sparkle.check_player(p_name text, p_code text, out p_ok boolean, out p_err text, out p_row sparkle.players)
language plpgsql
as $$
declare
  v_key text := lower(btrim(coalesce(p_name, '')));
  r sparkle.players%rowtype;
begin
  p_ok := false;
  if length(v_key) < 1 or length(v_key) > 16 then p_err := 'bad_name'; return; end if;
  if p_code is null or p_code !~ '^[0-9]{4,6}$' then p_err := 'bad_code'; return; end if;
  select * into r from sparkle.players where name_key = v_key for update;
  if not found then p_err := 'not_found'; return; end if;
  if r.locked_until is not null and r.locked_until > now() then p_err := 'locked'; return; end if;
  if extensions.crypt(p_code, r.code_hash) <> r.code_hash then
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
  p_ok := true;
  p_row := r;
end
$$;

create or replace function sparkle.status_json(p_id uuid)
returns jsonb
language sql
stable
as $$
  with p as (select id, promo_until, trial_used from sparkle.players where id = p_id),
  b as (select max(paid_until) as paid_until from sparkle.billing where player_id = p_id),
  u as (
    select p.id, p.trial_used,
           greatest(b.paid_until, p.promo_until) as until_at,
           case when b.paid_until is not null and b.paid_until > now() then 'paid'
                when p.promo_until is not null and p.promo_until > now() then 'promo' end as source
    from p, b)
  select jsonb_build_object(
    'ok', true, 'id', u.id,
    'active', coalesce(u.until_at > now(), false),
    'until', u.until_at,
    'source', u.source,
    'trial_available', not u.trial_used)
  from u
$$;

create or replace function public.sparkle_status(p_name text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare c record;
begin
  select * into c from sparkle.check_player(p_name, p_code);
  if not c.p_ok then return jsonb_build_object('ok', false, 'error', c.p_err); end if;
  return sparkle.status_json((c.p_row).id);
end
$$;

create or replace function public.sparkle_redeem(p_name text, p_code text, p_promo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  pr sparkle.promos%rowtype;
  v_code text := upper(btrim(coalesce(p_promo, '')));
begin
  select * into c from sparkle.check_player(p_name, p_code);
  if not c.p_ok then return jsonb_build_object('ok', false, 'error', c.p_err); end if;
  if (c.p_row).trial_used then return jsonb_build_object('ok', false, 'error', 'promo_used'); end if;
  select * into pr from sparkle.promos where code = v_code for update;
  if not found or pr.uses >= pr.max_uses or (pr.expires_at is not null and pr.expires_at < now()) then
    return jsonb_build_object('ok', false, 'error', 'bad_promo');
  end if;
  update sparkle.promos set uses = uses + 1 where code = v_code;
  update sparkle.players
     set promo_until = greatest(now(), coalesce(promo_until, now())) + make_interval(days => pr.days), trial_used = true
   where id = (c.p_row).id;
  return sparkle.status_json((c.p_row).id);
end
$$;

-- Called only by the Stripe webhook Edge Function (service role).
create or replace function public.sparkle_link_customer(p_customer text, p_player uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into sparkle.billing(customer, player_id) values (p_customer, p_player)
  on conflict (customer) do update set player_id = excluded.player_id, updated_at = now()
$$;

create or replace function public.sparkle_apply_invoice(p_customer text, p_period_end timestamptz, p_plan text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into sparkle.billing(customer, paid_until, plan) values (p_customer, p_period_end + interval '2 days', p_plan)
  on conflict (customer) do update
    set paid_until = greatest(coalesce(sparkle.billing.paid_until, excluded.paid_until), excluded.paid_until),
        plan = excluded.plan, updated_at = now()
$$;

revoke all on function public.sparkle_status(text, text) from public;
revoke all on function public.sparkle_redeem(text, text, text) from public;
revoke all on function public.sparkle_link_customer(text, uuid) from public, anon, authenticated;
revoke all on function public.sparkle_apply_invoice(text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.sparkle_status(text, text) to anon, authenticated;
grant execute on function public.sparkle_redeem(text, text, text) to anon, authenticated;
grant execute on function public.sparkle_link_customer(text, uuid) to service_role;
grant execute on function public.sparkle_apply_invoice(text, timestamptz, text) to service_role;
revoke all on function sparkle.check_player(text, text) from public, anon, authenticated;
revoke all on function sparkle.status_json(uuid) from public, anon, authenticated;

-- Promo codes can end on a fixed date instead of N days after redeeming.
-- Example, free for everyone who redeems before the end of December 2026 (midnight Mountain time):
--   insert into sparkle.promos(code, days, max_uses, expires_at, fixed_until, note)
--   values ('XMAS2026', 0, 100000, timestamptz '2027-01-01 07:00:00+00', timestamptz '2027-01-01 07:00:00+00', 'December free access');
alter table sparkle.promos add column if not exists fixed_until timestamptz;
-- sparkle_redeem uses fixed_until when set (see the live function).
