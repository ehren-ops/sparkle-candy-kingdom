-- Sparkle Dino Castle: parent can delete the saved family profile.
-- Needs the name and the secret code. Removes the saved progress and the link to billing.
-- Stripe keeps its own payment records (tax law). Cancel the plan in Stripe first.

create or replace function public.sparkle_delete(p_name text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select * into c from sparkle.check_player(p_name, p_code);
  if not c.p_ok then return jsonb_build_object('ok', false, 'error', c.p_err); end if;
  delete from sparkle.players where id = (c.p_row).id;
  return jsonb_build_object('ok', true, 'deleted', true);
end
$$;

revoke all on function public.sparkle_delete(text, text) from public;
grant execute on function public.sparkle_delete(text, text) to anon, authenticated;
