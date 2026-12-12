-- Check collect-once rows (Phase 8, plan 08-01, migration 20261212000001):
-- a saved shipping bill number creates one IGST row and one BRC row, from any
-- write path; the backfill is idempotent; the CA path is not logged as CA
-- entries; the billing lock still holds; invoice and buyer links cannot cross
-- companies or shipments.
--
-- LOCAL stack only. Makes its own users, so it runs right after db reset:
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_collect_once.sql
-- One transaction, rolled back. "ALL CHECKS PASSED" only if every check held.

begin;
update public.billing_settings set enforced = false;

-- Two companies, A and B, each with an owner.
create temp table fx on commit drop as
select k, gen_random_uuid() as uid, null::uuid as co
  from unnest(array['a', 'b', 'ao', 'c', 'v']) k;
grant select on fx to authenticated;
insert into auth.users (id, email) select uid, 'co1-' || uid || '@example.test' from fx;
update fx set co = p.company_id from public.user_profiles p where p.id = fx.uid;
update public.user_profiles p set role = 'owner' from fx where p.id = fx.uid;
-- v is a viewer in company A.
update public.user_profiles p set company_id = a.co, role = 'viewer'
  from fx v, fx a where v.k = 'v' and a.k = 'a' and p.id = v.uid;
update fx set co = (select co from fx where k = 'a') where k = 'v';
update public.companies set name = 'Firm CA' where id = (select co from fx where k = 'ao');
-- ao is a CA with full access and data entry to client c.
insert into public.ca_relationships
  (ca_company_id, client_company_id, requested_email, requested_by, ca_display_name, status, scope_version, can_write, decided_at)
select ao.co, c.co, 'co1-c@example.test', ao.uid, 'Firm CA', 'accepted', 2, true, now()
  from fx ao, fx c where ao.k = 'ao' and c.k = 'c';

create temp table sh on commit drop as
select k, gen_random_uuid() as id
  from unnest(array['s1', 'nb', 's3', 's4', 'sa', 'sb', 'blank', 'hb', 'bf1', 'bf2', 'bf3', 'bf4', 'nobill',
                    'lk', 'iv']) k;
grant select on sh to authenticated;

create function pg_temp.co(p text) returns uuid language sql as 'select co from fx where k = p';
create function pg_temp.sh(p text) returns uuid language sql as 'select id from sh where k = p';
create function pg_temp.eq(got anyelement, want anyelement, label text) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAIL: % got %, wanted %', label, got, want; end if;
end $$;
create function pg_temp.igst_for(p uuid) returns int language sql as
  'select count(*)::int from public.igst_claims where shipment_id = p';
create function pg_temp.auto_igst_for(p uuid) returns int language sql as
  'select count(*)::int from public.igst_claims where shipment_id = p and auto_created';
create function pg_temp.brc_for(p uuid) returns int language sql as
  'select count(*)::int from public.brc_firc_records where shipment_id = p';
create function pg_temp.auto_brc_for(p uuid) returns int language sql as
  'select count(*)::int from public.brc_firc_records where shipment_id = p and auto_created';
create function pg_temp.become(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select uid from fx where k = p), 'role', 'authenticated')::text, true);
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

-- ---------------------------------------------------------------------------
-- IGST row on insert: one row, nothing invented.
-- ---------------------------------------------------------------------------
do $$
declare r public.igst_claims;
begin
  insert into public.shipments (id, company_id, name, product, country, date, hs_code, shipment_value, value_currency, shipping_bill_no)
  values (pg_temp.sh('s1'), pg_temp.co('a'), 'one', 'steel', 'EU', date '2026-11-10', '7208', 5000, 'EUR', ' sb 100 ');
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('s1')), 1, 'one IGST row for a billed insert');
  select * into r from public.igst_claims where shipment_id = pg_temp.sh('s1');
  perform pg_temp.eq(r.auto_created, true, 'auto_created');
  perform pg_temp.eq(r.company_id, pg_temp.co('a'), 'row company is the shipment company');
  perform pg_temp.eq(r.shipping_bill_no, ' sb 100 ', 'bill number as typed');
  perform pg_temp.eq(r.shipping_bill_date, date '2026-11-10', 'bill date is the shipment date (A1)');
  perform pg_temp.eq(r.hs_code, '7208', 'hs code');
  perform pg_temp.eq(r.invoice_value is null, true, 'no invoice value invented');
  perform pg_temp.eq(r.igst_paid is null, true, 'no igst paid invented');
  perform pg_temp.eq(r.arn_no is null, true, 'no ARN invented');
  perform pg_temp.eq(r.refund_amount is null, true, 'no refund amount invented');
  raise notice 'ok: IGST row on insert';
end $$;

-- No bill, no row; a later bill creates one. A blank bill counts as none.
do $$
begin
  insert into public.shipments (id, company_id, name, product, country, date)
  values (pg_temp.sh('nb'), pg_temp.co('a'), 'no bill', 'steel', 'EU', current_date);
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('nb')), 0, 'no bill, no row');
  update public.shipments set shipping_bill_no = 'SB-200' where id = pg_temp.sh('nb');
  perform pg_temp.eq(pg_temp.auto_igst_for(pg_temp.sh('nb')), 1, 'setting the bill creates the row');

  insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no)
  values (pg_temp.sh('blank'), pg_temp.co('a'), 'blank bill', 'steel', 'EU', current_date, '   ');
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('blank')), 0, 'a blank bill creates nothing');
  raise notice 'ok: bill set later, blank bill';
end $$;

-- An unrelated edit creates nothing. After the user deletes the auto row it
-- stays deleted, also when the same bill number is saved again.
do $$
begin
  insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no)
  values (pg_temp.sh('s3'), pg_temp.co('a'), 'three', 'steel', 'EU', current_date, 'SB-300');
  perform pg_temp.eq(pg_temp.auto_igst_for(pg_temp.sh('s3')), 1, 'row exists before the user deletes it');
  delete from public.igst_claims where shipment_id = pg_temp.sh('s3');
  update public.shipments set name = 'three b', status = 'preparing', shipment_value = 10 where id = pg_temp.sh('s3');
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('s3')), 0, 'unrelated edit after delete creates nothing');
  update public.shipments set shipping_bill_no = 'sb-300', name = 'three c' where id = pg_temp.sh('s3');
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('s3')), 0, 'same bill saved again (case) creates nothing');
  update public.shipments set shipping_bill_no = ' SB- 300 ' where id = pg_temp.sh('s3');
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('s3')), 0, 'same bill saved again (spaces) creates nothing');
  update public.shipments set shipping_bill_no = 'SB-301' where id = pg_temp.sh('s3');
  perform pg_temp.eq(pg_temp.auto_igst_for(pg_temp.sh('s3')), 1, 'a changed bill brings the row back');
  raise notice 'ok: unrelated edits, deleted row';
end $$;

-- Changing the bill on a shipment that still has its auto row adds no second.
do $$
begin
  insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no)
  values (pg_temp.sh('s4'), pg_temp.co('a'), 'four', 'steel', 'EU', current_date, 'SB-400');
  update public.shipments set shipping_bill_no = 'SB-401' where id = pg_temp.sh('s4');
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('s4')), 1, 'bill change keeps one row');
  raise notice 'ok: bill change';
end $$;

-- A company that already typed a claim for the bill gets no auto row; another
-- company with the same bill is unaffected (A5).
do $$
begin
  insert into public.igst_claims (company_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid, arn_no)
  values (pg_temp.co('a'), 'SB500', current_date, 1000, 180, 'ARN-TYPED');
  insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no)
  values (pg_temp.sh('sa'), pg_temp.co('a'), 'a five', 'steel', 'EU', current_date, ' sb 500 ');
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('sa')), 0, 'typed claim for the same bill: no auto row');
  perform pg_temp.eq((select count(*)::int from public.igst_claims
                       where company_id = pg_temp.co('a') and public.sb_key(shipping_bill_no) = 'SB500'), 1,
                     'typed claim stays the only one for that bill');
  insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no)
  values (pg_temp.sh('sb'), pg_temp.co('b'), 'b five', 'steel', 'EU', current_date, ' sb 500 ');
  perform pg_temp.eq(pg_temp.auto_igst_for(pg_temp.sh('sb')), 1, 'another company is unaffected');
  raise notice 'ok: same-bill skip';
end $$;

-- The trigger writes only the shipment row's own company and id.
do $$
begin
  perform pg_temp.eq((select count(*)::int from public.igst_claims c
                        join public.shipments s on s.id = c.shipment_id
                       where c.auto_created and c.company_id is distinct from s.company_id), 0,
                     'auto rows carry the shipment company');
  raise notice 'ok: own company only';
end $$;

-- ---------------------------------------------------------------------------
-- BRC row from the same trigger: one per billed shipment, nothing invented.
-- ---------------------------------------------------------------------------
do $$
declare b public.brc_firc_records;
begin
  perform pg_temp.eq(pg_temp.brc_for(pg_temp.sh('s1')), 1, 'one BRC row for a billed insert');
  select * into b from public.brc_firc_records where shipment_id = pg_temp.sh('s1');
  perform pg_temp.eq(b.auto_created, true, 'BRC auto_created');
  perform pg_temp.eq(b.company_id, pg_temp.co('a'), 'BRC company is the shipment company');
  perform pg_temp.eq(b.invoice_currency, 'EUR', 'BRC currency is the shipment value currency');
  perform pg_temp.eq(b.invoice_amount is null, true, 'no BRC amount invented');
  perform pg_temp.eq(b.status, 'pending', 'BRC status at its default');
  perform pg_temp.eq(b.invoice_no is null and b.document_no is null and b.invoice_date is null
                     and b.realization_date is null and b.realized_amount is null and b.invoice_id is null, true,
                     'no BRC number, document, date or invoice invented');
  -- Blank, unbilled and the earlier IGST cases carry over to BRC.
  perform pg_temp.eq(pg_temp.brc_for(pg_temp.sh('blank')), 0, 'blank bill: no BRC row');
  perform pg_temp.eq(pg_temp.auto_brc_for(pg_temp.sh('nb')), 1, 'bill set later: BRC row');
  -- The unrelated-edit case from the IGST block: s3 got both back with the changed bill.
  perform pg_temp.eq(pg_temp.brc_for(pg_temp.sh('s4')), 1, 'bill change keeps one BRC row');
  -- A typed IGST claim for the bill does not stop the BRC row.
  perform pg_temp.eq(pg_temp.auto_brc_for(pg_temp.sh('sa')), 1, 'typed IGST claim: BRC row still made');
  -- A shipment that already has any BRC row gets none.
  insert into public.shipments (id, company_id, name, product, country, date)
  values (pg_temp.sh('hb'), pg_temp.co('a'), 'has brc', 'steel', 'EU', current_date);
  insert into public.brc_firc_records (company_id, shipment_id, invoice_amount, invoice_currency, document_no)
  values (pg_temp.co('a'), pg_temp.sh('hb'), 900, 'USD', 'BRC-TYPED');
  update public.shipments set shipping_bill_no = 'SB-HB' where id = pg_temp.sh('hb');
  perform pg_temp.eq(pg_temp.brc_for(pg_temp.sh('hb')), 1, 'typed BRC row: no auto BRC row beside it');
  perform pg_temp.eq(pg_temp.auto_igst_for(pg_temp.sh('hb')), 1, 'typed BRC row: IGST row still made');
  raise notice 'ok: BRC row';
end $$;

-- ---------------------------------------------------------------------------
-- Backfill: shipments with a bill but no rows each get one IGST and one BRC
-- row under the same guards; a second run adds nothing.
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  if has_function_privilege('authenticated', 'public.collect_once_rows()', 'execute')
     or has_function_privilege('anon', 'public.collect_once_rows()', 'execute')
     or has_function_privilege('authenticated', 'public.collect_once_backfill()', 'execute')
     or has_function_privilege('anon', 'public.collect_once_backfill()', 'execute') then
    raise exception 'FAIL: a collect-once function is callable by users';
  end if;

  -- Shipments as they were before the trigger: bill, no rows.
  insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no, value_currency, hs_code, created_at)
  values (pg_temp.sh('bf1'), pg_temp.co('a'), 'bf1', 'steel', 'EU', current_date - 3, 'SB-BF1', 'EUR', '7208', now() - interval '4 days'),
         (pg_temp.sh('bf2'), pg_temp.co('a'), 'bf2', 'steel', 'EU', current_date - 2, 'SB-BF2', 'USD', '7208', now() - interval '3 days'),
         (pg_temp.sh('bf3'), pg_temp.co('b'), 'bf3', 'steel', 'EU', current_date - 1, 'SB-BF1', 'GBP', '7208', now() - interval '2 days'),
         (pg_temp.sh('bf4'), pg_temp.co('a'), 'bf4', 'steel', 'EU', current_date, ' sb-bf1 ', 'USD', '7208', now() - interval '1 day');
  insert into public.shipments (id, company_id, name, product, country, date)
  values (pg_temp.sh('nobill'), pg_temp.co('a'), 'no bill', 'steel', 'EU', current_date);
  delete from public.igst_claims where shipment_id in (select id from sh where k like 'bf%');
  delete from public.brc_firc_records where shipment_id in (select id from sh where k like 'bf%');
  insert into public.igst_claims (company_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid, arn_no)
  values (pg_temp.co('a'), 'sb-bf2', current_date, 500, 90, 'ARN-BF2');
  -- hb already has a typed BRC row and an auto IGST row.
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('bf1')) + pg_temp.brc_for(pg_temp.sh('bf1')), 0, 'seeded without rows');

  n := public.collect_once_backfill();
  if n < 1 then raise exception 'FAIL: first backfill added nothing'; end if;
  perform pg_temp.eq(pg_temp.auto_igst_for(pg_temp.sh('bf1')), 1, 'backfill: IGST row');
  perform pg_temp.eq(pg_temp.auto_brc_for(pg_temp.sh('bf1')), 1, 'backfill: BRC row');
  perform pg_temp.eq((select invoice_currency from public.brc_firc_records where shipment_id = pg_temp.sh('bf1')),
                     'EUR', 'backfill: BRC currency');
  perform pg_temp.eq((select invoice_amount is null from public.brc_firc_records where shipment_id = pg_temp.sh('bf1')),
                     true, 'backfill: no BRC amount');
  perform pg_temp.eq((select invoice_value is null and igst_paid is null and arn_no is null
                        from public.igst_claims where shipment_id = pg_temp.sh('bf1')),
                     true, 'backfill: no IGST amount or ARN');
  -- Typed claim for the same bill: no IGST row, but the BRC row comes.
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('bf2')), 0, 'backfill: typed claim for the bill, no IGST row');
  perform pg_temp.eq(pg_temp.auto_brc_for(pg_temp.sh('bf2')), 1, 'backfill: BRC row beside a typed claim');
  -- Another company with the same bill is unaffected.
  perform pg_temp.eq(pg_temp.auto_igst_for(pg_temp.sh('bf3')), 1, 'backfill: other company gets its own IGST row');
  -- Two shipments of one company with the same bill: one IGST row, two BRC rows.
  perform pg_temp.eq((select count(*)::int from public.igst_claims
                       where company_id = pg_temp.co('a') and public.sb_key(shipping_bill_no) = 'SB-BF1'), 1,
                     'backfill: one IGST row per company and bill');
  perform pg_temp.eq(pg_temp.auto_brc_for(pg_temp.sh('bf4')), 1, 'backfill: BRC row for the second shipment');
  -- No bill, nothing. A typed BRC row is left alone.
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('nobill')) + pg_temp.brc_for(pg_temp.sh('nobill')), 0,
                     'backfill: no bill, no rows');
  perform pg_temp.eq(pg_temp.brc_for(pg_temp.sh('hb')), 1, 'backfill: typed BRC row left alone');

  perform pg_temp.eq(public.collect_once_backfill(), 0, 'second backfill adds nothing');
  perform pg_temp.eq(pg_temp.auto_igst_for(pg_temp.sh('bf1')) + pg_temp.auto_brc_for(pg_temp.sh('bf1')), 2,
                     'still one of each after the second run');
  perform pg_temp.eq(pg_temp.igst_for(pg_temp.sh('bf2')), 0, 'second run: typed-claim bill still has no auto IGST row');
  perform pg_temp.eq(pg_temp.brc_for(pg_temp.sh('hb')), 1, 'second run: typed BRC row still alone');
  raise notice 'ok: backfill, twice';
end $$;

-- ---------------------------------------------------------------------------
-- CA path: ca_create_client_shipment creates the auto rows, and they are not
-- logged as the CA's entries. The shipment's own log line and a real CA edit
-- are logged as before.
-- ---------------------------------------------------------------------------
create temp table ca_made on commit drop as select gen_random_uuid() as id, gen_random_uuid() as req;
grant select on ca_made to authenticated;
do $$
begin
  delete from public.ca_change_log;
  perform pg_temp.become('ao');
  perform public.ca_create_client_shipment(pg_temp.co('c'), (select req from ca_made),
    jsonb_build_object('name', 'ca-made', 'product', 'steel', 'country', 'EU', 'date', '2026-11-01',
      'shipping_bill_no', 'SB-CA1', 'shipment_value', 5000, 'value_currency', 'JPY', 'hs_code', '7208'));
  reset role;
  update ca_made set id = (select id from public.shipments where client_request_id = (select req from ca_made));
  perform pg_temp.eq(pg_temp.auto_igst_for((select id from ca_made)), 1, 'CA path: IGST row');
  perform pg_temp.eq(pg_temp.auto_brc_for((select id from ca_made)), 1, 'CA path: BRC row');
  perform pg_temp.eq((select invoice_currency from public.brc_firc_records where shipment_id = (select id from ca_made)),
                     'JPY', 'CA path: BRC currency');
  perform pg_temp.eq((select count(*)::int from public.ca_change_log
                       where table_name in ('igst_claims', 'brc_firc_records')), 0,
                     'CA path: auto rows are not logged as CA entries');
  perform pg_temp.eq((select count(*)::int from public.ca_change_log
                       where table_name = 'shipments' and op = 'INSERT' and row_id = (select id from ca_made)), 1,
                     'CA path: the shipment is still logged once');
  -- A real CA edit of the auto row is still logged.
  perform pg_temp.become('ao');
  perform pg_temp.eq(pg_temp.hits(format('update public.igst_claims set arn_no = %L where shipment_id = %L',
                                         'ARN-CA', (select id from ca_made))), 1, 'CA edits the auto row');
  reset role;
  perform pg_temp.eq((select count(*)::int from public.ca_change_log
                       where table_name = 'igst_claims' and op = 'UPDATE'), 1, 'CA edit of an auto row is logged');
  raise notice 'ok: CA path';
end $$;

-- ---------------------------------------------------------------------------
-- Billing enforced, nothing bought: the auto rows are still created (definer),
-- and the user's own writes stay refused. Billing off: as before.
-- ---------------------------------------------------------------------------
do $$
begin
  insert into public.shipments (id, company_id, name, product, country, date, value_currency)
  values (pg_temp.sh('lk'), pg_temp.co('a'), 'locked', 'steel', 'EU', current_date, 'USD');
  update public.billing_settings set enforced = true;
  perform pg_temp.become('a');
  perform pg_temp.eq(pg_temp.hits(format('update public.shipments set shipping_bill_no = %L where id = %L',
                                         'SB-LOCK', pg_temp.sh('lk'))), 1, 'owner saves a bill with billing enforced');
  reset role;
  perform pg_temp.eq(pg_temp.auto_igst_for(pg_temp.sh('lk')), 1, 'billing enforced: IGST row still created');
  perform pg_temp.eq(pg_temp.auto_brc_for(pg_temp.sh('lk')), 1, 'billing enforced: BRC row still created');
  perform pg_temp.become('a');
  perform pg_temp.refused('locked user inserts a claim',
    format('insert into public.igst_claims (company_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid) values (%L, ''X'', current_date, 1, 1)', pg_temp.co('a')),
    '42501');
  perform pg_temp.eq(pg_temp.hits(format('update public.igst_claims set arn_no = ''X'' where shipment_id = %L', pg_temp.sh('lk'))), 0,
                     'locked user cannot edit the auto IGST row');
  perform pg_temp.eq(pg_temp.hits(format('update public.brc_firc_records set document_no = ''X'' where shipment_id = %L', pg_temp.sh('lk'))), 0,
                     'locked user cannot edit the auto BRC row');
  reset role;
  update public.billing_settings set enforced = false;
  perform pg_temp.become('a');
  perform pg_temp.eq(pg_temp.hits(format('update public.igst_claims set arn_no = ''ARN-1'' where shipment_id = %L', pg_temp.sh('lk'))), 1,
                     'billing off: user edits the auto IGST row');
  reset role;
  raise notice 'ok: billing lock';
end $$;

-- ---------------------------------------------------------------------------
-- BRC invoice link: an invoice of the same company and the same shipment only.
-- ---------------------------------------------------------------------------
create temp table inv on commit drop as
select k, gen_random_uuid() as id from unnest(array['same', 'other_ship', 'other_co', 'no_ship']) k;
grant select on inv to authenticated;
do $$
declare iid uuid; b uuid;
begin
  insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no)
  values (pg_temp.sh('iv'), pg_temp.co('a'), 'invoiced', 'steel', 'EU', current_date, 'SB-IV');
  insert into public.invoices (id, company_id, shipment_id) values
    ((select id from inv where k = 'same'), pg_temp.co('a'), pg_temp.sh('iv')),
    ((select id from inv where k = 'other_ship'), pg_temp.co('a'), pg_temp.sh('s1')),
    ((select id from inv where k = 'other_co'), pg_temp.co('b'), pg_temp.sh('sb')),
    ((select id from inv where k = 'no_ship'), pg_temp.co('a'), null);
  select id into b from public.brc_firc_records where shipment_id = pg_temp.sh('iv');
  perform pg_temp.eq(b is not null, true, 'invoiced shipment has its BRC row');

  update public.brc_firc_records set invoice_id = (select id from inv where k = 'same') where id = b;
  perform pg_temp.eq((select invoice_id from public.brc_firc_records where id = b), (select id from inv where k = 'same'),
                     'invoice of the same shipment is accepted');
  perform pg_temp.refused('invoice of another shipment',
    format('update public.brc_firc_records set invoice_id = %L where id = %L', (select id from inv where k = 'other_ship'), b), '23514');
  perform pg_temp.refused('invoice of another company',
    format('update public.brc_firc_records set invoice_id = %L where id = %L', (select id from inv where k = 'other_co'), b), '23514');
  perform pg_temp.refused('invoice with no shipment',
    format('update public.brc_firc_records set invoice_id = %L where id = %L', (select id from inv where k = 'no_ship'), b), '23514');
  perform pg_temp.refused('insert naming another shipment''s invoice',
    format('insert into public.brc_firc_records (company_id, shipment_id, invoice_id) values (%L, %L, %L)',
           pg_temp.co('a'), pg_temp.sh('iv'), (select id from inv where k = 'other_ship')), '23514');
  perform pg_temp.refused('unshipped row naming an invoice',
    format('insert into public.brc_firc_records (company_id, invoice_id) values (%L, %L)',
           pg_temp.co('a'), (select id from inv where k = 'same')), '23514');
  -- Editing something else on a linked row is not re-checked against a moved invoice.
  update public.invoices set shipment_id = pg_temp.sh('s1') where id = (select id from inv where k = 'same');
  update public.brc_firc_records set document_no = 'BRC-9' where id = b;
  update public.invoices set shipment_id = pg_temp.sh('iv') where id = (select id from inv where k = 'same');
  -- Deleting the invoice unlinks it.
  delete from public.invoices where id = (select id from inv where k = 'same');
  perform pg_temp.eq((select invoice_id is null from public.brc_firc_records where id = b), true,
                     'deleting the invoice sets invoice_id to null');
  raise notice 'ok: invoice link guard';
end $$;

-- ---------------------------------------------------------------------------
-- shipments.buyer_id: a buyer of the same company only.
-- ---------------------------------------------------------------------------
create temp table by on commit drop as
select k, gen_random_uuid() as id from unnest(array['a', 'b']) k;
grant select on by to authenticated;
do $$
begin
  insert into public.buyers (id, company_id, name, country) values
    ((select id from by where k = 'a'), pg_temp.co('a'), 'Acme GmbH', 'DE'),
    ((select id from by where k = 'b'), pg_temp.co('b'), 'Other Ltd', 'GB');
  update public.shipments set buyer_id = (select id from by where k = 'a') where id = pg_temp.sh('s1');
  perform pg_temp.eq((select buyer_id from public.shipments where id = pg_temp.sh('s1')), (select id from by where k = 'a'),
                     'own company buyer is accepted');
  perform pg_temp.refused('another company buyer',
    format('update public.shipments set buyer_id = %L where id = %L', (select id from by where k = 'b'), pg_temp.sh('s1')), '23514');
  perform pg_temp.refused('insert with another company buyer',
    format('insert into public.shipments (company_id, name, product, country, date, buyer_id) values (%L, ''x'', ''steel'', ''EU'', current_date, %L)',
           pg_temp.co('a'), (select id from by where k = 'b')), '23514');
  -- A user may not point at another company's buyer either.
  perform pg_temp.become('a');
  perform pg_temp.refused('owner links another company buyer',
    format('update public.shipments set buyer_id = %L where id = %L', (select id from by where k = 'b'), pg_temp.sh('s1')), '23514');
  reset role;
  -- A viewer still cannot update shipments (07-08 rule).
  update public.shipments set buyer_id = null where id = pg_temp.sh('s1');
  perform pg_temp.become('v');
  begin
    perform pg_temp.hits(format('update public.shipments set buyer_id = %L where id = %L', (select id from by where k = 'a'), pg_temp.sh('s1')));
  exception when others then null;
  end;
  reset role;
  perform pg_temp.eq((select buyer_id is null from public.shipments where id = pg_temp.sh('s1')), true,
                     'a viewer cannot link a buyer');
  -- Deleting the buyer unlinks it.
  update public.shipments set buyer_id = (select id from by where k = 'a') where id = pg_temp.sh('s1');
  delete from public.buyers where id = (select id from by where k = 'a');
  perform pg_temp.eq((select buyer_id is null from public.shipments where id = pg_temp.sh('s1')), true,
                     'deleting the buyer sets buyer_id to null');
  raise notice 'ok: buyer link guard';
end $$;

select 'ALL CHECKS PASSED' as result;
rollback;
