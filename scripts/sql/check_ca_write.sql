-- Check CA data entry (Phase 6, migration 20261207000002): write rules,
-- the company/shipment guard, ca_set_rodtep_claim and ca_change_log.
--
-- LOCAL stack only. Makes its own five users, so it runs right after db reset:
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_ca_write.sql
-- One transaction, rolled back. "ALL CHECKS PASSED" only if every check held.

begin;

-- Users: AO (CA owner), AV (CA viewer), C and D (clients of A), E (outsider).
create temp table fx on commit drop as
select k, gen_random_uuid() as uid, null::uuid as co, gen_random_uuid() as ship,
       null::uuid as link
  from unnest(array['ao', 'av', 'c', 'd', 'e']) k;
grant select on fx to authenticated;

insert into auth.users (id, email) select uid, 'wr-' || uid || '@example.test' from fx;
update fx set co = p.company_id from public.user_profiles p where p.id = fx.uid;
update public.user_profiles p set role = 'owner' from fx where p.id = fx.uid;
update public.user_profiles p set role = 'viewer', company_id = a.co
  from fx v, fx a where v.k = 'av' and a.k = 'ao' and p.id = v.uid;
update fx set co = (select co from fx where k = 'ao') where k = 'av';
update public.companies set name = 'Firm A' where id = (select co from fx where k = 'ao');

create function pg_temp.co(p text) returns uuid language sql as 'select co from fx where k = p';
create function pg_temp.uid(p text) returns uuid language sql as 'select uid from fx where k = p';
create function pg_temp.ship(p text) returns uuid language sql as 'select ship from fx where k = p';

-- C: full access with data entry. D: full access without it.
insert into public.ca_relationships
  (ca_company_id, client_company_id, requested_email, requested_by, ca_display_name, status, scope_version, can_write, decided_at)
select pg_temp.co('ao'), pg_temp.co(k), 'wr-' || k || '@example.test', pg_temp.uid('ao'), 'Firm A', 'accepted', 2, k = 'c', now()
  from fx where k in ('c', 'd');
update fx set link = r.id from public.ca_relationships r where r.client_company_id = fx.co and fx.k in ('c', 'd');

-- One shipment and one row per recovery table for A, C, D and E.
insert into public.shipments (id, company_id, name, product, country, date, shipping_bill_no)
select ship, co, 'write-check', 'steel', 'EU', current_date, case when k <> 'e' then 'SB-' || k end
  from fx where k <> 'av';
-- The shipments above are billed, so 20261212000001 gave each an IGST and a BRC
-- row. These checks count rows per company: start from the typed rows alone.
delete from public.igst_claims where auto_created;
delete from public.brc_firc_records where auto_created;
insert into public.igst_claims (company_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid)
select co, 'seed', current_date, 100, 18 from fx where k <> 'av';
insert into public.brc_firc_records (company_id, invoice_amount) select co, 100 from fx where k <> 'av';
insert into public.aa_licenses (company_id, license_no, issue_date, validity_date)
select co, 'AA-' || k, current_date, current_date + 100 from fx where k <> 'av';
insert into public.epcg_licenses (company_id, license_no, issue_date, validity_date, duty_saved, export_obligation)
select co, 'EP-' || k, current_date, current_date + 100, 1, 6 from fx where k <> 'av';
-- C also has a shipment without a shipping bill.
create temp table nosb on commit drop as select gen_random_uuid() as id;
grant select on nosb to authenticated;
insert into public.shipments (id, company_id, name, product, country, date)
select id, pg_temp.co('c'), 'no-sb', 'steel', 'EU', current_date from nosb;

create function pg_temp.become(p text) returns void language plpgsql as $$
declare v uuid := pg_temp.uid(p);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Rows touched by a statement.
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

create function pg_temp.tables() returns text[] language sql as
  $$ select array['igst_claims', 'brc_firc_records', 'aa_licenses', 'epcg_licenses'] $$;

create function pg_temp.ins(t text, co uuid) returns text language sql as $$
  select case t
    when 'igst_claims' then format('insert into public.igst_claims (company_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid) values (%L, ''new'', current_date, 1, 1)', co)
    when 'brc_firc_records' then format('insert into public.brc_firc_records (company_id, invoice_amount) values (%L, 1)', co)
    when 'aa_licenses' then format('insert into public.aa_licenses (company_id, license_no, issue_date, validity_date) values (%L, ''new'', current_date, current_date)', co)
    else format('insert into public.epcg_licenses (company_id, license_no, issue_date, validity_date, duty_saved, export_obligation) values (%L, ''new'', current_date, current_date, 1, 1)', co)
  end $$;

-- ---------------------------------------------------------------------------
-- Policies: no CA delete, no CA rule outside the four tables.
-- ---------------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_policies where schemaname = 'public'
              and tablename in ('shipments', 'invoices', 'invoice_line_items', 'companies', 'checklist_progress')
              and cmd <> 'SELECT' and coalesce(qual, '') || coalesce(with_check, '') ~ 'ca_(accepted|full|writable)_client') then
    raise exception 'FAIL: a CA write policy exists outside the four recovery tables'; end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = any (pg_temp.tables())
        and coalesce(qual, '') || coalesce(with_check, '') like '%ca_writable_client_ids%'
        and cmd in ('INSERT', 'UPDATE') and roles = '{authenticated}') <> 8 then
    raise exception 'FAIL: expected 8 CA insert/update policies'; end if;
  raise notice 'ok: policy shape';
end $$;

-- ---------------------------------------------------------------------------
-- Without the grant (D), and as a CA viewer (C)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  perform pg_temp.become('ao');
  foreach t in array pg_temp.tables() loop
    perform pg_temp.refused('no-grant insert ' || t, pg_temp.ins(t, pg_temp.co('d')), '42501');
    perform pg_temp.refused('insert into outsider ' || t, pg_temp.ins(t, pg_temp.co('e')), '42501');
    if pg_temp.hits(format('update public.%I set notes = ''x'' where company_id = %L', t, pg_temp.co('d'))) <> 0 then
      raise exception 'FAIL: no-grant update changed %', t; end if;
  end loop;
  perform pg_temp.become('av');
  foreach t in array pg_temp.tables() loop
    perform pg_temp.refused('viewer insert ' || t, pg_temp.ins(t, pg_temp.co('c')), '42501');
    if pg_temp.hits(format('update public.%I set notes = ''x'' where company_id = %L', t, pg_temp.co('c'))) <> 0 then
      raise exception 'FAIL: viewer update changed %', t; end if;
  end loop;
  raise notice 'ok: refused without grant and for viewers';
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- With the grant: insert, update, never delete
-- ---------------------------------------------------------------------------
do $$
declare t text; n int;
begin
  perform pg_temp.become('ao');
  foreach t in array pg_temp.tables() loop
    if pg_temp.hits(pg_temp.ins(t, pg_temp.co('c'))) <> 1 then raise exception 'FAIL: granted insert %', t; end if;
    if pg_temp.hits(format('update public.%I set notes = ''ca'' where company_id = %L', t, pg_temp.co('c'))) <> 2 then
      raise exception 'FAIL: granted update %', t; end if;
    if pg_temp.hits(format('delete from public.%I where company_id in (%L, %L)', t, pg_temp.co('c'), pg_temp.co('d'))) <> 0 then
      raise exception 'FAIL: CA delete removed rows from %', t; end if;
  end loop;
  reset role;
  foreach t in array pg_temp.tables() loop
    execute format('select count(*) from public.%I where company_id in (%L, %L)', t, pg_temp.co('c'), pg_temp.co('d')) into n;
    if n <> 3 then raise exception 'FAIL: % holds % client rows after CA delete, expected 3', t, n; end if;
  end loop;
  raise notice 'ok: granted writes work, delete does nothing';
end $$;

-- ---------------------------------------------------------------------------
-- No row moves between companies; no cross-company shipment link
-- ---------------------------------------------------------------------------
do $$
declare t text; mv text := 'update public.%I set company_id = %L where company_id = %L';
begin
  perform pg_temp.become('ao');
  foreach t in array pg_temp.tables() loop
    perform pg_temp.refused('CA takes client row ' || t, format(mv, t, pg_temp.co('ao'), pg_temp.co('c')), '23514');
    perform pg_temp.refused('CA pushes own row ' || t, format(mv, t, pg_temp.co('c'), pg_temp.co('ao')), '23514');
    perform pg_temp.refused('id change ' || t, format('update public.%I set id = gen_random_uuid() where company_id = %L', t, pg_temp.co('c')), '23514');
    perform pg_temp.refused('created_at change ' || t, format('update public.%I set created_at = now() - interval ''1 day'' where company_id = %L', t, pg_temp.co('c')), '23514');
  end loop;
  perform pg_temp.become('c');
  foreach t in array pg_temp.tables() loop
    perform pg_temp.refused('exporter moves own row ' || t, format(mv, t, pg_temp.co('e'), pg_temp.co('c')), '23514');
  end loop;

  perform pg_temp.become('ao');
  perform pg_temp.refused('CA links other shipment on insert', format(
    'insert into public.igst_claims (company_id, shipment_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid) values (%L, %L, ''x'', current_date, 1, 1)',
    pg_temp.co('c'), pg_temp.ship('d')), '23514');
  perform pg_temp.refused('CA links other shipment on update', format(
    'update public.brc_firc_records set shipment_id = %L where company_id = %L', pg_temp.ship('d'), pg_temp.co('c')), '23514');
  if pg_temp.hits(format('update public.brc_firc_records set shipment_id = %L where company_id = %L', pg_temp.ship('c'), pg_temp.co('c'))) <> 2 then
    raise exception 'FAIL: own-company shipment link refused'; end if;
  perform pg_temp.become('e');
  perform pg_temp.refused('exporter links other shipment', format(
    'insert into public.igst_claims (company_id, shipment_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid) values (%L, %L, ''x'', current_date, 1, 1)',
    pg_temp.co('e'), pg_temp.ship('c')), '23514');
  raise notice 'ok: guard holds';
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Shipments and checklist: no direct writes; RoDTEP through the function
-- ---------------------------------------------------------------------------
do $$
declare s public.shipments; call text := 'select public.ca_set_rodtep_claim(%L, %L, %L)';
begin
  perform pg_temp.become('ao');
  if pg_temp.hits(format('update public.shipments set rodtep_claim_status = ''filed'' where company_id = %L', pg_temp.co('c'))) <> 0 then
    raise exception 'FAIL: CA updated shipments directly'; end if;
  perform pg_temp.refused('checklist upsert', format(
    'insert into public.checklist_progress (company_id, country_code, product) values (%L, ''EU'', ''steel'') on conflict do nothing',
    pg_temp.co('c')), '42501');

  execute format(call, pg_temp.ship('c'), 'filed', 'n1');
  select * into s from public.shipments where id = pg_temp.ship('c');
  if s.rodtep_claim_status <> 'filed' or not s.rodtep_claimed
     or s.rodtep_claim_date is distinct from (now() at time zone 'utc')::date or s.rodtep_claim_note <> 'n1' then
    raise exception 'FAIL: filed wrote % % % %', s.rodtep_claim_status, s.rodtep_claimed, s.rodtep_claim_date, s.rodtep_claim_note; end if;
  execute format(call, pg_temp.ship('c'), 'rejected', null);
  select * into s from public.shipments where id = pg_temp.ship('c');
  if s.rodtep_claimed or s.rodtep_claim_date is null then raise exception 'FAIL: rejected columns'; end if;
  execute format(call, pg_temp.ship('c'), 'unclaimed', null);
  select * into s from public.shipments where id = pg_temp.ship('c');
  if s.rodtep_claimed or s.rodtep_claim_date is not null or s.rodtep_claim_note is not null then
    raise exception 'FAIL: unclaimed did not clear'; end if;

  perform pg_temp.refused('rpc without grant', format(call, pg_temp.ship('d'), 'filed', null), 'P0002');
  perform pg_temp.refused('rpc without shipping bill', format(call, (select id from nosb), 'filed', null), 'P0002');
  perform pg_temp.refused('rpc bad status', format(call, pg_temp.ship('c'), 'paid', null), '23514');
  perform pg_temp.refused('rpc long note', format(call, pg_temp.ship('c'), 'filed', repeat('a', 501)), '22023');
  perform pg_temp.become('av');
  perform pg_temp.refused('rpc by viewer', format(call, pg_temp.ship('c'), 'filed', null), 'P0002');
  reset role;
  if has_function_privilege('anon', 'public.ca_set_rodtep_claim(uuid, text, text)', 'EXECUTE') then
    raise exception 'FAIL: anon can execute ca_set_rodtep_claim'; end if;
  raise notice 'ok: shipments closed, RoDTEP function';
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Change log
-- ---------------------------------------------------------------------------
do $$
declare l record; n int; before_n int; p text; rid uuid;
begin
  delete from public.ca_change_log;
  perform pg_temp.become('ao');
  insert into public.igst_claims (company_id, shipping_bill_no, shipping_bill_date, invoice_value, igst_paid)
  values (pg_temp.co('c'), 'logged', current_date, 5, 1) returning id into rid;
  select * into l from public.ca_change_log where row_id = rid;
  if l.op <> 'INSERT' or l.old is not null or l.new->>'shipping_bill_no' <> 'logged'
     or l.table_name <> 'igst_claims' or l.client_company_id <> pg_temp.co('c')
     or l.ca_company_id <> pg_temp.co('ao') or l.ca_display_name <> 'Firm A' or l.user_id <> pg_temp.uid('ao') then
    raise exception 'FAIL: insert log row %', to_jsonb(l); end if;
  update public.igst_claims set igst_paid = 2 where id = rid;
  select * into l from public.ca_change_log where row_id = rid and op = 'UPDATE';
  if (l.old->>'igst_paid')::numeric <> 1 or (l.new->>'igst_paid')::numeric <> 2 then
    raise exception 'FAIL: update log row %', to_jsonb(l); end if;
  perform public.ca_set_rodtep_claim(pg_temp.ship('c'), 'filed', 'logged');
  select * into l from public.ca_change_log where table_name = 'shipments';
  if l.row_id <> pg_temp.ship('c')
     or (select array_agg(k order by k) from jsonb_object_keys(l.new) k)
        <> array['edpms_closed_how', 'edpms_closed_on', 'edpms_closure_ref', 'egm_date', 'egm_no', 'leo_date',
              'rodtep_claim_date', 'rodtep_claim_note', 'rodtep_claim_status', 'rodtep_claimed', 'rodtep_match_type', 'rodtep_rate', 'sb_value_inr']
     or (select array_agg(k order by k) from jsonb_object_keys(l.old) k)
        <> array['edpms_closed_how', 'edpms_closed_on', 'edpms_closure_ref', 'egm_date', 'egm_no', 'leo_date',
              'rodtep_claim_date', 'rodtep_claim_note', 'rodtep_claim_status', 'rodtep_claimed', 'rodtep_match_type', 'rodtep_rate', 'sb_value_inr'] then
    raise exception 'FAIL: shipment log row %', to_jsonb(l); end if;

  reset role;
  select count(*) into before_n from public.ca_change_log;
  if before_n <> 3 then raise exception 'FAIL: expected 3 log rows, found %', before_n; end if;
  perform pg_temp.become('c');
  update public.igst_claims set notes = 'mine' where company_id = pg_temp.co('c');
  update public.shipments set rodtep_claim_status = 'credited' where id = pg_temp.ship('c');
  select count(*) into n from public.ca_change_log;
  if n <> 3 then raise exception 'FAIL: exporter edits logged or client cannot read the log (% rows)', n; end if;

  foreach p in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
    if has_table_privilege('authenticated', 'public.ca_change_log', p) then
      raise exception 'FAIL: authenticated holds % on ca_change_log', p; end if;
  end loop;
  if has_table_privilege('anon', 'public.ca_change_log', 'SELECT') then raise exception 'FAIL: anon reads the log'; end if;
  perform pg_temp.refused('client deletes log', 'delete from public.ca_change_log', '42501');

  perform pg_temp.become('ao');
  select count(*) into n from public.ca_change_log;
  if n <> 3 then raise exception 'FAIL: CA reads % log rows, expected 3', n; end if;
  perform pg_temp.become('e');
  select count(*) into n from public.ca_change_log;
  if n <> 0 then raise exception 'FAIL: outsider reads the log'; end if;

  -- Revoke: CA loses writes and the log; client keeps the log.
  perform pg_temp.become('c');
  perform public.revoke_ca_link((select link from fx where k = 'c'));
  perform pg_temp.become('ao');
  select count(*) into n from public.ca_change_log;
  if n <> 0 then raise exception 'FAIL: CA reads the log after revoke'; end if;
  foreach p in array pg_temp.tables() loop
    perform pg_temp.refused('insert after revoke ' || p, pg_temp.ins(p, pg_temp.co('c')), '42501');
    if pg_temp.hits(format('update public.%I set notes = ''late'' where company_id = %L', p, pg_temp.co('c'))) <> 0 then
      raise exception 'FAIL: update after revoke changed %', p; end if;
  end loop;
  perform pg_temp.refused('rpc after revoke', format('select public.ca_set_rodtep_claim(%L, ''filed'', null)', pg_temp.ship('c')), 'P0002');
  perform public.remove_ca_link((select link from fx where k = 'c'));
  perform pg_temp.become('c');
  select count(*) into n from public.ca_change_log;
  if n <> 3 then raise exception 'FAIL: log rows lost after revoke and removal (%)', n; end if;
  raise notice 'ok: change log';
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Phase 7 (07-07, migration 20261208000005): recovery tools locked until a
-- purchase, and the CA-paid client shipment.
-- ---------------------------------------------------------------------------
-- C was unlinked above; link it again with data entry.
delete from public.ca_relationships where client_company_id = pg_temp.co('c');
insert into public.ca_relationships
  (ca_company_id, client_company_id, requested_email, requested_by, ca_display_name, status, scope_version, can_write, decided_at)
values (pg_temp.co('ao'), pg_temp.co('c'), 'wr-c@example.test', pg_temp.uid('ao'), 'Firm A', 'accepted', 2, true, now());
update fx set link = (select id from public.ca_relationships where client_company_id = pg_temp.co('c')) where k = 'c';
update public.companies set iec = 'ABCDE1234F' where id = pg_temp.co('ao');

-- May this user write every recovery record and the claim status of company k?
create function pg_temp.recovery(who text, k text, want boolean, label text) returns void language plpgsql as $$
declare t text; n int; q text;
begin
  perform pg_temp.become(who);
  foreach t in array pg_temp.tables() loop
    if want then
      execute pg_temp.ins(t, pg_temp.co(k));
    else
      perform pg_temp.refused(label || ': insert ' || t, pg_temp.ins(t, pg_temp.co(k)), '42501');
    end if;
    n := pg_temp.hits(format('update public.%I set notes = %L where company_id = %L', t, label, pg_temp.co(k)));
    if (n > 0) <> want then raise exception 'FAIL: %: update % touched % rows', label, t, n; end if;
    execute format('select count(*) from public.%I where company_id = %L', t, pg_temp.co(k)) into n;
    if n = 0 then raise exception 'FAIL: %: % cannot be read', label, t; end if;
  end loop;
  q := case when who = k
    then format('update public.shipments set rodtep_claim_note = %L where id = %L', label, pg_temp.ship(k))
    else format('select public.ca_set_rodtep_claim(%L, ''filed'', %L)', pg_temp.ship(k), label) end;
  if want then execute q; else perform pg_temp.refused(label || ': claim status', q, 'PT402'); end if;
  execute 'reset role';
end $$;

update public.billing_settings set enforced = true;
select pg_temp.recovery('e', 'e', false, 'never bought, owner');
select pg_temp.recovery('c', 'c', false, 'never bought, client');
select pg_temp.recovery('ao', 'c', false, 'never bought, CA');

do $$ begin
  perform pg_temp.become('e');
  if pg_temp.hits(format('update public.shipments set rodtep_rate = 1 where id = %L', pg_temp.ship('e'))) <> 1 then
    raise exception 'FAIL: rate backfill blocked while locked'; end if;
  if pg_temp.hits(format('delete from public.igst_claims where company_id = %L', pg_temp.co('e'))) = 0 then
    raise exception 'FAIL: own delete blocked while locked'; end if;
  raise notice 'ok: recovery locked';
end $$;
reset role;

update public.billing_settings set enforced = false;
select pg_temp.recovery('c', 'c', true, 'billing off, client');
select pg_temp.recovery('ao', 'c', true, 'billing off, CA');
update public.billing_settings set enforced = true;

-- ---- The CA-paid shipment ----
create function pg_temp.fields() returns jsonb language sql as $$
  select jsonb_build_object('name', 'ca-made', 'product', 'steel', 'country', 'EU', 'date', '2020-01-01',
    'shipping_bill_no', 'OLD-1', 'shipment_value', 5000, 'value_currency', 'INR',
    'company_id', pg_temp.co('e'), 'billing', 'free_import', 'client_request_id', gen_random_uuid(),
    'rodtep_claim_status', 'credited', 'rodtep_claimed', true, 'rodtep_claim_note', 'sneaky') $$;
create function pg_temp.left_of(k text) returns int language sql as
  'select coalesce(sum(remaining), 0)::int from public.credit_lots where company_id = pg_temp.co(k)';
create function pg_temp.unlocked(k text) returns boolean language sql as
  'select exists (select 1 from public.credit_accounts where company_id = pg_temp.co(k) and recovery_unlocked_at is not null)';
create function pg_temp.made() returns int language sql as
  $$ select count(*)::int from public.shipments where name = 'ca-made' $$;
create function pg_temp.rpc(k text, req uuid) returns text language sql as
  $$ select format('select public.ca_create_client_shipment(%L, %L, %L::jsonb)', pg_temp.co(k), req, pg_temp.fields()) $$;

-- Firm A has only its free shipment credits: paid, but the client stays locked.
insert into public.credit_lots (company_id, source, usable_for, granted, remaining)
values (pg_temp.co('ao'), 'free', 'shipment', 10, 10);
insert into public.credit_lots (company_id, source, granted, remaining, expires_at)
values (pg_temp.co('c'), 'purchase', 50, 50, now() + interval '1 year');
do $$ begin
  perform pg_temp.become('ao');
  execute pg_temp.rpc('c', gen_random_uuid());
end $$;
reset role;
do $$ begin
  if pg_temp.left_of('ao') <> 0 then raise exception 'FAIL: free lot not spent (%)', pg_temp.left_of('ao'); end if;
  if pg_temp.left_of('c') <> 50 then raise exception 'FAIL: client credits touched'; end if;
  if pg_temp.unlocked('c') then raise exception 'FAIL: free credits unlocked the client'; end if;
  if pg_temp.made() <> 1 then raise exception 'FAIL: shipment not created'; end if;
  raise notice 'ok: free lot pays, no unlock';
end $$;

-- With purchased credits.
insert into public.credit_lots (company_id, source, granted, remaining, expires_at)
values (pg_temp.co('ao'), 'purchase', 50, 50, now() + interval '1 year');
create temp table req on commit drop as select gen_random_uuid() as id;
grant select on req to authenticated;
do $$ begin
  perform pg_temp.become('ao');
  execute pg_temp.rpc('c', (select id from req));
  perform pg_temp.refused('same request id', pg_temp.rpc('c', (select id from req)), 'PT409');
  perform pg_temp.refused('client without data entry', pg_temp.rpc('d', gen_random_uuid()), 'PT403');
  perform pg_temp.refused('outsider company', pg_temp.rpc('e', gen_random_uuid()), 'PT403');
  perform pg_temp.refused('direct CA insert', format('insert into public.shipments (company_id, name, product, country, date) values (%L, ''x'', ''x'', ''EU'', current_date)', pg_temp.co('c')), '42501');
  perform pg_temp.become('av');
  perform pg_temp.refused('CA viewer', pg_temp.rpc('c', gen_random_uuid()), 'PT403');
end $$;
reset role;
do $$
declare s public.shipments;
begin
  if pg_temp.made() <> 2 then raise exception 'FAIL: % CA shipments, expected 2', pg_temp.made(); end if;
  select * into s from public.shipments where client_request_id = (select id from req);
  if s.company_id <> pg_temp.co('c') or s.billing <> 'charged' or s.rodtep_claim_status <> 'unclaimed'
     or s.rodtep_claimed or s.rodtep_claim_note is not null or s.shipping_bill_no <> 'OLD-1' then
    raise exception 'FAIL: wrong row %', to_jsonb(s); end if;
  if pg_temp.left_of('ao') <> 40 then raise exception 'FAIL: firm balance %', pg_temp.left_of('ao'); end if;
  if pg_temp.left_of('c') <> 50 then raise exception 'FAIL: client credits touched'; end if;
  if (select count(*) from public.credit_spends where company_id = pg_temp.co('ao')
       and beneficiary_company_id = pg_temp.co('c') and credits = 10 and status = 'captured') <> 2 then
    raise exception 'FAIL: spends'; end if;
  if exists (select 1 from public.free_import_claims where company_id in (pg_temp.co('c'), pg_temp.co('ao'))) then
    raise exception 'FAIL: CA path recorded a free import'; end if;
  if not pg_temp.unlocked('c') then raise exception 'FAIL: paid client not unlocked'; end if;
  if pg_temp.unlocked('ao') then raise exception 'FAIL: the firm itself was unlocked'; end if;
  if (select count(*) from public.ca_change_log where row_id = s.id and op = 'INSERT' and table_name = 'shipments'
       and ca_company_id = pg_temp.co('ao') and client_company_id = pg_temp.co('c')) <> 1 then
    raise exception 'FAIL: no change log row'; end if;
  raise notice 'ok: CA pays';
end $$;

-- Unlocked by the CA's money: owner and CA can write.
select pg_temp.recovery('c', 'c', true, 'paid, client');
select pg_temp.recovery('ao', 'c', true, 'paid, CA');

-- Revoked: refused, nothing changes.
do $$ begin
  perform pg_temp.become('c');
  perform public.revoke_ca_link((select link from fx where k = 'c'));
  perform pg_temp.become('ao');
  perform pg_temp.refused('after revoke', pg_temp.rpc('c', gen_random_uuid()), 'PT403');
end $$;
reset role;
do $$ begin
  if pg_temp.made() <> 2 or pg_temp.left_of('ao') <> 40 then raise exception 'FAIL: revoked call changed something'; end if;
end $$;

-- Billing off: created, not billed, no spend, no unlock.
update public.billing_settings set enforced = false;
update public.ca_relationships set can_write = true where client_company_id = pg_temp.co('d');
do $$ begin
  perform pg_temp.become('ao');
  execute pg_temp.rpc('d', gen_random_uuid());
end $$;
reset role;
do $$ begin
  if (select billing from public.shipments where company_id = pg_temp.co('d') and name = 'ca-made') is distinct from 'not_billed'
     or pg_temp.left_of('ao') <> 40 or pg_temp.unlocked('d') then raise exception 'FAIL: billing off'; end if;
  raise notice 'ok: revoke and billing off';
end $$;

do $$ begin raise notice 'ALL CHECKS PASSED'; end $$;
rollback;
