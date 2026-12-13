-- Check the Phase 9 stage columns (migration 20261213000001): column checks,
-- shipment_stage_guard, ca_set_shipment_stage and the change log.
--
-- LOCAL stack only. Makes its own users, so it runs right after db reset:
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_stage_data.sql
-- One transaction, rolled back. "ALL CHECKS PASSED" only if every check held.

begin;

-- Users: AO (CA owner), AV (CA viewer), C (client with data entry), D (client without).
create temp table fx on commit drop as
select k, gen_random_uuid() as uid, null::uuid as co, gen_random_uuid() as ship
  from unnest(array['ao', 'av', 'c', 'd']) k;
grant select on fx to authenticated;

insert into auth.users (id, email) select uid, 'stg-' || uid || '@example.test' from fx;
update fx set co = p.company_id from public.user_profiles p where p.id = fx.uid;
update public.user_profiles p set role = 'owner' from fx where p.id = fx.uid;
update public.user_profiles p set role = 'viewer', company_id = a.co
  from fx v, fx a where v.k = 'av' and a.k = 'ao' and p.id = v.uid;
update fx set co = (select co from fx where k = 'ao') where k = 'av';

create function pg_temp.co(p text) returns uuid language sql as 'select co from fx where k = p';
create function pg_temp.uid(p text) returns uuid language sql as 'select uid from fx where k = p';
create function pg_temp.ship(p text) returns uuid language sql as 'select ship from fx where k = p';

insert into public.ca_relationships
  (ca_company_id, client_company_id, requested_email, requested_by, ca_display_name, status, scope_version, can_write, decided_at)
select pg_temp.co('ao'), pg_temp.co(k), 'stg-' || k || '@example.test', pg_temp.uid('ao'), 'Firm A', 'accepted', 2, k = 'c', now()
  from fx where k in ('c', 'd');

-- One billed shipment each for C and D.
insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no)
select ship, co, 'stage-check', 'steel', 'EU', current_date - 30, 'SB-' || k from fx where k in ('c', 'd');

create function pg_temp.become(p text) returns void language plpgsql as $$
declare v uuid := pg_temp.uid(p);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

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

-- A fresh shipment of C with a shipping bill and, when asked, a realised BRC.
create function pg_temp.fresh(p_sb boolean, p_realised boolean, p_value numeric default null, p_cur text default 'INR')
returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no, shipment_value, value_currency)
  values (v, pg_temp.co('c'), 'fresh', 'steel', 'EU', current_date - 30,
          case when p_sb then 'SB-' || v end, p_value, p_cur);
  if p_realised then
    update public.brc_firc_records set status = 'realized' where shipment_id = v;
    if not found then
      insert into public.brc_firc_records (company_id, shipment_id, status) values (pg_temp.co('c'), v, 'realized');
    end if;
  end if;
  return v;
end $$;

create function pg_temp.close_sql(v uuid, how text) returns text language sql as $$
  select format('update public.shipments set edpms_closed_on = current_date, edpms_closed_how = %L where id = %L', how, v) $$;

-- ---------------------------------------------------------------------------
-- Column checks
-- ---------------------------------------------------------------------------
do $$
declare s uuid := pg_temp.fresh(true, true, 100);
begin
  perform pg_temp.refused('empty egm_no', format('update public.shipments set egm_no = '''' where id = %L', s), '23514');
  perform pg_temp.refused('long egm_no', format('update public.shipments set egm_no = repeat(''x'', 41) where id = %L', s), '23514');
  perform pg_temp.refused('bad how', pg_temp.close_sql(s, 'other'), '23514');
  perform pg_temp.refused('date without how', format('update public.shipments set edpms_closed_on = current_date where id = %L', s), '23514');
  perform pg_temp.refused('how without date', format('update public.shipments set edpms_closed_how = ''bank_marked_off'' where id = %L', s), '23514');
  perform pg_temp.refused('ref without closure', format('update public.shipments set edpms_closure_ref = ''r'' where id = %L', s), '23514');
  perform pg_temp.refused('long ref', format('update public.shipments set edpms_closed_on = current_date, edpms_closed_how = ''bank_marked_off'', edpms_closure_ref = repeat(''x'', 201) where id = %L', s), '23514');
  perform pg_temp.refused('zero sb_value_inr', format('update public.shipments set sb_value_inr = 0 where id = %L', s), '23514');
  raise notice 'ok: column checks';
end $$;

-- ---------------------------------------------------------------------------
-- Guard: LEO and closure rules, for every writer
-- ---------------------------------------------------------------------------
do $$
declare s uuid;
begin
  s := pg_temp.fresh(false, false);
  perform pg_temp.refused('LEO without SB', format('update public.shipments set leo_date = current_date where id = %L', s), '23514');
  perform pg_temp.refused('closure without SB', pg_temp.close_sql(s, 'bank_marked_off'), '23514');
  s := pg_temp.fresh(false, true);
  perform pg_temp.refused('closure without SB but realised', pg_temp.close_sql(s, 'bank_marked_off'), '23514');
  s := pg_temp.fresh(true, false);
  perform pg_temp.refused('closure without realised BRC', pg_temp.close_sql(s, 'bank_marked_off'), '23514');

  s := pg_temp.fresh(true, true, 100);
  execute pg_temp.close_sql(s, 'bank_marked_off');
  update public.shipments set notes = 'unrelated' where id = s;
  update public.shipments set edpms_closed_on = null, edpms_closed_how = null where id = s;

  s := pg_temp.fresh(true, true, 1000000);
  execute pg_temp.close_sql(s, 'exporter_declaration');
  s := pg_temp.fresh(true, true, 1000000.01);
  perform pg_temp.refused('declaration over the limit', pg_temp.close_sql(s, 'exporter_declaration'), '23514');
  s := pg_temp.fresh(true, true, 500, 'USD');
  perform pg_temp.refused('USD without rupee value', pg_temp.close_sql(s, 'exporter_declaration'), '23514');
  update public.shipments set sb_value_inr = 999999 where id = s;
  execute pg_temp.close_sql(s, 'exporter_declaration');
  perform pg_temp.refused('rupee value raised after declaration closure',
    format('update public.shipments set sb_value_inr = 2000000 where id = %L', s), '23514');
  s := pg_temp.fresh(true, true, 5000000);
  execute pg_temp.close_sql(s, 'bank_marked_off');
  raise notice 'ok: guard';
end $$;

-- ---------------------------------------------------------------------------
-- ca_set_shipment_stage and the log
-- ---------------------------------------------------------------------------
create function pg_temp.ca_sql(ids uuid[], fields jsonb) returns text language sql as $$
  select format('select public.ca_set_shipment_stage(%L::uuid[], %L::jsonb)', ids, fields) $$;
create temp table ids on commit drop as select pg_temp.ship('c') as c, pg_temp.ship('d') as d;
grant select on ids to authenticated;

do $$
declare c uuid; d uuid; n int; l record;
  leo jsonb := jsonb_build_object('leo_date', current_date - 5);
begin
  select ids.c, ids.d into c, d from ids;
  delete from public.ca_change_log;

  perform pg_temp.become('ao');
  perform pg_temp.refused('CA without grant', pg_temp.ca_sql(array[d], leo), 'P0002');
  perform pg_temp.refused('shipping bill key', pg_temp.ca_sql(array[c], '{"shipping_bill_no": "X"}'), '22023');
  perform pg_temp.refused('rate without leo_date', pg_temp.ca_sql(array[c], '{"rodtep_rate": 0.01}'), '22023');
  perform pg_temp.refused('rate on two ids', pg_temp.ca_sql(array[c, d], leo || '{"rodtep_rate": 0.01}'), '22023');
  perform pg_temp.refused('mixed ids', pg_temp.ca_sql(array[c, d], leo), 'P0002');
  perform pg_temp.refused('201 ids', pg_temp.ca_sql(array_fill(c, array[201]), leo), '22023');
  perform pg_temp.become('av');
  perform pg_temp.refused('firm viewer', pg_temp.ca_sql(array[c], leo), 'P0002');
  execute 'reset role';
  select count(*) into n from public.shipments where id in (c, d) and leo_date is not null;
  if n <> 0 then raise exception 'FAIL: a refused call changed % rows', n; end if;
  select count(*) into n from public.ca_change_log;
  if n <> 0 then raise exception 'FAIL: a refused call logged % rows', n; end if;

  perform pg_temp.become('ao');
  perform public.ca_set_shipment_stage(array[c], leo || '{"rodtep_rate": 0.0100, "rodtep_match_type": "exact"}');
  execute 'reset role';
  select count(*) into n from public.shipments where id = c and leo_date = current_date - 5 and rodtep_rate = 0.01;
  if n <> 1 then raise exception 'FAIL: granted CA call did not save'; end if;
  select count(*) into n from public.ca_change_log where row_id = c;
  if n <> 1 then raise exception 'FAIL: expected one log row, got %', n; end if;
  select * into l from public.ca_change_log where row_id = c;
  if l.new->>'leo_date' is distinct from (current_date - 5)::text then raise exception 'FAIL: log misses leo_date'; end if;

  -- An absent key leaves its column alone.
  perform pg_temp.become('ao');
  perform public.ca_set_shipment_stage(array[c], '{"egm_no": "E1"}');
  execute 'reset role';
  select count(*) into n from public.shipments where id = c and leo_date = current_date - 5 and egm_no = 'E1';
  if n <> 1 then raise exception 'FAIL: an absent key was overwritten'; end if;

  -- An exporter's own update logs nothing.
  delete from public.ca_change_log;
  perform pg_temp.become('c');
  update public.shipments set egm_date = current_date where id = c;
  execute 'reset role';
  select count(*) into n from public.ca_change_log;
  if n <> 0 then raise exception 'FAIL: exporter update was logged'; end if;
  raise notice 'ok: CA function and log';
end $$;

do $$ begin
  if has_function_privilege('anon', 'public.ca_set_shipment_stage(uuid[], jsonb)', 'execute') then
    raise exception 'FAIL: anon can execute ca_set_shipment_stage'; end if;
  raise notice 'ALL CHECKS PASSED';
end $$;

rollback;
