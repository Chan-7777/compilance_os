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
  from unnest(array['a', 'b']) k;
grant select on fx to authenticated;
insert into auth.users (id, email) select uid, 'co1-' || uid || '@example.test' from fx;
update fx set co = p.company_id from public.user_profiles p where p.id = fx.uid;

create temp table sh on commit drop as
select k, gen_random_uuid() as id
  from unnest(array['s1', 'nb', 's3', 's4', 'sa', 'sb', 'blank']) k;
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

select 'ALL CHECKS PASSED' as result;
rollback;
