-- Check viewer read-only (Phase 7, plan 07-08, migration 20261208000006).
--
-- LOCAL stack only. Makes its own users, so it runs right after db reset:
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_viewer_role.sql
-- One transaction, rolled back. "ALL CHECKS PASSED" only if every check held.

begin;

create temp table fx on commit drop as
select k, gen_random_uuid() as uid, null::uuid as co from unnest(array['owner', 'admin', 'viewer']) k;
grant select on fx to authenticated;
insert into auth.users (id, email) select uid, 'vw-' || uid || '@example.test' from fx;
update fx set co = (select p.company_id from public.user_profiles p, fx o where o.k = 'owner' and p.id = o.uid);
update public.user_profiles p set company_id = fx.co, role = fx.k from fx where p.id = fx.uid;

-- One row in every table a signed-in user can write.
do $$
declare c uuid := (select co from fx limit 1); s uuid; i uuid; a uuid;
begin
  insert into public.shipments (company_id, name, product, country, date)
  values (c, 'v', 'steel', 'EU', current_date) returning id into s;
  insert into public.invoices (company_id) values (c) returning id into i;
  insert into public.invoice_line_items (invoice_id, company_id, line_no, description, hs_code, quantity, uom, unit_price)
  values (i, c, 1, 'd', '7208', 1, 'KGS', 1);
  insert into public.buyers (company_id, name, country) values (c, 'b', 'DE');
  insert into public.products (company_id, description, hs_code, uom) values (c, 'p', '7208', 'KGS');
  insert into public.bank_accounts (company_id, bank_name, account_number) values (c, 'b', '1');
  insert into public.signatories (company_id, name) values (c, 's');
  insert into public.igst_claims (company_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid)
  values (c, '1', current_date, 100, 18);
  insert into public.brc_firc_records (company_id, invoice_amount) values (c, 100);
  insert into public.aa_licenses (company_id, license_no, issue_date, validity_date)
  values (c, 'A', current_date, current_date) returning id into a;
  insert into public.licence_shipments (company_id, aa_license_id, shipment_id) values (c, a, s);
  insert into public.epcg_licenses (company_id, license_no, issue_date, validity_date, duty_saved, export_obligation)
  values (c, 'E', current_date, current_date, 1, 6);
  insert into public.checklist_progress (company_id, shipment_id, country_code, product) values (c, s, 'EU', 'steel');
  insert into public.compliance_gates (company_id, shipment_id) values (c, s);
  insert into public.api_keys (company_id, key_hash, name) values (c, 'h-' || c, 'k');
  insert into public.audit_log (company_id, action) values (c, 'seed');
  insert into public.whatsapp_alert_log (company_id, alert_key, phone_to) values (c, 'a', '1');
end $$;

create function pg_temp.co() returns uuid language sql as 'select co from fx limit 1';
create function pg_temp.become(p text) returns void language plpgsql as $$
declare v uuid := (select uid from fx where k = p);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Every public table where authenticated holds a write, with the commands.
create temp view writable as
select c.oid, c.relname::text as t, x.cmd
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 cross join unnest(array['INSERT', 'UPDATE', 'DELETE']) x(cmd)
 where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
   and (has_table_privilege('authenticated', c.oid, x.cmd)
        or (x.cmd <> 'DELETE' and has_any_column_privilege('authenticated', c.oid, x.cmd)));

-- Catalogue: each granted command has a restrictive can_write policy.
do $$
declare gaps text;
begin
  select string_agg(w.t || ' ' || w.cmd, ', ' order by w.t) into gaps
    from writable w
   where not exists (
     select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = w.t and p.cmd = w.cmd
        and p.permissive = 'RESTRICTIVE' and p.roles = '{authenticated}'
        and coalesce(p.qual, '') || coalesce(p.with_check, '') like '%can_write%');
  if gaps is not null then raise exception 'FAIL: no role policy for %', gaps; end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd = 'ALL'
              and coalesce(qual, '') like '%can_write%') then
    raise exception 'FAIL: a FOR ALL role policy would block viewer reads'; end if;
  if has_table_privilege('authenticated', 'public.rate_limits', 'INSERT,UPDATE,DELETE') then
    raise exception 'FAIL: rate_limits is writable again'; end if;
  raise notice 'ok: catalogue';
end $$;

-- Definer audit: every definer function that writes and a user can call.
-- A new one must be added here after its role check is read.
do $$
declare
  known text[] := array['add_item_comment', 'approve_ca_scope', 'ca_create_client_shipment', 'ca_set_rodtep_claim', 'ca_set_shipment_stage',
    'ca_sign_off', 'remove_ca_link', 'request_ca_link', 'respond_ca_link', 'revoke_ca_link', 'set_ca_write',
    'create_invite', 'revoke_invite', 'accept_invite', 'set_member_role', 'remove_member'];
  -- accept_invite is the one writer a viewer may call: the invite is the permission.
  -- handle_new_user is a sign-up trigger and cannot be called.
  bad text;
begin
  select string_agg(p.proname, ', ') into bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype
     and p.prosrc ~* '(insert into|update |delete from)'
     and has_function_privilege('authenticated', p.oid, 'execute')
     and (p.proname <> all (known)
          or (p.proname <> 'accept_invite' and p.prosrc !~* '(\mrole\M|ca_writable_client_ids|can_write)'));
  if bad is not null then raise exception 'FAIL: definer writer without a confirmed role check: %', bad; end if;
  raise notice 'ok: definer audit';
end $$;

-- Behaviour, table by table. The insert is a copy of the seeded row.
do $$
declare w record; cols text; ins text; upd text; r jsonb; n int; before jsonb; who text; key text;
begin
  for w in select oid, t, array_agg(cmd) as cmds from writable group by oid, t order by t loop
    key := case when w.t = 'companies' then 'id' else 'company_id' end;
    select string_agg(quote_ident(attname), ', ') into cols from pg_attribute
     where attrelid = w.oid and attnum > 0 and not attisdropped and attgenerated = '' and attidentity <> 'a';
    execute format('select to_jsonb(x) from public.%I x where %I = $1 limit 1', w.t, key) into before using pg_temp.co();
    if before is null then raise exception 'FAIL: % has no seed row; add one to this script', w.t; end if;
    upd := format('update public.%I set %I = %I where %I = %L', w.t,
                  case when w.t = 'companies' then 'name' else key end,
                  case when w.t = 'companies' then 'name' else key end, key, pg_temp.co());
    r := case when before ? 'id' then before || jsonb_build_object('id', gen_random_uuid()) else before end;
    ins := format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, %L::jsonb)',
                  w.t, cols, cols, w.t, r);

    perform pg_temp.become('viewer');
    execute format('select count(*) from public.%I where %I = $1', w.t, key) into n using pg_temp.co();
    if n < 1 then raise exception 'FAIL: viewer cannot read %', w.t; end if;
    if 'INSERT' = any (w.cmds) then
      begin
        execute ins;
        raise exception 'FAIL: viewer inserted into %', w.t;
      exception when insufficient_privilege then null;
      end;
    end if;
    if 'UPDATE' = any (w.cmds) then
      execute upd; get diagnostics n = row_count;
      if n <> 0 then raise exception 'FAIL: viewer updated %', w.t; end if;
    end if;
    if 'DELETE' = any (w.cmds) then
      execute format('delete from public.%I where %I = %L', w.t, key, pg_temp.co()); get diagnostics n = row_count;
      if n <> 0 then raise exception 'FAIL: viewer deleted from %', w.t; end if;
    end if;
    reset role;

    -- Owner and admin keep every command; undone by raising at the end.
    foreach who in array array['owner', 'admin'] loop
      begin
        perform pg_temp.become(who);
        if 'UPDATE' = any (w.cmds) then
          execute upd; get diagnostics n = row_count;
          if n < 1 then raise exception 'FAIL: % cannot update %', who, w.t; end if;
        end if;
        if 'DELETE' = any (w.cmds) then
          execute format('delete from public.%I where %I = %L', w.t, key, pg_temp.co()); get diagnostics n = row_count;
          if n < 1 then raise exception 'FAIL: % cannot delete from %', who, w.t; end if;
          if 'INSERT' = any (w.cmds) then execute ins; end if;
        elsif 'INSERT' = any (w.cmds) and w.t <> 'user_settings' then
          execute ins;
        end if;
        raise exception 'undo' using errcode = 'P0099';
      exception when sqlstate 'P0099' then null;
      end;
      reset role;
    end loop;
  end loop;
  raise notice 'ok: viewer, owner and admin on every writable table';
end $$;

select 'ALL CHECKS PASSED' as result;
rollback;
