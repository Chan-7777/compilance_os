-- Check the daily rate limit counter (Phase 7, migration 20261208000003).
--
-- What must hold:
--   * rate_limit_hit() counts every call and refuses past the limit;
--   * keys and days count separately;
--   * no client role can run it or write rate_limits (nobody resets a limit);
--   * a user can still read their own rows only.
--
-- LOCAL stack only. Everything runs in one transaction and is rolled back:
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_rate_limits.sql

begin;

do $$
declare r text; p text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach p in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
      if has_table_privilege(r, 'public.rate_limits', p) then raise exception 'FAIL: % holds % on rate_limits', r, p; end if;
    end loop;
    if has_function_privilege(r, 'public.rate_limit_hit(uuid,text,integer)', 'EXECUTE') then
      raise exception 'FAIL: % can execute rate_limit_hit', r; end if;
  end loop;
  if not has_function_privilege('service_role', 'public.rate_limit_hit(uuid,text,integer)', 'EXECUTE') then
    raise exception 'FAIL: service_role cannot execute rate_limit_hit'; end if;
end $$;

insert into auth.users (id, email) values
  ('7a000000-0000-4000-8000-000000000001', 'rl-a@example.test'),
  ('7a000000-0000-4000-8000-000000000002', 'rl-b@example.test');

do $$
declare
  a uuid := '7a000000-0000-4000-8000-000000000001';
  b uuid := '7a000000-0000-4000-8000-000000000002';
  n int;
begin
  if not public.rate_limit_hit(a, 'k1', 2) then raise exception 'FAIL: call 1 refused'; end if;
  if not public.rate_limit_hit(a, 'k1', 2) then raise exception 'FAIL: call 2 refused'; end if;
  if public.rate_limit_hit(a, 'k1', 2) then raise exception 'FAIL: call 3 allowed past limit 2'; end if;
  select count into n from public.rate_limits where user_id = a and fn_name = 'k1' and window_date = current_date;
  if n is distinct from 3 then raise exception 'FAIL: stored count is %, not 3', n; end if;

  if not public.rate_limit_hit(a, 'k2', 2) then raise exception 'FAIL: another key shares the count'; end if;
  if not public.rate_limit_hit(b, 'k1', 2) then raise exception 'FAIL: another user shares the count'; end if;
  update public.rate_limits set window_date = current_date - 1 where user_id = a and fn_name = 'k1';
  if not public.rate_limit_hit(a, 'k1', 2) then raise exception 'FAIL: yesterday counts today'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

do $$
declare n int; q text;
begin
  select count(*) into n from public.rate_limits;
  if n = 0 then raise exception 'FAIL: a user cannot read their own rows'; end if;
  select count(*) into n from public.rate_limits where user_id <> '7a000000-0000-4000-8000-000000000001';
  if n <> 0 then raise exception 'FAIL: a user reads another user''s rows'; end if;
  foreach q in array array[
    'insert into public.rate_limits (user_id, fn_name, window_date, count) values (''7a000000-0000-4000-8000-000000000001'', ''x'', current_date, 0)',
    'update public.rate_limits set count = 0',
    'delete from public.rate_limits where fn_name = ''request_ca_link''',
    'delete from public.rate_limits'] loop
    begin
      execute q;
      raise exception 'FAIL: a user ran: %', q;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

reset role;

select 'ALL CHECKS PASSED' as result;

rollback;
