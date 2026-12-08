-- Prepaid credits (Phase 7, plan 07-03): which new shipments are free, what can
-- be edited afterwards, and the free grant. Billing is still OFF.

alter table public.shipments
  add column billing text not null default 'not_billed'
    check (billing in ('not_billed', 'free_import', 'charged')),
  add column client_request_id uuid;
create unique index shipments_request_idx on public.shipments (company_id, client_request_id);

-- One free import per shipping bill number per company. No foreign key to
-- shipments: a claim outlives the row (D-25).
create table public.free_import_claims (
  company_id uuid not null references public.companies(id) on delete cascade,
  sb_key text not null,
  shipment_id uuid,
  created_at timestamptz not null default now(),
  primary key (company_id, sb_key)
);

-- Hashes of who already had the free grant. No foreign key: survives deletion.
create table public.free_grant_claims (
  claim_type text not null check (claim_type in ('email', 'pan', 'iec')),
  claim_hash text not null,
  company_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (claim_type, claim_hash)
);

alter table public.free_import_claims enable row level security;
alter table public.free_grant_claims enable row level security;
revoke all on public.free_import_claims, public.free_grant_claims from anon, authenticated;

create function public.sb_key(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(p, '\s', '', 'g')), '')
$$;

-- True for the database owner (support, seeds). Reads the API's SET ROLE, which
-- a SECURITY DEFINER function does not change; current_user would.
create function public.is_support() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('role', true), 'none'), session_user::text)
         in ('postgres', 'supabase_admin')
$$;

-- The same rules as src/lib/gstin.ts validateGstin (without the state-name check).
create function public.gstin_valid(p text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  g text := upper(regexp_replace(coalesce(p, ''), '^\s+|\s+$', '', 'g'));
  alphabet constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  total integer := 0; product integer;
begin
  if g !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$' then return false; end if;
  if not (left(g, 2)::integer between 1 and 38 or left(g, 2) = '97') then return false; end if;
  for i in 1..14 loop
    product := (strpos(alphabet, substr(g, i, 1)) - 1) * (case when i % 2 = 1 then 1 else 2 end);
    total := total + product / 36 + product % 36;
  end loop;
  return substr(g, 15, 1) = substr(alphabet, (36 - total % 36) % 36 + 1, 1);
end $$;

-- A PAN (the IEC since GST) or a 10-digit pre-GST IEC.
create function public.iec_valid(p text) returns boolean
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p, ''), '^\s+|\s+$', '', 'g'))
         ~ '^([A-Z]{5}[0-9]{4}[A-Z]|[0-9]{10})$'
$$;

-- 10 shipment credits and 3 AI credits, once per email, for a confirmed owner (D-04).
create function public.credit_ensure_free_grant(p_company uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text; v_local text; v_domain text;
begin
  select lower(btrim(u.email)) into v_email
    from public.user_profiles p join auth.users u on u.id = p.id
   where p.id = p_user and p.company_id = p_company and p.role = 'owner'
     and u.email_confirmed_at is not null;
  if v_email is null then return; end if;

  v_domain := split_part(v_email, '@', 2);
  v_local := split_part(split_part(v_email, '@', 1), '+', 1);
  if v_domain in ('gmail.com', 'googlemail.com') then
    v_local := replace(v_local, '.', ''); v_domain := 'gmail.com';
  end if;

  insert into public.free_grant_claims (claim_type, claim_hash, company_id)
  values ('email', encode(sha256(convert_to(v_local || '@' || v_domain, 'UTF8')), 'hex'), p_company)
  on conflict do nothing;
  if not found then return; end if;

  insert into public.credit_lots (company_id, source, usable_for, granted, remaining)
  values (p_company, 'free', 'shipment', 10, 10), (p_company, 'free', 'ai', 3, 3);
end $$;

create or replace function public.credit_hold(p_company uuid, p_actor uuid, p_action text, p_key text,
                                   p_beneficiary uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_need integer := public.credit_cost(p_action); v_id uuid; r record; v_take integer;
        v_gstin text; v_iec text; v_type text; v_value text; v_hash text;
        v_unidentified integer := 0; v_pan_used boolean := false;
begin
  if not exists (select 1 from public.user_profiles
                  where id = p_actor and company_id = p_company and role in ('owner', 'admin')) then
    raise sqlstate 'PT403' using message = 'You can view but not make changes', hint = 'VIEW_ONLY';
  end if;
  if not (select enforced from public.billing_settings) then return null; end if;

  -- One account row per company; locking it serialises that company's spends.
  insert into public.credit_accounts (company_id) values (p_company) on conflict do nothing;
  perform 1 from public.credit_accounts where company_id = p_company for update;
  perform public.credit_release_stale(p_company);
  perform public.credit_ensure_free_grant(p_company, p_actor);

  -- Who the free credits belong to: the PAN inside a valid GSTIN or IEC, or a
  -- numeric pre-GST IEC (D-21, D-26).
  select upper(regexp_replace(gstin, '\s', '', 'g')), upper(regexp_replace(iec, '\s', '', 'g'))
    into v_gstin, v_iec from public.companies where id = p_company;
  if public.gstin_valid(v_gstin) then
    v_type := 'pan'; v_value := substr(v_gstin, 3, 10);
  elsif public.iec_valid(v_iec) then
    v_type := case when v_iec ~ '^[0-9]{10}$' then 'iec' else 'pan' end; v_value := v_iec;
  end if;
  v_hash := encode(sha256(convert_to(v_value, 'UTF8')), 'hex');

  if exists (select 1 from public.credit_spends
              where company_id = p_company and idempotency_key = p_key and status <> 'released') then
    raise sqlstate 'PT409' using message = 'This request was already made', hint = 'DUPLICATE_REQUEST';
  end if;

  insert into public.credit_spends (company_id, actor_user_id, action, credits, status,
                                    idempotency_key, beneficiary_company_id)
  values (p_company, p_actor, p_action, v_need, 'held', p_key, p_beneficiary)
  returning id into v_id;

  for r in select id, remaining, source from public.credit_lots
            where company_id = p_company and remaining > 0
              and (expires_at is null or expires_at > now())
              and (usable_for is null or usable_for = public.credit_bucket(p_action))
            order by (usable_for is null), expires_at nulls last, created_at, id
  loop
    exit when v_need = 0;
    if r.source = 'free' then
      if v_type is null then
        v_unidentified := v_unidentified + r.remaining;
        continue;
      end if;
      insert into public.free_grant_claims (claim_type, claim_hash, company_id)
      values (v_type, v_hash, p_company) on conflict do nothing;
      if (select company_id from public.free_grant_claims
           where claim_type = v_type and claim_hash = v_hash) <> p_company then
        v_pan_used := true;
        continue;
      end if;
    end if;
    v_take := least(r.remaining, v_need);
    update public.credit_lots set remaining = remaining - v_take where id = r.id;
    insert into public.credit_spend_lots values (v_id, r.id, v_take);
    v_need := v_need - v_take;
  end loop;

  -- Any raise rolls back everything above.
  if v_need > 0 then
    if v_unidentified >= v_need then
      raise sqlstate 'PT422' using message = 'Add your GSTIN or IEC in Settings to use the free credits',
        hint = 'IEC_OR_GSTIN_NEEDED';
    end if;
    if v_pan_used then
      raise sqlstate 'PT402' using message = 'The free credits for this PAN were already used',
        hint = 'NOT_ENOUGH_CREDITS';
    end if;
    raise sqlstate 'PT402' using message = 'Not enough credits', hint = 'NOT_ENOUGH_CREDITS';
  end if;
  return v_id;
end $$;

create or replace function public.credit_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_next timestamptz; v_result jsonb;
begin
  select company_id into v_company from public.user_profiles where id = auth.uid();
  if v_company is null then return null; end if;
  perform public.credit_release_stale(v_company);
  perform public.credit_ensure_free_grant(v_company, auth.uid());

  select min(expires_at) into v_next from public.credit_lots
   where company_id = v_company and remaining > 0 and expires_at > now();

  with spendable as (
    select usable_for, remaining, expires_at from public.credit_lots
     where company_id = v_company and remaining > 0 and (expires_at is null or expires_at > now())
  )
  select jsonb_build_object(
    'balance', coalesce(sum(remaining), 0),
    'shipment_balance', coalesce(sum(remaining) filter (where usable_for is null or usable_for = 'shipment'), 0),
    'ai_balance', coalesce(sum(remaining) filter (where usable_for is null or usable_for = 'ai'), 0),
    'next_expiry_at', v_next,
    'next_expiry_credits', coalesce(sum(remaining) filter (where expires_at = v_next), 0)
  ) into v_result from spendable;

  return v_result || jsonb_build_object(
    'held', (select coalesce(sum(credits), 0) from public.credit_spends
              where company_id = v_company and status = 'held'),
    'recovery_unlocked', exists (select 1 from public.credit_accounts
              where company_id = v_company and recovery_unlocked_at is not null),
    'ever_bought', exists (select 1 from public.credit_accounts
              where company_id = v_company and first_purchase_at is not null),
    'spends', (select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at desc), '[]'::jsonb) from (
        select id, action, credits, status, created_at, settled_at from public.credit_spends
         where company_id = v_company order by created_at desc limit 50) s),
    'lots', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]'::jsonb) from (
        select id, source, usable_for, granted, remaining, expires_at, created_at from public.credit_lots
         where company_id = v_company order by created_at desc limit 50) l)
  );
end $$;

-- A new shipment: free for a past shipping bill, else 10 credits. The payer is
-- the signed-in user's own company.
create or replace function public.charge_new_shipment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_signup date; v_spend uuid; v_key text := public.sb_key(new.shipping_bill_no);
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
  if new.company_id is distinct from v_company then
    raise sqlstate 'PT403' using message = 'You can view but not make changes', hint = 'VIEW_ONLY';
  end if;
  if not exists (select 1 from public.user_profiles
                  where id = auth.uid() and role in ('owner', 'admin')) then
    raise sqlstate 'PT403' using message = 'You can view but not make changes', hint = 'VIEW_ONLY';
  end if;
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

  v_spend := public.credit_hold(v_company, auth.uid(), 'shipment',
                                coalesce(new.client_request_id, new.id)::text);
  perform public.credit_capture(v_spend);
  new.billing := 'charged';
  return new;
end $$;

-- What cannot change after the charge decision (D-25, D-27). Support can.
create function public.shipment_billing_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_support() then return new; end if;
  if new.billing is distinct from old.billing then
    raise sqlstate 'PT422' using message = 'The billing marker cannot be changed', hint = 'BILLING_LOCKED';
  end if;
  if old.billing = 'free_import'
     and (public.sb_key(new.shipping_bill_no) is distinct from public.sb_key(old.shipping_bill_no)
          or new.date >= (select (created_at at time zone 'Asia/Kolkata')::date
                            from public.companies where id = old.company_id)) then
    raise sqlstate 'PT422' using hint = 'FREE_IMPORT_LOCKED',
      message = 'A free import keeps its shipping bill number and a date before you signed up';
  end if;
  if old.billing = 'charged' and public.sb_key(old.shipping_bill_no) is not null
     and public.sb_key(new.shipping_bill_no) is distinct from public.sb_key(old.shipping_bill_no) then
    raise sqlstate 'PT422' using hint = 'SB_NUMBER_LOCKED',
      message = 'The shipping bill number cannot be changed. Contact support';
  end if;
  return new;
end $$;

create trigger shipment_billing_guard before update on public.shipments
  for each row execute function public.shipment_billing_guard();

-- The free-import rule reads the sign-up date, so a user cannot move it.
create function public.company_created_at_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_support() then new.created_at := old.created_at; end if;
  return new;
end $$;

create trigger company_created_at_guard before update on public.companies
  for each row execute function public.company_created_at_guard();

revoke all on function public.sb_key(text), public.is_support(), public.gstin_valid(text),
  public.iec_valid(text), public.credit_ensure_free_grant(uuid, uuid),
  public.shipment_billing_guard(), public.company_created_at_guard() from public, anon, authenticated;
revoke all on function public.credit_ensure_free_grant(uuid, uuid),
  public.shipment_billing_guard(), public.company_created_at_guard() from service_role;
