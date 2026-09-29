-- Check that ca_relationships is contained (Run 3b).
-- A signed-in user must NOT be able to create or repoint a CA link
-- (INSERT/UPDATE); a CA must still see and remove its own links, and the
-- CA read policies on companies/shipments/invoices must still apply.
--
-- Run against a LOCAL stack only (it needs two companies with a user each):
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_ca_relationships_contained.sql
-- Everything runs in one transaction and is rolled back. Each failed check
-- raises; "ALL CHECKS PASSED" is printed only if every check held.

begin;

-- Privileges: no INSERT/UPDATE for API roles; SELECT/DELETE kept for CAs.
do $$
begin
  if has_table_privilege('authenticated', 'public.ca_relationships', 'INSERT') then
    raise exception 'FAIL: authenticated can INSERT ca_relationships'; end if;
  if has_table_privilege('authenticated', 'public.ca_relationships', 'UPDATE') then
    raise exception 'FAIL: authenticated can UPDATE ca_relationships'; end if;
  if has_table_privilege('anon', 'public.ca_relationships', 'INSERT') then
    raise exception 'FAIL: anon can INSERT ca_relationships'; end if;
  if has_table_privilege('anon', 'public.ca_relationships', 'UPDATE') then
    raise exception 'FAIL: anon can UPDATE ca_relationships'; end if;
  if not has_table_privilege('authenticated', 'public.ca_relationships', 'SELECT') then
    raise exception 'FAIL: authenticated lost SELECT on ca_relationships'; end if;
  if not has_table_privilege('authenticated', 'public.ca_relationships', 'DELETE') then
    raise exception 'FAIL: authenticated lost DELETE on ca_relationships'; end if;
  raise notice 'ok: privileges';
end $$;

-- Fixture: an actor (the "CA") and a client from another company. One link
-- is inserted as the table owner, standing in for a link that exists today.
create temp table fx on commit drop as
select a.id as actor_uid, a.company_id as actor_co, c.company_id as client_co
  from public.user_profiles a
  join public.user_profiles c on c.company_id <> a.company_id
 limit 1;
grant select on fx to authenticated;

do $$ begin
  if not exists (select 1 from fx) then raise exception 'FAIL: need two companies with a user each'; end if;
end $$;

insert into public.ca_relationships (ca_company_id, client_company_id, client_label)
select actor_co, client_co, 'check fixture' from fx
on conflict (ca_company_id, client_company_id) do nothing;

select set_config('request.jwt.claims',
  json_build_object('sub', (select actor_uid from fx), 'role', 'authenticated')::text, true);
set local role authenticated;

-- Behaviour as the signed-in actor.
do $$
declare v_client uuid := (select client_co from fx);
        v_actor  uuid := (select actor_co from fx);
begin
  begin
    insert into public.ca_relationships (ca_company_id, client_company_id)
    values (v_actor, gen_random_uuid());
    raise exception 'FAIL: signed-in user inserted a CA link';
  exception when insufficient_privilege then raise notice 'ok: insert refused';
  end;

  begin
    update public.ca_relationships set client_company_id = gen_random_uuid()
     where ca_company_id = v_actor;
    raise exception 'FAIL: signed-in user repointed a CA link';
  exception when insufficient_privilege then raise notice 'ok: update refused';
  end;

  if not exists (select 1 from public.ca_relationships where client_company_id = v_client) then
    raise exception 'FAIL: CA cannot see its own existing link'; end if;
  raise notice 'ok: CA sees its own link';

  -- The existing CA read policies still apply to an existing link.
  if not exists (select 1 from public.companies where id = v_client) then
    raise exception 'FAIL: ca_can_read_client_companies no longer applies'; end if;
  raise notice 'ok: CA still reads the client company row';

  delete from public.ca_relationships where client_company_id = v_client;
  if exists (select 1 from public.ca_relationships where client_company_id = v_client) then
    raise exception 'FAIL: CA could not delete its own link'; end if;
  raise notice 'ok: CA can remove its own link';
end $$;

reset role;

-- The CA read policies are still defined as before (names and targets).
do $$
begin
  if (select count(*) from pg_policies where schemaname = 'public' and policyname in
        ('ca_can_manage_own_relationships', 'ca_can_read_client_companies',
         'ca_can_read_client_shipments', 'invoices_ca_read', 'invoice_lines_ca_read')) <> 5 then
    raise exception 'FAIL: a CA policy is missing'; end if;
  raise notice 'ok: CA policies present';
  raise notice 'ALL CHECKS PASSED';
end $$;

rollback;
