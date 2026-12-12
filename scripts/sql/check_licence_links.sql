-- Check the licence-to-shipment link (Phase 8, plan 08-03, migration 20261212000002).
--
-- LOCAL stack only. Makes its own users, so it runs right after db reset:
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_licence_links.sql
-- One transaction, rolled back. "ALL CHECKS PASSED" only if every check held.
--
-- Users: o (owner), v (viewer in o's company), ca (CA firm owner), c (client of
-- ca, data entry granted), d (client of ca, no data entry), x (outsider).

begin;

update public.billing_settings set enforced = false;

create temp table fx on commit drop as
select k, gen_random_uuid() as uid, null::uuid as co,
       gen_random_uuid() as s1, gen_random_uuid() as s2,
       gen_random_uuid() as aa, gen_random_uuid() as ep
  from unnest(array['o', 'v', 'ca', 'c', 'd', 'x']) k;
grant select on fx to authenticated;

insert into auth.users (id, email) select uid, 'll-' || uid || '@example.test' from fx;
update fx set co = p.company_id from public.user_profiles p where p.id = fx.uid;
update public.user_profiles p set role = 'owner' from fx where p.id = fx.uid;
update public.user_profiles p set role = 'viewer', company_id = o.co
  from fx v, fx o where v.k = 'v' and o.k = 'o' and p.id = v.uid;
update fx set co = (select co from fx where k = 'o') where k = 'v';

create function pg_temp.co(p text) returns uuid language sql as 'select co from fx where k = p';
create function pg_temp.uid(p text) returns uuid language sql as 'select uid from fx where k = p';
create function pg_temp.s1(p text) returns uuid language sql as 'select s1 from fx where k = p';
create function pg_temp.s2(p text) returns uuid language sql as 'select s2 from fx where k = p';
create function pg_temp.aa(p text) returns uuid language sql as 'select aa from fx where k = p';
create function pg_temp.ep(p text) returns uuid language sql as 'select ep from fx where k = p';

-- ca is a CA firm; c may be written for, d may only be read.
insert into public.ca_relationships
  (ca_company_id, client_company_id, requested_email, requested_by, ca_display_name, status, scope_version, can_write, decided_at)
select pg_temp.co('ca'), pg_temp.co(k), 'll-' || k || '@example.test', pg_temp.uid('ca'), 'Firm', 'accepted', 2, k = 'c', now()
  from fx where k in ('c', 'd');

-- Two shipments (no shipping bill, so no auto rows) and one licence of each kind, per company.
insert into public.shipments (id, company_id, name, product, country, date, shipment_value, value_currency)
select s1, co, 'link-1', 'steel', 'EU', current_date, 1000, 'USD' from fx where k <> 'v';
insert into public.shipments (id, company_id, name, product, country, date)
select s2, co, 'link-2', 'steel', 'EU', current_date from fx where k <> 'v';
insert into public.aa_licenses (id, company_id, license_no, issue_date, validity_date)
select aa, co, 'AA-' || k, current_date, current_date + 100 from fx where k <> 'v';
insert into public.epcg_licenses (id, company_id, license_no, issue_date, validity_date, duty_saved, export_obligation)
select ep, co, 'EP-' || k, current_date, current_date + 100, 1, 6 from fx where k <> 'v';

create function pg_temp.become(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create function pg_temp.hits(q text) returns int language plpgsql as $$
declare n int;
begin execute q; get diagnostics n = row_count; return n; end $$;

create function pg_temp.refused(label text, q text, want text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if sqlstate <> want then raise exception 'FAIL: % raised % (%), expected %', label, sqlstate, sqlerrm, want; end if;
    return;
  end;
  raise exception 'FAIL: % was not refused', label;
end $$;

-- An AA link for a company's first shipment and its AA licence.
create function pg_temp.aa_link(co uuid, lic uuid, s uuid) returns text language sql as $$
  select format('insert into public.licence_shipments (company_id, aa_license_id, shipment_id) values (%L, %L, %L)', co, lic, s) $$;
create function pg_temp.ep_link(co uuid, lic uuid, s uuid) returns text language sql as $$
  select format('insert into public.licence_shipments (company_id, epcg_license_id, shipment_id) values (%L, %L, %L)', co, lic, s) $$;

-- ---------------------------------------------------------------------------
-- Shape: grants, policies
-- ---------------------------------------------------------------------------
do $$ begin
  if has_table_privilege('anon', 'public.licence_shipments', 'select') then
    raise exception 'FAIL: anon can read licence_shipments'; end if;
  if has_table_privilege('authenticated', 'public.licence_shipments', 'update') then
    raise exception 'FAIL: links can be updated; they are only ever added or removed'; end if;
  if not (has_table_privilege('authenticated', 'public.licence_shipments', 'select')
          and has_table_privilege('authenticated', 'public.licence_shipments', 'insert')
          and has_table_privilege('authenticated', 'public.licence_shipments', 'delete')) then
    raise exception 'FAIL: authenticated lacks select, insert or delete'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.licence_shipments'::regclass) then
    raise exception 'FAIL: RLS is off'; end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'licence_shipments' and cmd = 'ALL') then
    raise exception 'FAIL: a FOR ALL policy would block viewer reads'; end if;
  raise notice 'ok: shape';
end $$;

-- ---------------------------------------------------------------------------
-- The owner links, reads and unlinks; the CA reads; outsiders and viewers do not write
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  perform pg_temp.become('o');
  if pg_temp.hits(pg_temp.aa_link(pg_temp.co('o'), pg_temp.aa('o'), pg_temp.s1('o'))) <> 1 then
    raise exception 'FAIL: owner could not link an AA licence'; end if;
  if pg_temp.hits(pg_temp.ep_link(pg_temp.co('o'), pg_temp.ep('o'), pg_temp.s2('o'))) <> 1 then
    raise exception 'FAIL: owner could not link an EPCG licence'; end if;
  select count(*) into n from public.licence_shipments where company_id = pg_temp.co('o');
  if n <> 2 then raise exception 'FAIL: owner reads % links, wanted 2', n; end if;
  raise notice 'ok: owner links and reads';
end $$;
reset role;

-- The same insert as a viewer, as a stranger, and for a stranger's company.
do $$
declare n int;
begin
  perform pg_temp.become('v');
  select count(*) into n from public.licence_shipments;
  if n <> 2 then raise exception 'FAIL: viewer reads % links, wanted 2', n; end if;
  perform pg_temp.refused('viewer insert', pg_temp.aa_link(pg_temp.co('o'), pg_temp.aa('o'), pg_temp.s2('o')), '42501');
  if pg_temp.hits(format('delete from public.licence_shipments where company_id = %L', pg_temp.co('o'))) <> 0 then
    raise exception 'FAIL: viewer deleted a link'; end if;
  reset role;

  perform pg_temp.become('x');
  select count(*) into n from public.licence_shipments;
  if n <> 0 then raise exception 'FAIL: outsider reads % links, wanted 0', n; end if;
  perform pg_temp.refused('insert into another company',
    pg_temp.aa_link(pg_temp.co('o'), pg_temp.aa('o'), pg_temp.s2('o')), '42501');
  if pg_temp.hits(format('delete from public.licence_shipments where company_id = %L', pg_temp.co('o'))) <> 0 then
    raise exception 'FAIL: outsider deleted a link'; end if;
  reset role;
  raise notice 'ok: viewer and outsider';
end $$;

-- ---------------------------------------------------------------------------
-- A link never joins rows of different companies
-- ---------------------------------------------------------------------------
do $$ begin
  perform pg_temp.become('o');
  perform pg_temp.refused('other company licence',
    pg_temp.aa_link(pg_temp.co('o'), pg_temp.aa('x'), pg_temp.s2('o')), '23514');
  perform pg_temp.refused('other company epcg licence',
    pg_temp.ep_link(pg_temp.co('o'), pg_temp.ep('x'), pg_temp.s2('o')), '23514');
  perform pg_temp.refused('other company shipment',
    pg_temp.aa_link(pg_temp.co('o'), pg_temp.aa('o'), pg_temp.s1('x')), '23514');
  reset role;
  -- Even the database owner (no RLS) cannot slip one in.
  perform pg_temp.refused('guard without RLS',
    pg_temp.aa_link(pg_temp.co('x'), pg_temp.aa('o'), pg_temp.s2('x')), '23514');
  raise notice 'ok: company guard';
end $$;

-- ---------------------------------------------------------------------------
-- Shape of a link: one licence, one licence per shipment
-- ---------------------------------------------------------------------------
do $$ begin
  perform pg_temp.refused('no licence',
    format('insert into public.licence_shipments (company_id, shipment_id) values (%L, %L)', pg_temp.co('x'), pg_temp.s1('x')), '23514');
  perform pg_temp.refused('two licences',
    format('insert into public.licence_shipments (company_id, aa_license_id, epcg_license_id, shipment_id) values (%L, %L, %L, %L)',
           pg_temp.co('x'), pg_temp.aa('x'), pg_temp.ep('x'), pg_temp.s1('x')), '23514');
  -- o's first shipment is already on its AA licence: not on its EPCG licence as well.
  perform pg_temp.refused('second licence for one shipment',
    pg_temp.ep_link(pg_temp.co('o'), pg_temp.ep('o'), pg_temp.s1('o')), '23505');
  perform pg_temp.refused('same link twice',
    pg_temp.aa_link(pg_temp.co('o'), pg_temp.aa('o'), pg_temp.s1('o')), '23505');
  raise notice 'ok: one licence per shipment';
end $$;

-- ---------------------------------------------------------------------------
-- CA: reads both clients, writes only where the client granted it, never deletes
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  insert into public.licence_shipments (company_id, aa_license_id, shipment_id)
  select pg_temp.co(k), pg_temp.aa(k), pg_temp.s1(k) from fx where k in ('d', 'x');

  perform pg_temp.become('ca');
  select count(*) into n from public.licence_shipments where company_id = pg_temp.co('d');
  if n <> 1 then raise exception 'FAIL: CA cannot read a client link'; end if;
  select count(*) into n from public.licence_shipments where company_id in (pg_temp.co('x'), pg_temp.co('o'));
  if n <> 0 then raise exception 'FAIL: CA reads a stranger link'; end if;

  if pg_temp.hits(pg_temp.aa_link(pg_temp.co('c'), pg_temp.aa('c'), pg_temp.s1('c'))) <> 1 then
    raise exception 'FAIL: CA with data entry could not link'; end if;
  perform pg_temp.refused('CA without data entry', pg_temp.aa_link(pg_temp.co('d'), pg_temp.aa('d'), pg_temp.s2('d')), '42501');
  perform pg_temp.refused('CA into a stranger', pg_temp.aa_link(pg_temp.co('x'), pg_temp.aa('x'), pg_temp.s2('x')), '42501');
  perform pg_temp.refused('CA cross-company link',
    pg_temp.aa_link(pg_temp.co('c'), pg_temp.aa('d'), pg_temp.s2('c')), '23514');
  if pg_temp.hits(format('delete from public.licence_shipments where company_id = %L', pg_temp.co('c'))) <> 0 then
    raise exception 'FAIL: CA deleted a client link'; end if;
  reset role;
  raise notice 'ok: CA rules';
end $$;

-- ---------------------------------------------------------------------------
-- Billing lock: no new link while the account is locked; unlinking stays open
-- ---------------------------------------------------------------------------
do $$ begin
  update public.billing_settings set enforced = true;
  perform pg_temp.become('o');
  perform pg_temp.refused('locked account link', pg_temp.aa_link(pg_temp.co('o'), pg_temp.aa('o'), pg_temp.s2('o')), '42501');
  -- s2 of o is on its EPCG licence, so this delete is unlinking while locked.
  if pg_temp.hits(format('delete from public.licence_shipments where shipment_id = %L', pg_temp.s2('o'))) <> 1 then
    raise exception 'FAIL: a locked account could not unlink'; end if;
  reset role;
  update public.billing_settings set enforced = false;
  raise notice 'ok: billing lock';
end $$;

-- ---------------------------------------------------------------------------
-- Deleting a licence or a shipment removes its links
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  delete from public.aa_licenses where id = pg_temp.aa('o');
  select count(*) into n from public.licence_shipments where shipment_id = pg_temp.s1('o');
  if n <> 0 then raise exception 'FAIL: deleting the licence left its link'; end if;
  delete from public.shipments where id = pg_temp.s1('d');
  select count(*) into n from public.licence_shipments where company_id = pg_temp.co('d');
  if n <> 0 then raise exception 'FAIL: deleting the shipment left its link'; end if;
  raise notice 'ok: cascades';
end $$;

select 'ALL CHECKS PASSED' as result;
rollback;
