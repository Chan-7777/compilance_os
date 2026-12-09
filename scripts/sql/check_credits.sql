-- Check the prepaid credit ledger (Phase 7, migration 20261208000001).
--
-- What must hold:
--   * no client role can read or write a credit table, or run a money function;
--   * a spend takes restricted lots first, then the earliest expiry (no expiry
--     last), never an expired lot and never a lot for the other bucket;
--   * a short balance changes nothing;
--   * one request key charges once while held or captured;
--   * capture and release act only on a held spend; release restores the lots;
--   * a hold older than 15 minutes is released at the next hold or summary;
--   * only an owner or admin of the paying company can spend;
--   * credit_summary() shows the caller's own company only.
--
-- LOCAL stack only. Everything runs in one transaction and is rolled back:
--   docker exec -i supabase_db_complianceos psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/sql/check_credits.sql

begin;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
do $$
declare r text; p text; t text; f text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach t in array array['billing_settings', 'credit_accounts', 'credit_lots', 'credit_spends', 'credit_spend_lots'] loop
      foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
        if has_table_privilege(r, 'public.' || t, p) then raise exception 'FAIL: % holds % on %', r, p, t; end if;
      end loop;
      if not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) then
        raise exception 'FAIL: RLS is off on %', t; end if;
    end loop;
    foreach f in array array[
      'public.credit_cost(text)', 'public.credit_bucket(text)', 'public.credit_hold(uuid,uuid,text,text,uuid)',
      'public.credit_capture(uuid)', 'public.credit_release(uuid)', 'public.credit_release_stale(uuid)',
      'public.charge_new_shipment()'] loop
      if has_function_privilege(r, f, 'EXECUTE') then raise exception 'FAIL: % can execute %', r, f; end if;
    end loop;
  end loop;
  if has_function_privilege('anon', 'public.credit_summary()', 'EXECUTE') then
    raise exception 'FAIL: anon can execute credit_summary'; end if;
  if not has_function_privilege('authenticated', 'public.credit_summary()', 'EXECUTE') then
    raise exception 'FAIL: authenticated cannot execute credit_summary'; end if;
  if (select enforced from public.billing_settings) then raise exception 'FAIL: billing is on by default'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Fixture: company A (owner, admin, viewer), company B (owner).
-- ---------------------------------------------------------------------------
create temp table fx (k text primary key, uid uuid not null default gen_random_uuid(), co uuid) on commit drop;
insert into fx (k) values ('owner'), ('admin'), ('viewer'), ('other');
insert into auth.users (id, instance_id, aud, role, email)
select uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'credits-' || uid || '@example.test' from fx;
update fx set co = p.company_id from public.user_profiles p where p.id = fx.uid;
update fx set co = (select co from fx where k = 'owner') where k in ('admin', 'viewer');
update public.user_profiles p set company_id = fx.co, role = case fx.k when 'other' then 'owner' else fx.k end
  from fx where p.id = fx.uid;

create function pg_temp.uid(p text) returns uuid language sql as $$ select uid from fx where k = p $$;
create function pg_temp.co(p text) returns uuid language sql as $$ select co from fx where k = p $$;

create function pg_temp.lot(p_who text, p_n int, p_expires timestamptz default null, p_for text default null)
returns uuid language sql as $$
  insert into public.credit_lots (company_id, source, usable_for, granted, remaining, expires_at)
  values (pg_temp.co(p_who), 'purchase', p_for, p_n, p_n, p_expires) returning id
$$;
create function pg_temp.hold(p_action text, p_key text, p_who text default 'owner', p_payer text default 'owner')
returns uuid language sql as $$
  select public.credit_hold(pg_temp.co(p_payer), pg_temp.uid(p_who), p_action, p_key)
$$;
-- The SQLSTATE a hold fails with, or 'OK'.
create function pg_temp.tryhold(p_action text, p_key text, p_who text default 'owner', p_payer text default 'owner')
returns text language plpgsql as $$
begin
  perform pg_temp.hold(p_action, p_key, p_who, p_payer);
  return 'OK';
exception when others then return sqlstate;
end $$;
create function pg_temp.left_in(p_lot uuid) returns int language sql as $$
  select remaining from public.credit_lots where id = p_lot
$$;
create function pg_temp.clear() returns void language sql as $$
  delete from public.credit_spends where company_id = pg_temp.co('owner');
  delete from public.credit_lots where company_id = pg_temp.co('owner');
$$;
create function pg_temp.eq(p_got anyelement, p_want anyelement, p_what text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAIL: %: got %, want %', p_what, p_got, p_want; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Roles, with billing off, then billing off charges nothing
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.eq(pg_temp.tryhold('ai_check', 'r1', 'viewer'), 'PT403', 'viewer, billing off');
  perform pg_temp.eq(pg_temp.tryhold('ai_check', 'r2', 'other'), 'PT403', 'other company, billing off');
  perform pg_temp.eq(pg_temp.hold('ai_check', 'r3'), null::uuid, 'hold with billing off');
  perform pg_temp.eq((select count(*)::int from public.credit_spends where company_id = pg_temp.co('owner')), 0, 'spends with billing off');
end $$;

update public.billing_settings set enforced = true;

do $$
begin
  perform pg_temp.lot('owner', 5);
  perform pg_temp.eq(pg_temp.tryhold('ai_check', 'r4', 'viewer'), 'PT403', 'viewer');
  perform pg_temp.eq(pg_temp.tryhold('ai_check', 'r5', 'other'), 'PT403', 'other company');
  perform pg_temp.eq(pg_temp.tryhold('ai_check', 'r6', 'owner'), 'OK', 'owner');
  perform pg_temp.eq(pg_temp.tryhold('ai_check', 'r7', 'admin'), 'OK', 'admin');
  perform pg_temp.clear();
end $$;

-- ---------------------------------------------------------------------------
-- Order and buckets
-- ---------------------------------------------------------------------------
do $$
declare never uuid; late uuid; soon uuid; restricted uuid;
begin
  never := pg_temp.lot('owner', 1);
  late := pg_temp.lot('owner', 1, now() + interval '90 days');
  soon := pg_temp.lot('owner', 1, now() + interval '10 days');
  restricted := pg_temp.lot('owner', 1, now() + interval '300 days', 'ai');

  perform pg_temp.hold('ai_check', 'o1');
  perform pg_temp.eq(pg_temp.left_in(restricted), 0, 'restricted lot first');
  perform pg_temp.eq(pg_temp.left_in(soon), 1, 'general lot untouched while restricted remains');
  perform pg_temp.hold('ai_check', 'o2');
  perform pg_temp.eq(pg_temp.left_in(soon), 0, 'earliest expiry next');
  perform pg_temp.hold('ai_check', 'o3');
  perform pg_temp.eq(pg_temp.left_in(late), 0, 'later expiry next');
  perform pg_temp.eq(pg_temp.left_in(never), 1, 'no expiry last');
  perform pg_temp.clear();

  restricted := pg_temp.lot('owner', 20, null, 'ai');
  perform pg_temp.eq(pg_temp.tryhold('shipment', 'o4'), 'PT402', 'an ai lot never pays a shipment');
  perform pg_temp.eq(pg_temp.left_in(restricted), 20, 'ai lot untouched');
  perform pg_temp.clear();
end $$;

-- ---------------------------------------------------------------------------
-- Expiry and short balance
-- ---------------------------------------------------------------------------
do $$
declare dead uuid; live uuid; spends int; accounts int;
begin
  dead := pg_temp.lot('owner', 5, now());
  perform pg_temp.eq(pg_temp.tryhold('ai_check', 'e1'), 'PT402', 'a lot expiring now is not spendable');
  live := pg_temp.lot('owner', 1, now() + interval '1 second');
  perform pg_temp.eq(pg_temp.tryhold('ai_check', 'e2'), 'OK', 'a lot expiring in a second is spendable');
  perform pg_temp.eq(pg_temp.left_in(dead), 5, 'expired lot untouched');
  perform pg_temp.clear();

  delete from public.credit_accounts where company_id = pg_temp.co('owner');
  live := pg_temp.lot('owner', 9);
  spends := (select count(*) from public.credit_spends);
  accounts := (select count(*) from public.credit_accounts);
  perform pg_temp.eq(pg_temp.tryhold('shipment', 's1'), 'PT402', 'short balance');
  perform pg_temp.eq(pg_temp.left_in(live), 9, 'short balance leaves the lot');
  perform pg_temp.eq((select count(*)::int from public.credit_spends), spends, 'short balance leaves spends');
  perform pg_temp.eq((select count(*)::int from public.credit_accounts), accounts, 'short balance leaves accounts');
  perform pg_temp.clear();
end $$;

-- ---------------------------------------------------------------------------
-- Idempotency, capture and release
-- ---------------------------------------------------------------------------
do $$
declare a uuid; b uuid; s uuid; s2 uuid; exp timestamptz := now() + interval '30 days';
begin
  a := pg_temp.lot('owner', 2, exp);
  b := pg_temp.lot('owner', 5, exp + interval '1 day');
  s := pg_temp.hold('contract_review', 'k1');
  perform pg_temp.eq(pg_temp.left_in(a), 0, 'hold takes from the first lot');
  perform pg_temp.eq(pg_temp.left_in(b), 4, 'hold takes the rest from the next');
  perform pg_temp.eq(pg_temp.tryhold('contract_review', 'k1'), 'PT409', 'same key while held');

  perform pg_temp.eq(public.credit_release(s), true, 'release a held spend');
  perform pg_temp.eq(pg_temp.left_in(a), 2, 'release restores the first lot');
  perform pg_temp.eq(pg_temp.left_in(b), 5, 'release restores the second lot');
  perform pg_temp.eq((select expires_at from public.credit_lots where id = a), exp, 'release keeps expiry');
  perform pg_temp.eq(public.credit_release(s), false, 'release twice');
  perform pg_temp.eq(public.credit_capture(s), false, 'capture a released spend');
  perform pg_temp.eq((select status from public.credit_spends where id = s), 'released', 'stays released');

  s2 := pg_temp.hold('contract_review', 'k1');
  perform pg_temp.eq(public.credit_capture(s2), true, 'capture after re-hold');
  perform pg_temp.eq(pg_temp.tryhold('contract_review', 'k1'), 'PT409', 'same key once captured');
  perform pg_temp.eq(public.credit_release(s2), false, 'release a captured spend');
  perform pg_temp.eq(pg_temp.left_in(b), 4, 'captured credits stay spent');
  perform pg_temp.clear();
end $$;

-- ---------------------------------------------------------------------------
-- Stale holds and the summary
-- ---------------------------------------------------------------------------
do $$
declare a uuid; s uuid; fresh uuid; j jsonb;
begin
  a := pg_temp.lot('owner', 3);
  s := pg_temp.hold('contract_review', 'st1');
  update public.credit_spends set created_at = now() - interval '20 minutes' where id = s;
  perform pg_temp.eq(pg_temp.tryhold('contract_review', 'st2'), 'OK', 'a stale hold is released at the next hold');
  perform pg_temp.eq((select status from public.credit_spends where id = s), 'released', 'stale hold status');
  perform pg_temp.clear();

  a := pg_temp.lot('owner', 10, now() + interval '40 days');
  perform pg_temp.lot('owner', 4, null, 'ai');
  perform pg_temp.lot('owner', 10, now() + interval '5 days', 'shipment');
  perform pg_temp.lot('owner', 7, now() - interval '1 day');
  perform pg_temp.lot('other', 99);
  s := pg_temp.hold('ai_check', 'sum1');
  update public.credit_spends set created_at = now() - interval '20 minutes' where id = s;
  fresh := pg_temp.hold('ai_check', 'sum2');

  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.uid('viewer'), 'role', 'authenticated')::text, true);
  j := public.credit_summary();
  perform pg_temp.eq((j->>'balance')::int, 23, 'balance');
  perform pg_temp.eq((j->>'shipment_balance')::int, 20, 'shipment balance');
  perform pg_temp.eq((j->>'ai_balance')::int, 13, 'ai balance');
  perform pg_temp.eq((j->>'held')::int, 1, 'held by in-flight checks');
  perform pg_temp.eq((j->>'next_expiry_credits')::int, 10, 'next expiry amount');
  perform pg_temp.eq((j->>'next_expiry_at')::timestamptz, now() + interval '5 days', 'next expiry date');
  perform pg_temp.eq((j->>'recovery_unlocked')::boolean, false, 'recovery_unlocked');
  perform pg_temp.eq((j->>'ever_bought')::boolean, false, 'ever_bought');
  perform pg_temp.eq(jsonb_array_length(j->'lots'), 4, 'own lots only');
  perform pg_temp.eq(jsonb_array_length(j->'spends'), 2, 'own spends only');

  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.uid('other'), 'role', 'authenticated')::text, true);
  j := public.credit_summary();
  perform pg_temp.eq((j->>'balance')::int, 99, 'another company sees only its own');
  perform pg_temp.eq(jsonb_array_length(j->'spends'), 0, 'no foreign spends');
end $$;

-- ---------------------------------------------------------------------------
-- 07-03: new tables and functions are closed to clients; the number checks.
-- ---------------------------------------------------------------------------
do $$
declare r text; t text; f text; p text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach t in array array['free_import_claims', 'free_grant_claims'] loop
      foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
        if has_table_privilege(r, 'public.' || t, p) then raise exception 'FAIL: % holds % on %', r, p, t; end if;
      end loop;
      if not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) then
        raise exception 'FAIL: RLS is off on %', t; end if;
    end loop;
    foreach f in array array['public.credit_ensure_free_grant(uuid,uuid)', 'public.shipment_billing_guard()',
      'public.company_created_at_guard()', 'public.is_support()', 'public.sb_key(text)'] loop
      if has_function_privilege(r, f, 'EXECUTE') then raise exception 'FAIL: % can execute %', r, f; end if;
    end loop;
  end loop;

  -- The same examples as src/lib/gstin.test.ts.
  perform pg_temp.eq(public.gstin_valid('27AAECM4512R1Z2'), true, 'valid gstin');
  perform pg_temp.eq(public.gstin_valid('  27aaecm4512r1z2  '), true, 'case and spaces');
  perform pg_temp.eq(public.gstin_valid('27AAECM4512R1Z'), false, 'short');
  perform pg_temp.eq(public.gstin_valid(''), false, 'empty');
  perform pg_temp.eq(public.gstin_valid(null), false, 'null');
  perform pg_temp.eq(public.gstin_valid('2AAECM45127R1ZP'), false, 'structure');
  perform pg_temp.eq(public.gstin_valid('99AAECM4512R1ZP'), false, 'state code');
  perform pg_temp.eq(public.gstin_valid('27AAECM4512R1ZA'), false, 'changed check character');
  perform pg_temp.eq(public.gstin_valid('27AAECM4512R1ZP'), false, 'old seed checksum');

  perform pg_temp.eq(public.iec_valid('AAECM4512R'), true, 'PAN-format IEC');
  perform pg_temp.eq(public.iec_valid(' aaecm4512r '), true, 'PAN-format IEC, lower case');
  perform pg_temp.eq(public.iec_valid('0312345678'), true, 'numeric IEC');
  perform pg_temp.eq(public.iec_valid('031234567'), false, 'nine digits');
  perform pg_temp.eq(public.iec_valid('AAECM45121'), false, 'wrong shape');
  perform pg_temp.eq(public.iec_valid(null), false, 'null IEC');
end $$;

-- ---------------------------------------------------------------------------
-- 07-06: payment orders, apply-once purchase, adjustment, history.
-- ---------------------------------------------------------------------------
do $$
declare r text; p text; f text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach p in array array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] loop
      if has_table_privilege(r, 'public.payment_orders', p) then raise exception 'FAIL: % holds % on payment_orders', r, p; end if;
    end loop;
    foreach f in array array['public.credit_apply_purchase(uuid,text,text,integer,text)',
      'public.credit_adjust(uuid,integer,text)', 'public.credit_summary_base()'] loop
      if has_function_privilege(r, f, 'EXECUTE') then raise exception 'FAIL: % can execute %', r, f; end if;
    end loop;
  end loop;
  perform pg_temp.eq((select relrowsecurity from pg_class where oid = 'public.payment_orders'::regclass), true, 'RLS on payment_orders');
end $$;

create function pg_temp.pay_order(p_link text, p_who text default 'owner') returns uuid language sql as $$
  insert into public.payment_orders (company_id, user_id, packs, credits, base_paise, gst_paise, amount_paise,
                                     buyer_gstin, test_mode, razorpay_link_id)
  values (pg_temp.co(p_who), pg_temp.uid(p_who), 2, 100, 2100000, 378000, 2478000, '27AAECM4512R1Z2', true, p_link)
  returning id
$$;

do $$
declare o uuid; o2 uuid; o3 uuid; v_state text; j jsonb; v_lot record;
begin
  perform pg_temp.clear();
  delete from public.credit_accounts where company_id = pg_temp.co('owner');
  o := pg_temp.pay_order('plink_a');

  perform pg_temp.eq(public.credit_apply_purchase(o, 'pay_a', 'plink_a', 2478000, 'INR'), 'applied', 'first delivery');
  perform pg_temp.eq(public.credit_apply_purchase(o, 'pay_a', 'plink_a', 2478000, 'INR'), 'duplicate', 'second delivery');
  perform pg_temp.eq((select count(*)::int from public.credit_lots where company_id = pg_temp.co('owner')), 1, 'one lot');
  select * into v_lot from public.credit_lots where company_id = pg_temp.co('owner');
  perform pg_temp.eq(v_lot.source, 'purchase'::text, 'lot source');
  perform pg_temp.eq(v_lot.remaining, 100, 'lot credits');
  perform pg_temp.eq(v_lot.expires_at, now() + interval '12 months', 'lot expiry');
  perform pg_temp.eq((select count(*)::int from public.credit_accounts where company_id = pg_temp.co('owner')
    and first_purchase_at is not null and recovery_unlocked_at is not null), 1, 'unlocked');
  perform pg_temp.eq((select status from public.payment_orders where id = o), 'paid'::text, 'order paid');

  o2 := pg_temp.pay_order('plink_b');
  perform pg_temp.eq(public.credit_apply_purchase(o2, 'pay_b', 'plink_b', 100, 'INR'), 'mismatch', 'wrong amount');
  perform pg_temp.eq((select status from public.payment_orders where id = o2), 'mismatch'::text, 'marked mismatch');
  perform pg_temp.eq(public.credit_apply_purchase(o2, 'pay_b', 'plink_b', 2478000, 'INR'), 'mismatch', 'mismatch stays');
  o3 := pg_temp.pay_order('plink_c');
  perform pg_temp.eq(public.credit_apply_purchase(o3, 'pay_c', 'plink_x', 2478000, 'INR'), 'mismatch', 'wrong link');
  o3 := pg_temp.pay_order('plink_d');
  perform pg_temp.eq(public.credit_apply_purchase(o3, 'pay_d', 'plink_d', 2478000, 'USD'), 'mismatch', 'wrong currency');
  perform pg_temp.eq(public.credit_apply_purchase(gen_random_uuid(), 'pay_e', 'plink_e', 1, 'INR'), 'unknown', 'no order');

  o3 := pg_temp.pay_order('plink_f');
  begin
    perform public.credit_apply_purchase(o3, 'pay_a', 'plink_f', 2478000, 'INR');
    v_state := 'OK';
  exception when unique_violation then v_state := 'refused';
  end;
  perform pg_temp.eq(v_state, 'refused', 'payment id reused');
  perform pg_temp.eq((select count(*)::int from public.credit_lots where company_id = pg_temp.co('owner')), 1, 'still one lot');

  -- History: owner and admin see paid orders only; a viewer sees none.
  foreach v_state in array array['owner', 'admin', 'viewer'] loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', pg_temp.uid(v_state), 'role', 'authenticated')::text, true);
    j := public.credit_summary();
    perform pg_temp.eq(jsonb_array_length(j->'orders'), case when v_state = 'viewer' then 0 else 1 end, 'orders for ' || v_state);
    if v_state = 'owner' then
      perform pg_temp.eq(j->'orders'->0->>'razorpay_payment_id', 'pay_a', 'payment id');
      perform pg_temp.eq((j->'orders'->0->>'amount_paise')::int, 2478000, 'total');
      perform pg_temp.eq((j->'orders'->0->>'gst_paise')::int, 378000, 'gst');
      perform pg_temp.eq(j->'orders'->0->>'buyer_gstin', '27AAECM4512R1Z2', 'gstin');
    end if;
  end loop;
  perform set_config('request.jwt.claims', '', true);

  -- Support adjustment: earliest expiry first, never below zero.
  perform public.credit_adjust(pg_temp.co('owner'), 10, 'goodwill');
  perform pg_temp.eq((select count(*)::int from public.credit_lots where company_id = pg_temp.co('owner')
    and source = 'adjustment' and remaining = 10 and expires_at = now() + interval '12 months'), 1, 'added lot');
  update public.credit_lots set expires_at = now() + interval '1 month'
   where company_id = pg_temp.co('owner') and source = 'adjustment';
  perform public.credit_adjust(pg_temp.co('owner'), -15, 'chargeback');
  perform pg_temp.eq((select remaining from public.credit_lots where company_id = pg_temp.co('owner') and source = 'adjustment'), 0, 'earliest first');
  perform pg_temp.eq((select remaining from public.credit_lots where company_id = pg_temp.co('owner') and source = 'purchase'), 95, 'then the next');
  perform pg_temp.eq((select count(*)::int from public.credit_spends where company_id = pg_temp.co('owner')
    and action = 'adjustment' and status = 'captured' and credits = 15 and note = 'chargeback'), 1, 'recorded spend');
  begin
    perform public.credit_adjust(pg_temp.co('owner'), -96, 'too much');
    v_state := 'OK';
  exception when sqlstate 'PT402' then v_state := 'refused';
  end;
  perform pg_temp.eq(v_state, 'refused', 'below zero');
  perform pg_temp.eq((select sum(remaining)::int from public.credit_lots where company_id = pg_temp.co('owner')), 95, 'unchanged');

  -- A company with an order cannot be deleted.
  begin
    delete from public.companies where id = pg_temp.co('owner');
    v_state := 'deleted';
  exception when foreign_key_violation or restrict_violation then v_state := 'refused';
  end;
  perform pg_temp.eq(v_state, 'refused', 'delete company with orders');
end $$;

rollback;
\echo 'ALL CHECKS PASSED'
