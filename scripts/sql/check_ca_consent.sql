-- Check the CA-link consent flow (Run 3c). Successor to
-- check_ca_relationships_contained.sql (Run 3b).
--
-- What must hold:
--   * ca_relationships is private: no table privilege for anon/authenticated,
--     no policies. Every read and write goes through the functions below.
--   * A pending, rejected or revoked link grants no read on companies,
--     shipments, invoices or invoice_line_items; an accepted link does,
--     including data from before the link (owner decision 3).
--   * Only an owner/admin of the client company can accept, reject or
--     revoke (decision 1); a viewer cannot, another company cannot.
--   * request_ca_link answers the same way, and leaves the same kind of row
--     for the CA to see, whether the email is unknown, the CA's own, a second
--     email of an already-requested company, or under cool-down.
--   * 30-day cool-down after reject/revoke (decision 2); 20 requests per CA
--     company per day.
--   * The four CA read policies are TO authenticated and use the accepted-only
--     helper.
--
-- Run against a LOCAL stack only (it needs four companies with a user each):
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_ca_consent.sql
-- Everything runs in one transaction and is rolled back. Each failed check
-- raises; "ALL CHECKS PASSED" is printed only if every check held.

begin;

-- ---------------------------------------------------------------------------
-- Privileges and objects
-- ---------------------------------------------------------------------------
do $$
declare r text; p text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
      if has_table_privilege(r, 'public.ca_relationships', p) then
        raise exception 'FAIL: % holds % on ca_relationships', r, p; end if;
    end loop;
  end loop;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ca_relationships') then
    raise exception 'FAIL: ca_relationships still has policies'; end if;
  foreach p in array array[
      'public.request_ca_link(text, text)', 'public.respond_ca_link(uuid, boolean, smallint)',
      'public.revoke_ca_link(uuid)', 'public.remove_ca_link(uuid)',
      'public.list_ca_links()', 'public.list_incoming_ca_links()',
      'public.ca_accepted_client_ids()', 'public.ca_full_client_ids()',
      'public.ca_writable_client_ids()', 'public.approve_ca_scope(uuid)',
      'public.set_ca_write(uuid, boolean)', 'public.ca_client_context(uuid)'] loop
    if to_regprocedure(p) is null then raise exception 'FAIL: % is missing', p; end if;
    if not has_function_privilege('authenticated', p, 'EXECUTE') then
      raise exception 'FAIL: authenticated cannot execute %', p; end if;
    if has_function_privilege('anon', p, 'EXECUTE') then
      raise exception 'FAIL: anon can execute %', p; end if;
    if not (select prosecdef from pg_proc where oid = to_regprocedure(p)::oid) then
      raise exception 'FAIL: % is not SECURITY DEFINER', p; end if;
    if not coalesce((select proconfig from pg_proc where oid = to_regprocedure(p)::oid)
                    @> array['search_path=""'], false) then
      raise exception 'FAIL: % does not pin search_path to empty', p; end if;
  end loop;
  raise notice 'ok: table private, functions present, granted to authenticated only';
end $$;

-- The four CA read policies: TO authenticated, accepted-only helper.
do $$
declare pol record; n int := 0;
begin
  for pol in select * from pg_policies where schemaname = 'public' and policyname in
      ('ca_can_read_client_companies', 'ca_can_read_client_shipments',
       'invoices_ca_read', 'invoice_lines_ca_read') loop
    n := n + 1;
    if pol.roles <> '{authenticated}' then
      raise exception 'FAIL: % targets %', pol.policyname, pol.roles; end if;
    if pol.cmd <> 'SELECT' or pol.qual not like '%ca_accepted_client_ids()%' then
      raise exception 'FAIL: % is not SELECT via ca_accepted_client_ids(): %', pol.policyname, pol.qual; end if;
  end loop;
  if n <> 4 then raise exception 'FAIL: expected 4 CA read policies, found %', n; end if;
  if exists (select 1 from pg_policies where schemaname = 'public'
              and policyname = 'ca_can_manage_own_relationships') then
    raise exception 'FAIL: ca_can_manage_own_relationships still exists'; end if;
  raise notice 'ok: CA read policies rewritten';
end $$;

-- ---------------------------------------------------------------------------
-- Fixture: CA company A, client company C (owner + a viewer), outsider E.
-- ---------------------------------------------------------------------------
create temp table fx on commit drop as
with u as (select id, company_id, email,
                  row_number() over (order by created_at, id) rn
             from public.user_profiles)
select a.id as ca_uid, a.company_id as ca_co, a.email as ca_email,
       c.id as cl_uid, c.company_id as cl_co, c.email as cl_email,
       v.id as vw_uid, v.email as vw_email,
       e.id as ex_uid, e.company_id as ex_co
  from u a, u c, u v, u e
 where a.rn = 1 and c.rn = 2 and v.rn = 3 and e.rn = 4;
grant select on fx to authenticated;

do $$ begin
  if not exists (select 1 from fx) then raise exception 'FAIL: need four companies with a user each'; end if;
end $$;

-- V becomes a viewer of the client company; every fixture user is an owner.
update public.user_profiles set role = 'owner' where id in (select ca_uid from fx union select cl_uid from fx union select ex_uid from fx);
update public.user_profiles p set company_id = fx.cl_co, role = 'viewer' from fx where p.id = fx.vw_uid;
delete from public.rate_limits where user_id = (select ca_uid from fx);

-- Client data that exists BEFORE any link (decision 3: an accepted CA sees it).
create temp table seed on commit drop as select gen_random_uuid() as inv_id;
grant select on seed to authenticated;
insert into public.shipments (company_id, name, product, country, date)
select cl_co, 'consent-check', 'steel', 'EU', current_date - 400 from fx;
insert into public.invoices (id, company_id) select (select inv_id from seed), cl_co from fx;
insert into public.invoice_line_items (invoice_id, company_id, line_no, description, hs_code, quantity, uom, unit_price)
select (select inv_id from seed), cl_co, 1, 'consent check', '72081000', 1, 'KGS', 1 from fx;

create function pg_temp.become(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Rows of the client's data the current user can read, per table.
create function pg_temp.reads() returns int[] language sql as $$
  select array[
    (select count(*)::int from public.companies where id = (select cl_co from fx)),
    (select count(*)::int from public.shipments where company_id = (select cl_co from fx)),
    (select count(*)::int from public.invoices where company_id = (select cl_co from fx)),
    (select count(*)::int from public.invoice_line_items where company_id = (select cl_co from fx))]
$$;
grant execute on function pg_temp.reads() to authenticated;

-- Link id for the client company (as postgres; the CA cannot see it).
create function pg_temp.link(p_status text) returns uuid language sql as $$
  select id from public.ca_relationships
   where ca_company_id = (select ca_co from fx) and client_company_id = (select cl_co from fx)
     and status = p_status
$$;
create temp table ids (k text primary key, id uuid);
grant select, insert on ids to authenticated;

-- ---------------------------------------------------------------------------
-- 1. CA requests access; nothing is readable yet.
-- ---------------------------------------------------------------------------
select pg_temp.become((select ca_uid from fx));
do $$
declare n int;
begin
  -- Direct table access is refused.
  begin
    insert into public.ca_relationships (ca_company_id, client_company_id)
    values ((select ca_co from fx), (select cl_co from fx));
    raise exception 'FAIL: direct insert allowed';
  exception when insufficient_privilege then raise notice 'ok: direct insert refused'; end;
  begin
    perform 1 from public.ca_relationships;
    raise exception 'FAIL: direct select allowed';
  exception when insufficient_privilege then raise notice 'ok: direct select refused'; end;
  begin
    update public.ca_relationships set status = 'accepted';
    raise exception 'FAIL: direct update allowed';
  exception when insufficient_privilege then raise notice 'ok: direct update refused'; end;
  begin
    delete from public.ca_relationships;
    raise exception 'FAIL: direct delete allowed';
  exception when insufficient_privilege then raise notice 'ok: direct delete refused'; end;

  perform public.request_ca_link(upper((select cl_email from fx)), 'Client C');
  if pg_temp.reads() <> array[0,0,0,0] then
    raise exception 'FAIL: pending link grants reads %', pg_temp.reads(); end if;
  raise notice 'ok: pending link grants no read';

  -- Same answer (no error, one more pending row with no client id) for an
  -- unknown email, the CA's own email and a second email of the same client.
  perform public.request_ca_link('nobody-' || gen_random_uuid() || '@example.test', 'Unknown');
  perform public.request_ca_link((select ca_email from fx), 'Own');
  perform public.request_ca_link((select vw_email from fx), 'Client C again');
  -- Repeating an email already requested adds nothing and does not error.
  perform public.request_ca_link((select cl_email from fx), 'Client C dup');

  select count(*) into n from public.list_ca_links();
  if n <> 4 then raise exception 'FAIL: expected 4 requests listed, got %', n; end if;
  if exists (select 1 from public.list_ca_links() where status <> 'pending' or client_company_id is not null) then
    raise exception 'FAIL: a pending request shows a status or client id that tells it apart'; end if;
  raise notice 'ok: unknown, own, same-company and duplicate requests look identical to the CA';
end $$;
reset role;

do $$ begin
  if (select count(*) from public.ca_relationships where client_company_id = (select cl_co from fx)) <> 1 then
    raise exception 'FAIL: expected exactly one real link to the client'; end if;
  if (select ca_display_name from public.ca_relationships where id = pg_temp.link('pending'))
     is distinct from (select name from public.companies where id = (select ca_co from fx)) then
    raise exception 'FAIL: ca_display_name is not the CA company name'; end if;
  if (select requested_by from public.ca_relationships where id = pg_temp.link('pending'))
     is distinct from (select ca_uid from fx) then
    raise exception 'FAIL: requested_by not recorded'; end if;
  insert into ids values ('first', pg_temp.link('pending'));
  raise notice 'ok: one real link, CA name snapshotted';
end $$;

-- ---------------------------------------------------------------------------
-- 2. Who may respond.
-- ---------------------------------------------------------------------------
select pg_temp.become((select vw_uid from fx));
do $$ begin
  begin
    perform public.respond_ca_link((select id from ids where k = 'first'), true);
    raise exception 'FAIL: a viewer accepted a CA link';
  exception when insufficient_privilege then raise notice 'ok: viewer cannot respond'; end;
  begin
    perform public.revoke_ca_link((select id from ids where k = 'first'));
    raise exception 'FAIL: a viewer revoked a CA link';
  exception when insufficient_privilege then raise notice 'ok: viewer cannot revoke'; end;
end $$;
reset role;

select pg_temp.become((select ex_uid from fx));
do $$ begin
  begin
    perform public.respond_ca_link((select id from ids where k = 'first'), true);
    raise exception 'FAIL: another company accepted the link';
  exception when no_data_found then raise notice 'ok: another company cannot respond'; end;
  if exists (select 1 from public.list_incoming_ca_links()) then
    raise exception 'FAIL: another company sees the request'; end if;
  if public.remove_ca_link((select id from ids where k = 'first')) <> 0 then
    raise exception 'FAIL: another company removed the link'; end if;
  raise notice 'ok: another company cannot see or remove it';
end $$;
reset role;

select pg_temp.become((select ca_uid from fx));
do $$ begin
  begin
    perform public.respond_ca_link((select id from ids where k = 'first'), true);
    raise exception 'FAIL: the CA accepted its own request';
  exception when no_data_found then raise notice 'ok: the CA cannot accept its own request'; end;
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- 3. The client owner accepts; the CA reads all past data.
-- ---------------------------------------------------------------------------
select pg_temp.become((select cl_uid from fx));
do $$
declare r record;
begin
  select * into strict r from public.list_incoming_ca_links();
  if r.status <> 'pending' or r.ca_display_name is null then
    raise exception 'FAIL: incoming request shown as % / %', r.status, r.ca_display_name; end if;
  perform public.respond_ca_link(r.id, true);
  raise notice 'ok: owner sees the request with the CA name and accepts';
end $$;
reset role;

select pg_temp.become((select ca_uid from fx));
do $$ begin
  if 0 = any(pg_temp.reads()) then
    raise exception 'FAIL: accepted link reads %', pg_temp.reads(); end if;
  if not exists (select 1 from public.list_ca_links()
                  where status = 'accepted' and client_company_id = (select cl_co from fx)) then
    raise exception 'FAIL: CA list does not show the accepted client'; end if;
  raise notice 'ok: accepted link reads company, past shipment, invoice and line';
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- 3b. Phase 6: old scope, wider scope, data-entry grant (D-02, D-04, D-15).
-- ---------------------------------------------------------------------------
-- Wider-scope rows and the never-shown tables, seeded for the client.
insert into public.igst_claims (company_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid)
select cl_co, 'SB-CHK', current_date, 100, 18 from fx;
insert into public.brc_firc_records (company_id, invoice_amount) select cl_co, 100 from fx;
insert into public.aa_licenses (company_id, license_no, issue_date, validity_date)
select cl_co, 'AA-CHK', current_date, current_date + 365 from fx;
insert into public.epcg_licenses (company_id, license_no, issue_date, validity_date, duty_saved, export_obligation)
select cl_co, 'EPCG-CHK', current_date, current_date + 365, 1, 6 from fx;
insert into public.checklist_progress (company_id, country_code, product) select cl_co, 'EU', 'steel' from fx;
insert into public.user_settings (company_id, selected_product, selected_countries)
select cl_co, 'steel', array['EU'] from fx
on conflict (company_id) do update set selected_product = 'steel', selected_countries = array['EU'];

create function pg_temp.wider() returns int[] language sql as $$
  select array[
    (select count(*)::int from public.igst_claims where company_id = (select cl_co from fx)),
    (select count(*)::int from public.brc_firc_records where company_id = (select cl_co from fx)),
    (select count(*)::int from public.aa_licenses where company_id = (select cl_co from fx)),
    (select count(*)::int from public.epcg_licenses where company_id = (select cl_co from fx)),
    (select count(*)::int from public.checklist_progress where company_id = (select cl_co from fx)),
    (select count(*)::int from public.ca_client_context((select cl_co from fx)))]
$$;
grant execute on function pg_temp.wider() to authenticated;

-- Refused with the unknown-link answer, for whoever is signed in.
create function pg_temp.refused(p_link uuid, p_who text) returns void language plpgsql as $$
begin
  begin
    perform public.approve_ca_scope(p_link);
    raise exception 'FAIL: % approved wider access', p_who;
  exception when no_data_found then
    if sqlerrm <> 'No access to change' then raise exception 'FAIL: % got %', p_who, sqlerrm; end if;
  end;
  begin
    perform public.set_ca_write(p_link, true);
    raise exception 'FAIL: % switched data entry on', p_who;
  exception when no_data_found then
    if sqlerrm <> 'No access to change' then raise exception 'FAIL: % got %', p_who, sqlerrm; end if;
  end;
end $$;
grant execute on function pg_temp.refused(uuid, text) to authenticated;

select pg_temp.become((select ca_uid from fx));
do $$
declare n int;
begin
  if pg_temp.wider() <> array[0,0,0,0,0,0] then
    raise exception 'FAIL: scope 1 reads wider data %', pg_temp.wider(); end if;
  perform pg_temp.refused((select id from ids where k = 'first'), 'the CA');
  perform pg_temp.refused(gen_random_uuid(), 'an unknown id');
  update public.companies set name = 'taken over' where id = (select cl_co from fx);
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: the CA updated the client company'; end if;
  raise notice 'ok: scope 1 sees nothing new; the CA cannot widen itself or edit the client';
end $$;
reset role;
select pg_temp.become((select vw_uid from fx));
select pg_temp.refused((select id from ids where k = 'first'), 'a client viewer');
reset role;
select pg_temp.become((select ex_uid from fx));
select pg_temp.refused((select id from ids where k = 'first'), 'an outsider');
reset role;

select pg_temp.become((select cl_uid from fx));
do $$ begin
  begin
    perform public.set_ca_write((select id from ids where k = 'first'), true);
    raise exception 'FAIL: data entry switched on for a scope-1 link';
  exception when no_data_found then raise notice 'ok: scope 1 cannot get data entry'; end;
  perform public.approve_ca_scope((select id from ids where k = 'first'));
  perform public.set_ca_write((select id from ids where k = 'first'), true);
end $$;
reset role;

select pg_temp.become((select ca_uid from fx));
do $$
declare t text; n int;
begin
  if pg_temp.wider() <> array[1,1,1,1,1,1] then
    raise exception 'FAIL: scope 2 reads %', pg_temp.wider(); end if;
  if not exists (select 1 from public.ca_writable_client_ids() x where x = (select cl_co from fx)) then
    raise exception 'FAIL: owner of the CA firm is not writable after the grant'; end if;
  foreach t in array array['buyers', 'products', 'bank_accounts', 'signatories', 'api_keys', 'audit_log', 'user_settings'] loop
    begin
      execute format('select count(*) from public.%I where company_id = $1', t) into n using (select cl_co from fx);
    exception when insufficient_privilege then n := 0; end;
    if n <> 0 then raise exception 'FAIL: CA reads % rows of %', n, t; end if;
  end loop;
  if exists (select 1 from pg_policies where schemaname = 'public'
              and tablename in ('buyers', 'products', 'bank_accounts', 'signatories', 'api_keys', 'audit_log', 'user_settings')
              and coalesce(qual, '') || coalesce(with_check, '') ~ 'ca_(accepted|full|writable)_client_ids') then
    raise exception 'FAIL: a CA policy exists on a never-shown table'; end if;
  raise notice 'ok: scope 2 reads the five areas; Masters and Settings stay closed';
end $$;
reset role;

-- A viewer of the CA firm is never writable (R12).
update public.user_profiles set role = 'viewer' where id = (select ca_uid from fx);
select pg_temp.become((select ca_uid from fx));
do $$ begin
  if exists (select 1 from public.ca_writable_client_ids()) then
    raise exception 'FAIL: a CA-firm viewer may enter data'; end if;
  raise notice 'ok: CA-firm viewer cannot enter data';
end $$;
reset role;
update public.user_profiles set role = 'owner' where id = (select ca_uid from fx);

-- ---------------------------------------------------------------------------
-- 4. Revoke; cool-down; reject; revoke a pending request; rate limit.
-- ---------------------------------------------------------------------------
select pg_temp.become((select cl_uid from fx));
select public.revoke_ca_link((select id from ids where k = 'first'));
do $$ begin
  if exists (select 1 from public.list_incoming_ca_links()) then
    raise exception 'FAIL: a revoked CA is still listed for the client'; end if;
end $$;
reset role;

select pg_temp.become((select ca_uid from fx));
do $$ begin
  if pg_temp.reads() <> array[0,0,0,0] then
    raise exception 'FAIL: revoked link reads %', pg_temp.reads(); end if;
  if pg_temp.wider() <> array[0,0,0,0,0,0] then
    raise exception 'FAIL: revoked link reads wider data %', pg_temp.wider(); end if;
  if exists (select 1 from public.list_ca_links() where can_write)
     or exists (select 1 from public.ca_writable_client_ids()) then
    raise exception 'FAIL: revoke left data entry on'; end if;
  if not exists (select 1 from public.list_ca_links() where status = 'revoked' and client_company_id is null) then
    raise exception 'FAIL: CA list does not show the link as revoked (without the client id)'; end if;
  if public.remove_ca_link((select id from ids where k = 'first')) <> 0 then
    raise exception 'FAIL: CA removed a revoked link during the cool-down'; end if;
  -- Asking again during the cool-down, by either email, reaches nobody.
  perform public.request_ca_link((select cl_email from fx), 'retry');
  perform public.request_ca_link((select vw_email from fx), 'retry 2');
  raise notice 'ok: revoked = no reads; no removal or new request during cool-down';
end $$;
reset role;

do $$ begin
  if pg_temp.link('pending') is not null then
    raise exception 'FAIL: a new request reached the client during the cool-down'; end if;
  if pg_temp.link('revoked') is null then
    raise exception 'FAIL: the revoked record is gone'; end if;
  -- The cool-down runs out.
  update public.ca_relationships set decided_at = now() - interval '31 days'
   where id = (select id from ids where k = 'first');
end $$;

select pg_temp.become((select ca_uid from fx));
select public.request_ca_link((select cl_email from fx), 'after cool-down');
reset role;
do $$ begin
  if pg_temp.link('pending') is null then
    raise exception 'FAIL: no new request after the cool-down'; end if;
  insert into ids values ('second', pg_temp.link('pending'));
end $$;

select pg_temp.become((select cl_uid from fx));
select public.respond_ca_link((select id from ids where k = 'second'), false);
reset role;
select pg_temp.become((select ca_uid from fx));
do $$ begin
  if pg_temp.reads() <> array[0,0,0,0] then
    raise exception 'FAIL: rejected link reads %', pg_temp.reads(); end if;
  perform public.request_ca_link((select cl_email from fx), 'retry after reject');
  raise notice 'ok: rejected = no reads';
end $$;
reset role;

do $$ begin
  if pg_temp.link('pending') is not null then
    raise exception 'FAIL: a new request reached the client during the reject cool-down'; end if;
  update public.ca_relationships set decided_at = now() - interval '31 days'
   where id = (select id from ids where k = 'second');
end $$;

-- After the cool-down the CA can remove the old record.
select pg_temp.become((select ca_uid from fx));
do $$ begin
  if public.remove_ca_link((select id from ids where k = 'second')) <> 1 then
    raise exception 'FAIL: CA could not remove a rejected link after the cool-down'; end if;
  raise notice 'ok: rejected link removable after the cool-down';
  perform public.request_ca_link((select cl_email from fx), 'third');
end $$;
reset role;
do $$ begin
  insert into ids values ('third', pg_temp.link('pending'));
  if (select id from ids where k = 'third') is null then
    raise exception 'FAIL: no new request after removal'; end if;
end $$;

-- The client owner can revoke a request that is still pending.
select pg_temp.become((select cl_uid from fx));
select public.revoke_ca_link((select id from ids where k = 'third'));
reset role;
do $$ begin
  if (select status from public.ca_relationships where id = (select id from ids where k = 'third')) <> 'revoked' then
    raise exception 'FAIL: pending request could not be revoked'; end if;
  raise notice 'ok: owner can revoke a pending request';
end $$;

-- A viewer of the CA company cannot request.
update public.user_profiles set role = 'viewer' where id = (select ca_uid from fx);
select pg_temp.become((select ca_uid from fx));
do $$ begin
  begin
    perform public.request_ca_link('x@example.test', null);
    raise exception 'FAIL: a viewer sent a CA request';
  exception when insufficient_privilege then raise notice 'ok: CA viewer cannot request'; end;
end $$;
reset role;
update public.user_profiles set role = 'owner' where id = (select ca_uid from fx);

-- Rate limit: 20 requests per CA company per day, then refused.
update public.rate_limits set count = 20
 where user_id = (select ca_uid from fx) and fn_name = 'request_ca_link' and window_date = current_date;
select pg_temp.become((select ca_uid from fx));
do $$ begin
  begin
    perform public.request_ca_link('y@example.test', null);
    raise exception 'FAIL: 21st request of the day accepted';
  exception when others then
    if sqlerrm not like 'Too many access requests today%' then raise; end if;
    raise notice 'ok: rate limit holds';
  end;
end $$;
reset role;

-- anon cannot call the request function at all.
set local role anon;
do $$ begin
  begin
    perform public.request_ca_link('z@example.test', null);
    raise exception 'FAIL: anon called request_ca_link';
  exception when insufficient_privilege then raise notice 'ok: anon refused'; end;
end $$;
reset role;

do $$ begin raise notice 'ALL CHECKS PASSED'; end $$;

rollback;
