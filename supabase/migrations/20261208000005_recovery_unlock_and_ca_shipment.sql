-- Prepaid credits (Phase 7, plan 07-07): recovery tools are locked until money
-- is spent on the account, and a CA can create a client shipment at the CA's
-- own cost. Billing is still OFF. Check: scripts/sql/check_ca_write.sql.

create function public.recovery_allowed(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not (select enforced from public.billing_settings)
      or exists (select 1 from public.credit_accounts
                  where company_id = p_company and recovery_unlocked_at is not null)
$$;
revoke all on function public.recovery_allowed(uuid) from public, anon;
grant execute on function public.recovery_allowed(uuid) to authenticated, service_role;

-- Restrictive: AND-ed with the owner and CA rules. The row's company decides,
-- not the writer's. No delete rule: removing your own data stays open (D-22).
do $$
declare t text;
begin
  foreach t in array array['igst_claims', 'brc_firc_records', 'aa_licenses', 'epcg_licenses'] loop
    execute format('create policy %I on public.%I as restrictive for insert to authenticated
                      with check (public.recovery_allowed(company_id))', t || '_unlocked_insert', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated
                      using (public.recovery_allowed(company_id))
                      with check (public.recovery_allowed(company_id))', t || '_unlocked_update', t);
  end loop;
end $$;

-- RoDTEP claim status lives on shipments. Covers ca_set_rodtep_claim too.
create function public.rodtep_claim_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.rodtep_claimed, new.rodtep_claim_date, new.rodtep_claim_status, new.rodtep_claim_note)
       is not distinct from
       (old.rodtep_claimed, old.rodtep_claim_date, old.rodtep_claim_status, old.rodtep_claim_note) then
      return new;
    end if;
  elsif new.rodtep_claimed is not true and new.rodtep_claim_date is null
        and new.rodtep_claim_status = 'unclaimed' and new.rodtep_claim_note is null then
    return new;
  end if;
  if public.is_support() or public.recovery_allowed(new.company_id) then return new; end if;
  raise sqlstate 'PT402' using message = 'Buy credits to use the recovery tools', hint = 'RECOVERY_LOCKED';
end $$;

create trigger rodtep_claim_lock before insert or update on public.shipments
  for each row execute function public.rodtep_claim_lock();

-- 07-03's charge rule, plus the CA path: a client's shipment is always charged
-- to the CA's own balance, and purchased credit unlocks the client (D-08, D-17).
create or replace function public.charge_new_shipment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_signup date; v_spend uuid; v_ca boolean;
        v_key text := public.sb_key(new.shipping_bill_no);
begin
  new.billing := 'not_billed';
  if not (select enforced from public.billing_settings) then return new; end if;
  if auth.uid() is null then
    if public.is_support() then return new; end if;
    raise sqlstate 'PT403' using message = 'A shipment is added by a signed-in user', hint = 'SIGNED_IN_ONLY';
  end if;

  select p.company_id, (c.created_at at time zone 'Asia/Kolkata')::date into v_company, v_signup
    from public.user_profiles p join public.companies c on c.id = p.company_id
   where p.id = auth.uid();
  v_ca := new.company_id is distinct from v_company;
  if v_ca and not exists (select 1 from public.ca_writable_client_ids() i where i = new.company_id) then
    raise sqlstate 'PT403' using message = 'You can view but not make changes', hint = 'VIEW_ONLY';
  end if;
  if not exists (select 1 from public.user_profiles
                  where id = auth.uid() and role in ('owner', 'admin')) then
    raise sqlstate 'PT403' using message = 'You can view but not make changes', hint = 'VIEW_ONLY';
  end if;

  if not v_ca then
    -- A retried free import has no spend to collide with, so look at the row.
    if exists (select 1 from public.shipments where company_id = v_company
                and client_request_id = new.client_request_id and billing = 'free_import') then
      raise sqlstate 'PT409' using message = 'This request was already made', hint = 'DUPLICATE_REQUEST';
    end if;
    if v_key is not null and new.date < v_signup then
      insert into public.free_import_claims (company_id, sb_key, shipment_id)
      values (v_company, v_key, new.id) on conflict do nothing;
      if found then
        new.billing := 'free_import';
        return new;
      end if;
    end if;
  end if;

  v_spend := public.credit_hold(v_company, auth.uid(), 'shipment',
                                coalesce(new.client_request_id, new.id)::text,
                                case when v_ca then new.company_id end);
  perform public.credit_capture(v_spend);
  new.billing := 'charged';

  if v_ca and exists (select 1 from public.credit_spend_lots sl
                        join public.credit_lots l on l.id = sl.lot_id
                       where sl.spend_id = v_spend and l.source = 'purchase') then
    insert into public.credit_accounts (company_id, recovery_unlocked_at)
    values (new.company_id, now())
    on conflict (company_id) do update
      set recovery_unlocked_at = coalesce(public.credit_accounts.recovery_unlocked_at, now());
  end if;
  return new;
end $$;

-- The only CA shipment path: there is no CA policy on shipments. Only the Add
-- Shipment columns are taken from p_fields.
create function public.ca_create_client_shipment(p_client uuid, p_request_id uuid, p_fields jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_co uuid; s public.shipments;
begin
  if p_request_id is null or p_client is null
     or not exists (select 1 from public.ca_writable_client_ids() i where i = p_client) then
    raise sqlstate 'PT403' using message = 'You can view but not make changes', hint = 'VIEW_ONLY';
  end if;
  select company_id into v_co from public.user_profiles where id = auth.uid();

  insert into public.shipments (company_id, client_request_id, name, product, country, date,
    hs_code, shipment_value, value_currency, buyer_name, shipping_bill_no, rodtep_rate, rodtep_match_type)
  select p_client, p_request_id, f.name, f.product, f.country, f.date,
    f.hs_code, f.shipment_value, coalesce(f.value_currency, 'INR'), f.buyer_name,
    f.shipping_bill_no, f.rodtep_rate, f.rodtep_match_type
    from jsonb_populate_record(null::public.shipments, p_fields) f
  returning * into s;

  insert into public.ca_change_log
    (client_company_id, ca_company_id, ca_display_name, user_id, table_name, row_id, op, new)
  values
    (p_client, v_co, (select name from public.companies where id = v_co),
     auth.uid(), 'shipments', s.id, 'INSERT', jsonb_strip_nulls(jsonb_build_object(
       'name', s.name, 'product', s.product, 'country', s.country, 'date', s.date,
       'shipping_bill_no', s.shipping_bill_no, 'shipment_value', s.shipment_value)));
  return s.id;
end $$;
revoke all on function public.ca_create_client_shipment(uuid, uuid, jsonb) from public, anon;
grant execute on function public.ca_create_client_shipment(uuid, uuid, jsonb) to authenticated;

revoke all on function public.rodtep_claim_lock() from public, anon, authenticated, service_role;
