-- Check team invites and roles (Phase 7, plan 07-08, migration 20261208000006).
--
-- LOCAL stack only. Makes its own users:
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_invites.sql
-- One transaction, rolled back. "ALL CHECKS PASSED" only if every check held.

begin;
update public.billing_settings set enforced = false;

create temp table fx on commit drop as
select k, gen_random_uuid() as uid, 'inv-' || k || '-' || gen_random_uuid() || '@example.test' as email
  from unnest(array['o', 'a', 'v', 'x', 'busy', 'inv', 'pay', 'ca', 'duo', 'mate', 'late']) k;
create temp table tok (k text primary key, t text) on commit drop;
grant select on fx to authenticated;
grant select, insert, update on tok to authenticated;
insert into auth.users (id, email, email_confirmed_at) select uid, email, now() from fx;

create function pg_temp.uid(p text) returns uuid language sql as 'select uid from fx where k = p';
create function pg_temp.email(p text) returns text language sql as 'select email from fx where k = p';
create function pg_temp.co(p text) returns uuid language sql security definer as
  'select company_id from public.user_profiles where id = (select uid from fx where k = p)';
create function pg_temp.role_of(p text) returns text language sql security definer as
  'select role from public.user_profiles where id = (select uid from fx where k = p)';
create function pg_temp.become(p text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p), 'role', 'authenticated',
            'email', upper(left(pg_temp.email(p), 1)) || substr(pg_temp.email(p), 2))::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.refused(label text, q text, want text, want_hint text default null) returns void language plpgsql as $$
declare h text;
begin
  begin
    execute q;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    if sqlstate <> want or (want_hint is not null and h is distinct from want_hint) then
      raise exception 'FAIL: % raised % % (%), expected % %', label, sqlstate, h, sqlerrm, want, want_hint; end if;
    return;
  end;
  raise exception 'FAIL: % was not refused', label;
end $$;
create function pg_temp.accept(k text) returns text language sql as
  $$ select format('select public.accept_invite(%L)', (select t from tok where tok.k = accept.k)) $$;

-- o owns the team company; a is admin and v viewer in it. duo shares its own with mate.
update public.user_profiles set company_id = pg_temp.co('o'), role = 'admin' where id = pg_temp.uid('a');
update public.user_profiles set company_id = pg_temp.co('o'), role = 'viewer' where id = pg_temp.uid('v');
update public.user_profiles set company_id = pg_temp.co('duo'), role = 'viewer' where id = pg_temp.uid('mate');
-- Companies that are not empty.
insert into public.shipments (company_id, name, product, country, date)
values (pg_temp.co('busy'), 's', 'steel', 'EU', current_date);
insert into public.invoices (company_id) values (pg_temp.co('inv'));
insert into public.payment_orders (company_id, user_id, packs, credits, base_paise, gst_paise, amount_paise, test_mode)
values (pg_temp.co('pay'), pg_temp.uid('pay'), 1, 50, 100, 18, 118, true);
insert into public.ca_relationships (ca_company_id, client_company_id, requested_email, requested_by, ca_display_name, status)
values (pg_temp.co('ca'), pg_temp.co('x'), 'x@example.test', pg_temp.uid('ca'), 'Firm', 'pending');

-- Grants and table access.
do $$
declare f text;
begin
  if has_table_privilege('authenticated', 'public.company_invites', 'SELECT,INSERT,UPDATE,DELETE')
     or has_any_column_privilege('authenticated', 'public.company_invites', 'SELECT') then
    raise exception 'FAIL: company_invites is reachable by users'; end if;
  foreach f in array array['create_invite(text,text)', 'revoke_invite(uuid)', 'list_invites()', 'accept_invite(text)',
                           'list_team()', 'set_member_role(uuid,text)', 'remove_member(uuid)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute') then raise exception 'FAIL: anon can run %', f; end if;
    if not has_function_privilege('authenticated', 'public.' || f, 'execute') then raise exception 'FAIL: users cannot run %', f; end if;
  end loop;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
              and proname in ('create_invite', 'accept_invite', 'set_member_role', 'remove_member', 'can_write')
              and prosrc ~* 'raw_user_meta_data') then
    raise exception 'FAIL: a team function reads sign-up metadata'; end if;
  raise notice 'ok: grants';
end $$;

-- Creating.
do $$
declare t text; r public.company_invites;
begin
  perform pg_temp.become('v');
  perform pg_temp.refused('viewer invites', format('select public.create_invite(%L, ''viewer'')', pg_temp.email('x')), 'PT403');
  perform pg_temp.refused('viewer lists invites', 'select public.list_invites()', 'PT403');
  perform pg_temp.become('o');
  perform pg_temp.refused('invite an owner', format('select public.create_invite(%L, ''owner'')', pg_temp.email('x')), 'PT400');
  perform pg_temp.refused('invite no email', 'select public.create_invite(''  '', ''viewer'')', 'PT400');
  t := public.create_invite('  ' || upper(pg_temp.email('x')) || ' ', 'viewer');
  insert into tok values ('first', t);
  reset role;
  select * into r from public.company_invites where company_id = pg_temp.co('o');
  if t !~ '^[0-9a-f]{64}$' then raise exception 'FAIL: token is not 32 random bytes'; end if;
  if r.token_hash <> encode(sha256(convert_to(t, 'UTF8')), 'hex') or to_jsonb(r)::text like '%' || t || '%' then
    raise exception 'FAIL: only the hash may be stored'; end if;
  if r.email <> pg_temp.email('x') or r.role <> 'viewer' or r.expires_at <> now() + interval '7 days' then
    raise exception 'FAIL: invite row %', to_jsonb(r); end if;

  -- Inviting the same address again replaces the old link.
  perform pg_temp.become('a');
  insert into tok values ('x', public.create_invite(pg_temp.email('x'), 'admin'));
  if (select count(*) from public.list_invites()) <> 1 then raise exception 'FAIL: expected one pending invite'; end if;
  if exists (select 1 from public.list_invites() l where to_jsonb(l) ? 'token' or to_jsonb(l) ? 'token_hash') then
    raise exception 'FAIL: list_invites shows tokens'; end if;
  insert into tok select k, public.create_invite(pg_temp.email(k), 'viewer')
    from fx where k in ('busy', 'inv', 'pay', 'ca', 'duo', 'late');
  raise notice 'ok: create and list';
end $$;

-- Accepting: refusals.
do $$
declare k text; was uuid;
begin
  perform pg_temp.become('late');
  perform pg_temp.refused('another email', pg_temp.accept('x'), 'PT403', 'INVITE_OTHER_EMAIL');
  perform pg_temp.become('x');
  perform pg_temp.refused('replaced link', pg_temp.accept('first'), 'PT404', 'INVITE_INVALID');
  perform pg_temp.refused('made-up token', 'select public.accept_invite(''abc'')', 'PT404', 'INVITE_INVALID');
  -- x is the client in a CA link.
  perform pg_temp.refused('x has a CA link', pg_temp.accept('x'), 'PT409', 'COMPANY_NOT_EMPTY');
  reset role;
  delete from public.ca_relationships where client_company_id = pg_temp.co('x');

  foreach k in array array['busy', 'inv', 'pay', 'ca', 'duo'] loop
    if k = 'ca' then
      insert into public.ca_relationships (ca_company_id, client_company_id, requested_email, requested_by, ca_display_name, status)
      values (pg_temp.co('ca'), pg_temp.co('o'), 'o@example.test', pg_temp.uid('ca'), 'Firm', 'pending');
    end if;
    was := pg_temp.co(k);
    perform pg_temp.become(k);
    perform pg_temp.refused(k || ' is not empty', pg_temp.accept(k), 'PT409', 'COMPANY_NOT_EMPTY');
    reset role;
    if pg_temp.co(k) <> was then raise exception 'FAIL: % was moved', k; end if;
  end loop;

  update public.company_invites set expires_at = now() where email = pg_temp.email('late');
  perform pg_temp.become('late');
  perform pg_temp.refused('expired', pg_temp.accept('late'), 'PT404', 'INVITE_INVALID');
  perform pg_temp.become('o');
  update tok set t = public.create_invite(pg_temp.email('late'), 'viewer') where tok.k = 'late';
  perform public.revoke_invite((select id from public.list_invites() where email = pg_temp.email('late')));
  perform pg_temp.become('late');
  perform pg_temp.refused('revoked', pg_temp.accept('late'), 'PT404', 'INVITE_INVALID');
  raise notice 'ok: refusals';
end $$;

-- Accepting: success, once.
do $$
declare old uuid := pg_temp.co('x');
begin
  perform pg_temp.become('x');
  perform public.accept_invite((select t from tok where tok.k = 'x'));
  perform pg_temp.refused('second use', pg_temp.accept('x'), 'PT404', 'INVITE_INVALID');
  reset role;
  if pg_temp.co('x') <> pg_temp.co('o') or pg_temp.role_of('x') <> 'admin' then raise exception 'FAIL: x did not join'; end if;
  if not exists (select 1 from public.companies where id = old) then raise exception 'FAIL: the old company was removed'; end if;
  if not exists (select 1 from public.company_invites where accepted_by = pg_temp.uid('x') and accepted_at is not null) then
    raise exception 'FAIL: invite not marked accepted'; end if;
  raise notice 'ok: accept';
end $$;

-- Team list and roles.
do $$
declare n int;
begin
  perform pg_temp.become('v');
  select count(*) into n from public.list_team();
  if n <> 4 then raise exception 'FAIL: list_team shows % members, expected 4', n; end if;
  if exists (select 1 from public.list_team() l where l.email not in (select email from fx where k in ('o', 'a', 'v', 'x'))) then
    raise exception 'FAIL: list_team shows another company'; end if;
  perform pg_temp.refused('viewer sets a role', format('select public.set_member_role(%L, ''admin'')', pg_temp.uid('v')), 'PT403');
  perform pg_temp.refused('viewer removes', format('select public.remove_member(%L)', pg_temp.uid('a')), 'PT403');
  perform pg_temp.refused('viewer revokes', format('select public.revoke_invite(%L)', gen_random_uuid()), 'PT403');

  perform pg_temp.become('a');
  perform pg_temp.refused('demote the owner', format('select public.set_member_role(%L, ''viewer'')', pg_temp.uid('o')), 'PT403');
  perform pg_temp.refused('remove the owner', format('select public.remove_member(%L)', pg_temp.uid('o')), 'PT403');
  perform pg_temp.refused('make an owner', format('select public.set_member_role(%L, ''owner'')', pg_temp.uid('v')), 'PT400');
  perform pg_temp.refused('another company', format('select public.set_member_role(%L, ''viewer'')', pg_temp.uid('busy')), 'PT404');
  perform pg_temp.refused('remove outsider', format('select public.remove_member(%L)', pg_temp.uid('busy')), 'PT404');
  perform pg_temp.become('o');
  perform pg_temp.refused('owner demotes self', format('select public.set_member_role(%L, ''viewer'')', pg_temp.uid('o')), 'PT403');
  perform pg_temp.refused('owner removes self', format('select public.remove_member(%L)', pg_temp.uid('o')), 'PT403');
  perform public.set_member_role(pg_temp.uid('v'), 'admin');
  if pg_temp.role_of('v') <> 'admin' then raise exception 'FAIL: viewer not made admin'; end if;
  perform public.set_member_role(pg_temp.uid('v'), 'viewer');
  if pg_temp.role_of('v') <> 'viewer' then raise exception 'FAIL: admin not made viewer'; end if;
  raise notice 'ok: roles';
end $$;

-- Removal: a fresh empty company, and no new free grant.
do $$
declare team uuid := pg_temp.co('o'); mine uuid;
begin
  perform pg_temp.become('o');
  perform public.remove_member(pg_temp.uid('v'));
  reset role;
  mine := pg_temp.co('v');
  if mine = team or pg_temp.role_of('v') <> 'owner' then raise exception 'FAIL: v has no company of their own'; end if;
  if (select count(*) from public.user_profiles where company_id = mine) <> 1
     or not exists (select 1 from public.user_settings where company_id = mine) then
    raise exception 'FAIL: the new company is not set up'; end if;
  perform public.credit_ensure_free_grant(mine, pg_temp.uid('v'));
  if exists (select 1 from public.credit_lots where company_id = mine) then
    raise exception 'FAIL: a removed member got a free grant'; end if;
  raise notice 'ok: removal';
end $$;

-- No free grant while an invite is pending.
do $$
declare mine uuid := pg_temp.co('late');
begin
  perform pg_temp.become('o');
  perform public.create_invite(pg_temp.email('late'), 'viewer');
  reset role;
  perform public.credit_ensure_free_grant(mine, pg_temp.uid('late'));
  if exists (select 1 from public.credit_lots where company_id = mine) then
    raise exception 'FAIL: granted with a pending invite'; end if;
  update public.company_invites set expires_at = now() where email = pg_temp.email('late');
  perform public.credit_ensure_free_grant(mine, pg_temp.uid('late'));
  if not exists (select 1 from public.credit_lots where company_id = mine and source = 'free') then
    raise exception 'FAIL: no grant after the invite expired'; end if;
  raise notice 'ok: pending invite blocks the grant';
end $$;

-- Billing on: only a company that bought credits can invite.
do $$
declare t uuid := pg_temp.co('o'); i int;
begin
  update public.billing_settings set enforced = true;
  insert into public.credit_lots (company_id, source, granted, remaining) values (t, 'adjustment', 5, 5);
  perform pg_temp.become('o');
  perform pg_temp.refused('never bought', 'select public.create_invite(''n@example.test'', ''viewer'')', 'PT402', 'TEAM_NEEDS_PURCHASE');
  reset role;
  insert into public.credit_lots (company_id, source, granted, remaining) values (t, 'purchase', 50, 0);
  perform pg_temp.become('o');
  for i in 1..12 loop perform public.create_invite('n' || i || '@example.test', 'viewer'); end loop;
  reset role;
  raise notice 'ok: invites need a purchase';
end $$;

select 'ALL CHECKS PASSED' as result;
rollback;
