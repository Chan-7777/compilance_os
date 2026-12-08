-- Phase 7: daily limits that trigger and that users cannot reset.
-- The old limiter wrote count = 1 on every call, and users could delete their
-- own rows (which also got round request_ca_link's 20-a-day cap).
-- The old edge functions write rate_limits with the service role, which this
-- revoke does not touch, so applying it before they are redeployed is safe.

create or replace function public.rate_limit_hit(p_user uuid, p_key text, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_count integer;
begin
  insert into public.rate_limits as rl (user_id, fn_name, window_date, count)
  values (p_user, p_key, current_date, 1)
  on conflict (user_id, fn_name, window_date)
  do update set count = rl.count + 1, updated_at = now()
  returning rl.count into v_count;
  return v_count <= p_limit;
end;
$$;

revoke all on function public.rate_limit_hit(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(uuid, text, integer) to service_role;

revoke insert, update, delete, truncate on public.rate_limits from anon, authenticated;

drop policy if exists "rate_limits_self" on public.rate_limits;
create policy "rate_limits_self" on public.rate_limits
  for select using (user_id = auth.uid());
