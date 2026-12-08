-- Check CA review and sign-off (Phase 6, migration 20261207000003): ca_signoffs,
-- ca_comments, their two functions and the "changed since sign-off" triggers.
--
-- LOCAL stack only. Makes its own six users, so it runs right after db reset:
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_ca_review.sql
-- One transaction, rolled back. "ALL CHECKS PASSED" only if every check held.

begin;

-- Users: AO (firm A owner), AV (firm A viewer), BO (firm B owner), C (client of
-- A and B, full scope), D (client of A, old scope), E (outsider).
create temp table fx on commit drop as
select k, gen_random_uuid() as uid, null::uuid as co, null::uuid as link, null::uuid as linkb
  from unnest(array['ao', 'av', 'bo', 'c', 'd', 'e']) k;
grant select on fx to authenticated;

insert into auth.users (id, email) select uid, 'rv-' || uid || '@example.test' from fx;
update fx set co = p.company_id from public.user_profiles p where p.id = fx.uid;
update public.user_profiles p set role = 'owner' from fx where p.id = fx.uid;
update public.user_profiles p set role = 'viewer', company_id = a.co
  from fx v, fx a where v.k = 'av' and a.k = 'ao' and p.id = v.uid;
update fx set co = (select co from fx where k = 'ao') where k = 'av';

create function pg_temp.co(p text) returns uuid language sql as 'select co from fx where k = p';
create function pg_temp.uid(p text) returns uuid language sql as 'select uid from fx where k = p';

update public.companies set name = 'Firm A' where id = pg_temp.co('ao');
update public.companies set name = 'Firm B' where id = pg_temp.co('bo');
update public.companies set name = 'Client C' where id = pg_temp.co('c');

insert into public.ca_relationships
  (ca_company_id, client_company_id, requested_email, requested_by, ca_display_name, status, scope_version, can_write, decided_at)
select pg_temp.co(firm), pg_temp.co(cl), 'rv-' || firm || cl || '@example.test', pg_temp.uid(firm),
       case firm when 'ao' then 'Firm A' else 'Firm B' end, 'accepted', scope, w, now()
  from (values ('ao', 'c', 2, true), ('bo', 'c', 2, false), ('ao', 'd', 1, false)) v(firm, cl, scope, w);
update fx set link = r.id from public.ca_relationships r
 where fx.k = 'c' and r.client_company_id = fx.co and r.ca_company_id = pg_temp.co('ao');
update fx set linkb = r.id from public.ca_relationships r
 where fx.k = 'c' and r.client_company_id = fx.co and r.ca_company_id = pg_temp.co('bo');

-- Items. ids are fixed so every block can name them.
create temp table it (k text primary key, id uuid not null default gen_random_uuid()) on commit drop;
insert into it (k) values ('ship'), ('ship2'), ('nosb'), ('inv'), ('draft'), ('igst'), ('brc'), ('chk'),
  ('d_igst'), ('e_igst'), ('d_ship');
grant select on it to authenticated;
create function pg_temp.id(p text) returns uuid language sql as 'select id from it where k = p';

insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no)
select pg_temp.id(k), pg_temp.co(c), k, 'steel', 'EU', current_date, sb
  from (values ('ship', 'c', 'SB1'), ('ship2', 'c', 'SB2'), ('nosb', 'c', null), ('d_ship', 'd', 'SBD')) v(k, c, sb);
insert into public.igst_claims (id, company_id, shipment_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid)
select pg_temp.id(k), pg_temp.co(c), case k when 'igst' then pg_temp.id('ship') end, 'seed', current_date, 100, 18
  from (values ('igst', 'c'), ('d_igst', 'd'), ('e_igst', 'e')) v(k, c);
insert into public.brc_firc_records (id, company_id, invoice_amount) values (pg_temp.id('brc'), pg_temp.co('c'), 100);
insert into public.checklist_progress (id, company_id, country_code, product)
values (pg_temp.id('chk'), pg_temp.co('c'), 'EU', 'steel');
insert into public.invoices (id, company_id) values (pg_temp.id('inv'), pg_temp.co('c'));
insert into public.invoice_line_items (invoice_id, company_id, line_no, description, hs_code, quantity, uom, unit_price)
values (pg_temp.id('inv'), pg_temp.co('c'), 1, 'coil', '7208', 1, 'MT', 100);
update public.invoices set status = 'issued', invoice_number = 'INV-1', invoice_date = current_date,
  exporter_name = 'C', exporter_iec = '0123456789', buyer_name = 'Buyer', buyer_country = 'DE', incoterm = 'FOB',
  issued_at = now(), fx_rate_inr = 80, fx_rate_date = current_date, fx_rate_source = 'manual'
 where id = pg_temp.id('inv');
insert into public.invoices (id, company_id) values (pg_temp.id('draft'), pg_temp.co('c'));

create function pg_temp.become(p text) returns void language plpgsql as $$
declare v uuid := pg_temp.uid(p);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- want: an SQLSTATE or the exact message.
create function pg_temp.refused(label text, q text, want text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if want not in (sqlstate, sqlerrm) then raise exception 'FAIL: % raised % (%), expected %', label, sqlstate, sqlerrm, want; end if;
    return;
  end;
  raise exception 'FAIL: % was not refused', label;
end $$;

create function pg_temp.sign(t text, item text, st text default 'signed', c text default null) returns text language sql as
  $$ select format('select public.ca_sign_off(%L, %L, %L, %L)', t, pg_temp.id(item), st, c) $$;
create function pg_temp.say(t text, item text, body text, firm text default null) returns text language sql as
  $$ select format('select public.add_item_comment(%L, %L, %L, %L)', t, pg_temp.id(item), body, pg_temp.co(firm)) $$;

-- Firm's latest sign-off of an item (read as postgres).
create function pg_temp.latest(firm text, item text) returns public.ca_signoffs language sql as $$
  select * from public.ca_signoffs where ca_company_id = pg_temp.co(firm) and item_id = pg_temp.id(item)
   order by signed_at desc limit 1 $$;

-- ---------------------------------------------------------------------------
-- Sign-off and comment rules
-- ---------------------------------------------------------------------------
do $$
declare v record; l public.ca_signoffs; n int;
begin
  perform pg_temp.become('ao');
  for v in select * from (values ('invoice', 'inv'), ('igst', 'igst'), ('brc', 'brc'), ('rodtep', 'ship'), ('checklist', 'chk')) x(t, i) loop
    execute pg_temp.sign(v.t, v.i);
  end loop;
  perform pg_temp.refused('draft invoice', pg_temp.sign('invoice', 'draft'), 'Item not found.');
  perform pg_temp.refused('shipment without bill', pg_temp.sign('rodtep', 'nosb'), 'Item not found.');
  perform pg_temp.refused('needs_fix no comment', pg_temp.sign('igst', 'igst', 'needs_fix'), 'Add a comment saying what needs fixing.');
  perform pg_temp.refused('needs_fix blank comment', pg_temp.sign('igst', 'igst', 'needs_fix', E'  \n '), 'Add a comment saying what needs fixing.');
  perform pg_temp.refused('unknown type', pg_temp.sign('licence', 'igst'), 'Item not found.');
  perform pg_temp.refused('wrong type for id', pg_temp.sign('brc', 'igst'), 'Item not found.');
  perform pg_temp.refused('unknown status', pg_temp.sign('igst', 'igst', 'ok'), '23514');
  perform pg_temp.refused('old-scope sign', pg_temp.sign('igst', 'd_igst'), 'Item not found.');
  perform pg_temp.refused('old-scope comment', pg_temp.say('igst', 'd_igst', 'x'), 'Item not found.');
  perform pg_temp.refused('outsider item sign', pg_temp.sign('igst', 'e_igst'), 'Item not found.');
  perform pg_temp.refused('outsider item comment', pg_temp.say('igst', 'e_igst', 'x'), 'Item not found.');
  execute pg_temp.sign('brc', 'brc', 'needs_fix', 'amount is wrong');
  execute pg_temp.say('igst', 'igst', 'please check');
  perform pg_temp.refused('long comment', pg_temp.say('igst', 'igst', repeat('a', 2001)), '23514');
  perform pg_temp.refused('blank comment', pg_temp.say('igst', 'igst', '  '), '23514');

  reset role;
  l := pg_temp.latest('ao', 'brc');
  if l.status <> 'needs_fix' or l.comment <> 'amount is wrong' or l.ca_display_name <> 'Firm A'
     or l.signed_by <> pg_temp.uid('ao') or l.client_company_id <> pg_temp.co('c') then
    raise exception 'FAIL: sign-off row %', to_jsonb(l); end if;
  select count(*) into n from public.ca_signoffs;
  if n <> 6 then raise exception 'FAIL: expected 6 sign-offs, found %', n; end if;

  perform pg_temp.become('av');
  perform pg_temp.refused('viewer sign', pg_temp.sign('igst', 'igst'), 'Only a firm owner or admin can sign off.');
  execute pg_temp.say('igst', 'igst', 'viewer note');

  perform pg_temp.become('c');
  execute pg_temp.say('igst', 'igst', 'client reply', 'ao');
  perform pg_temp.refused('client reply without firm', pg_temp.say('igst', 'igst', 'x'), 'Item not found.');
  perform pg_temp.refused('client reply to unlinked firm', pg_temp.say('igst', 'igst', 'x', 'e'), 'Item not found.');
  perform pg_temp.refused('client signs own item', pg_temp.sign('igst', 'igst'), 'Item not found.');
  perform pg_temp.become('e');
  perform pg_temp.refused('stranger comments', pg_temp.say('igst', 'igst', 'x', 'ao'), 'Item not found.');
  select count(*) into n from public.ca_signoffs;
  if n <> 0 then raise exception 'FAIL: outsider reads sign-offs'; end if;

  perform pg_temp.become('bo');
  select count(*) into n from public.ca_signoffs;
  if n <> 0 then raise exception 'FAIL: firm B reads firm A sign-offs'; end if;
  select count(*) into n from public.ca_comments;
  if n <> 0 then raise exception 'FAIL: firm B reads firm A comments'; end if;
  execute pg_temp.sign('igst', 'igst');
  perform pg_temp.become('ao');
  select count(*) into n from public.ca_comments;
  if n <> 3 then raise exception 'FAIL: firm A reads % comments, expected 3', n; end if;
  perform pg_temp.become('c');
  if (select count(distinct ca_company_id) from public.ca_signoffs where item_id = pg_temp.id('igst')) <> 2 then
    raise exception 'FAIL: client does not read both firms'; end if;
  raise notice 'ok: sign-off and comment rules';
end $$;
reset role;

-- No direct writes on either table.
do $$
declare t text; p text;
begin
  foreach t in array array['public.ca_signoffs', 'public.ca_comments'] loop
    foreach p in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
      if has_table_privilege('authenticated', t, p) then raise exception 'FAIL: authenticated holds % on %', p, t; end if;
    end loop;
    if has_table_privilege('anon', t, 'SELECT') then raise exception 'FAIL: anon reads %', t; end if;
    perform pg_temp.become('ao');
    perform pg_temp.refused('direct delete ' || t, 'delete from ' || t, '42501');
    reset role;
  end loop;
  if has_function_privilege('anon', 'public.ca_sign_off(text, uuid, text, text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.add_item_comment(text, uuid, text, uuid)', 'EXECUTE') then
    raise exception 'FAIL: anon can execute a review function'; end if;
  if has_function_privilege('authenticated', 'public.ca_review_item(text, uuid)', 'EXECUTE') then
    raise exception 'FAIL: authenticated can resolve any item'; end if;
  raise notice 'ok: tables closed';
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Changed since sign-off
-- ---------------------------------------------------------------------------
create function pg_temp.marked(firm text, item text) returns boolean language sql as
  'select (pg_temp.latest(firm, item)).changed_at is not null';
-- Fresh, unmarked firm A sign-off.
create function pg_temp.resign(t text, item text) returns void language plpgsql as $$
begin
  perform pg_temp.become('ao');
  execute pg_temp.sign(t, item);
  reset role;
end $$;
-- Client C runs q; then firm A's latest mark on item must equal want.
create function pg_temp.edit(label text, q text, item text, want boolean) returns void language plpgsql as $$
begin
  perform pg_temp.become('c');
  execute q;
  reset role;
  if pg_temp.marked('ao', item) <> want then raise exception 'FAIL: % marked=%', label, not want; end if;
end $$;

do $$
declare l public.ca_signoffs; first_at timestamptz; n int;
  igst text := format('update public.igst_claims set %%s where id = %L', pg_temp.id('igst'));
  brc text := format('update public.brc_firc_records set %%s where id = %L', pg_temp.id('brc'));
  ship text := format('update public.shipments set %%s where id = %L', pg_temp.id('ship'));
  inv text := format('update public.invoices set %%s where id = %L', pg_temp.id('inv'));
  chk text := format('update public.checklist_progress set %%s where id = %L', pg_temp.id('chk'));
begin
  -- Nothing so far was edited, so nothing is marked.
  if exists (select 1 from public.ca_signoffs where changed_at is not null) then
    raise exception 'FAIL: marked before any edit'; end if;

  perform pg_temp.edit('updated_at only', format(igst, 'updated_at = now() + interval ''1 second'''), 'igst', false);
  perform pg_temp.edit('shipment unlink', format(igst, 'shipment_id = null'), 'igst', false);
  perform pg_temp.edit('igst edit', format(igst, 'igst_paid = 19'), 'igst', true);
  l := pg_temp.latest('ao', 'igst');
  first_at := l.changed_at;
  if l.changed_by <> pg_temp.uid('c') or l.changed_by_name <> 'Client C' then
    raise exception 'FAIL: mark names % %', l.changed_by, l.changed_by_name; end if;
  if not pg_temp.marked('bo', 'igst') then raise exception 'FAIL: firm B not marked'; end if;
  perform pg_temp.edit('second edit', format(igst, 'igst_paid = 20'), 'igst', true);
  if (pg_temp.latest('ao', 'igst')).changed_at <> first_at then raise exception 'FAIL: mark moved'; end if;
  perform pg_temp.resign('igst', 'igst');
  if pg_temp.marked('ao', 'igst') then raise exception 'FAIL: new sign-off starts marked'; end if;
  select count(*) into n from public.ca_signoffs
   where ca_company_id = pg_temp.co('ao') and item_id = pg_temp.id('igst') and changed_at = first_at;
  if n <> 1 then raise exception 'FAIL: old row lost its mark'; end if;

  -- Only each firm's latest row: an older unmarked row stays unmarked.
  perform pg_temp.resign('brc', 'brc');
  perform pg_temp.edit('brc same values', format(brc, 'invoice_amount = invoice_amount'), 'brc', false);
  perform pg_temp.edit('brc edit', format(brc, 'invoice_amount = 101'), 'brc', true);
  select count(*) into n from public.ca_signoffs where item_id = pg_temp.id('brc') and changed_at is null;
  if n <> 2 then raise exception 'FAIL: older brc rows marked (% unmarked)', n; end if;

  -- RoDTEP
  perform pg_temp.edit('shipment rename', format(ship, 'name = ''renamed'''), 'ship', false);
  perform pg_temp.edit('rate backfill', format(ship, 'rodtep_rate = 1.5, rodtep_match_type = ''exact'''), 'ship', false);
  perform pg_temp.edit('rate change', format(ship, 'rodtep_rate = 2'), 'ship', true);
  perform pg_temp.resign('rodtep', 'ship');
  perform pg_temp.edit('bill change', format(ship, 'shipping_bill_no = ''SB1b'''), 'ship', true);
  perform pg_temp.resign('rodtep', 'ship');
  perform pg_temp.edit('hs change', format(ship, 'hs_code = ''7208'''), 'ship', true);
  perform pg_temp.resign('rodtep', 'ship');
  perform pg_temp.edit('value change', format(ship, 'shipment_value = 5000'), 'ship', true);
  perform pg_temp.resign('rodtep', 'ship');
  perform pg_temp.edit('claim status', format(ship, 'rodtep_claim_status = ''filed'''), 'ship', true);

  -- Linking, moving and unlinking an issued commercial invoice
  perform pg_temp.resign('rodtep', 'ship');
  perform pg_temp.edit('invoice link', format(inv, format('shipment_id = %L', pg_temp.id('ship'))), 'ship', true);
  perform pg_temp.resign('rodtep', 'ship');
  perform pg_temp.resign('rodtep', 'ship2');
  perform pg_temp.edit('invoice move, old', format(inv, format('shipment_id = %L', pg_temp.id('ship2'))), 'ship', true);
  if not pg_temp.marked('ao', 'ship2') then raise exception 'FAIL: new shipment not marked on move'; end if;
  perform pg_temp.resign('rodtep', 'ship2');
  perform pg_temp.edit('invoice unlink', format(inv, 'shipment_id = null'), 'ship2', true);
  if pg_temp.marked('ao', 'inv') then raise exception 'FAIL: linking marked the invoice itself'; end if;

  perform pg_temp.edit('invoice cancel', format(inv, 'status = ''cancelled'', cancelled_at = now(), cancel_reason = ''x'''), 'inv', true);
  -- A cancelled invoice cannot be signed again, but its thread stays open.
  perform pg_temp.become('ao');
  perform pg_temp.refused('sign cancelled', pg_temp.sign('invoice', 'inv'), 'Item not found.');
  execute pg_temp.say('invoice', 'inv', 'why cancelled?');
  reset role;

  perform pg_temp.edit('checklist updated_at only', format(chk, 'updated_at = now() + interval ''1 second'''), 'chk', false);
  perform pg_temp.edit('checklist tick', format(chk, 'checked_items = ''{"a": true}'''), 'chk', true);
  perform pg_temp.resign('checklist', 'chk');
  perform pg_temp.edit('checklist product', format(chk, 'product = ''cotton'''), 'chk', true);

  -- A CA edit under the write grant carries the firm's name.
  perform pg_temp.resign('igst', 'igst');
  perform pg_temp.become('ao');
  update public.igst_claims set igst_paid = 21 where id = pg_temp.id('igst');
  reset role;
  l := pg_temp.latest('ao', 'igst');
  if l.changed_by_name is distinct from 'Firm A' then raise exception 'FAIL: CA edit named %', l.changed_by_name; end if;
  raise notice 'ok: changed marks';
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Revoke and removal: the firm reads nothing, the client keeps everything
-- ---------------------------------------------------------------------------
do $$
declare s int; c int; n int;
begin
  select count(*) into s from public.ca_signoffs;
  select count(*) into c from public.ca_comments;
  perform pg_temp.become('c');
  perform public.revoke_ca_link((select link from fx where k = 'c'));
  perform pg_temp.refused('reply to revoked firm', pg_temp.say('igst', 'igst', 'x', 'ao'), 'Item not found.');
  perform pg_temp.become('ao');
  select count(*) into n from public.ca_signoffs;
  if n <> 0 then raise exception 'FAIL: firm reads % sign-offs after revoke', n; end if;
  select count(*) into n from public.ca_comments;
  if n <> 0 then raise exception 'FAIL: firm reads comments after revoke'; end if;
  perform pg_temp.refused('sign after revoke', pg_temp.sign('igst', 'igst'), 'Item not found.');
  perform public.remove_ca_link((select link from fx where k = 'c'));
  perform pg_temp.become('c');
  select count(*) into n from public.ca_signoffs;
  if n <> s then raise exception 'FAIL: sign-offs lost (% of %)', n, s; end if;
  select count(*) into n from public.ca_comments;
  if n <> c then raise exception 'FAIL: comments lost (% of %)', n, c; end if;
  if exists (select 1 from public.ca_signoffs where ca_company_id = pg_temp.co('ao')
              and (ca_display_name is distinct from 'Firm A' or signed_at is null)) then
    raise exception 'FAIL: firm name or date lost'; end if;
  raise notice 'ok: revoke and removal';
end $$;
reset role;

do $$ begin raise notice 'ALL CHECKS PASSED'; end $$;
rollback;
