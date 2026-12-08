-- Prepaid credits (Phase 7, plan 07-02): the ledger, and the charge for a new
-- shipment. Billing is OFF until billing_settings.enforced is switched on
-- (plan 07-14). Credits are integers. The costs here must equal
-- CREDIT_PRICING.cost in supabase/functions/_shared/plans.ts.

create table public.billing_settings (
  id boolean primary key default true check (id),
  enforced boolean not null default false
);
insert into public.billing_settings default values;

create table public.credit_accounts (
  company_id uuid primary key references public.companies(id) on delete cascade,
  recovery_unlocked_at timestamptz,
  first_purchase_at timestamptz
);

create table public.credit_lots (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  source text not null check (source in ('free', 'purchase', 'adjustment')),
  usable_for text check (usable_for in ('shipment', 'ai')),
  granted integer not null check (granted > 0),
  remaining integer not null check (remaining >= 0 and remaining <= granted),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index credit_lots_company_idx on public.credit_lots (company_id);

create table public.credit_spends (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  actor_user_id uuid not null,
  action text not null check (action in ('shipment', 'ai_check', 'contract_review', 'adjustment')),
  credits integer not null check (credits > 0),
  status text not null check (status in ('held', 'captured', 'released')),
  idempotency_key text not null,
  beneficiary_company_id uuid references public.companies(id) on delete set null,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create unique index credit_spends_key_idx
  on public.credit_spends (company_id, idempotency_key) where status <> 'released';
create index credit_spends_company_idx on public.credit_spends (company_id, created_at desc);

create table public.credit_spend_lots (
  spend_id uuid not null references public.credit_spends(id) on delete cascade,
  lot_id uuid not null references public.credit_lots(id) on delete cascade,
  credits integer not null check (credits > 0),
  primary key (spend_id, lot_id)
);

alter table public.billing_settings enable row level security;
alter table public.credit_accounts enable row level security;
alter table public.credit_lots enable row level security;
alter table public.credit_spends enable row level security;
alter table public.credit_spend_lots enable row level security;
revoke all on public.billing_settings, public.credit_accounts, public.credit_lots,
  public.credit_spends, public.credit_spend_lots from anon, authenticated;

create function public.credit_cost(p_action text) returns integer
language plpgsql immutable set search_path = '' as $$
begin
  case p_action
    when 'shipment' then return 10;
    when 'ai_check' then return 1;
    when 'contract_review' then return 3;
    else raise exception 'Unknown credit action: %', p_action;
  end case;
end $$;

create function public.credit_bucket(p_action text) returns text
language sql immutable set search_path = '' as $$
  select case when p_action = 'shipment' then 'shipment' else 'ai' end
$$;

-- Puts a held spend's credits back into the lots they came from. Expiry is not
-- changed. A captured or already released spend is left alone.
create function public.credit_release(p_spend uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_company uuid;
begin
  select company_id into v_company from public.credit_spends where id = p_spend;
  perform 1 from public.credit_accounts where company_id = v_company for update;
  update public.credit_spends set status = 'released', settled_at = now()
   where id = p_spend and status = 'held';
  if not found then return false; end if;
  update public.credit_lots l set remaining = l.remaining + s.credits
    from public.credit_spend_lots s
   where s.spend_id = p_spend and s.lot_id = l.id;
  return true;
end $$;

-- A hold older than 15 minutes belongs to a call that never came back.
create function public.credit_release_stale(p_company uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from public.credit_spends
            where company_id = p_company and status = 'held'
              and created_at < now() - interval '15 minutes'
  loop
    perform public.credit_release(r.id);
  end loop;
end $$;

create function public.credit_hold(p_company uuid, p_actor uuid, p_action text, p_key text,
                                   p_beneficiary uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_need integer := public.credit_cost(p_action); v_id uuid; r record; v_take integer;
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

  if exists (select 1 from public.credit_spends
              where company_id = p_company and idempotency_key = p_key and status <> 'released') then
    raise sqlstate 'PT409' using message = 'This request was already made', hint = 'DUPLICATE_REQUEST';
  end if;

  insert into public.credit_spends (company_id, actor_user_id, action, credits, status,
                                    idempotency_key, beneficiary_company_id)
  values (p_company, p_actor, p_action, v_need, 'held', p_key, p_beneficiary)
  returning id into v_id;

  for r in select id, remaining from public.credit_lots
            where company_id = p_company and remaining > 0
              and (expires_at is null or expires_at > now())
              and (usable_for is null or usable_for = public.credit_bucket(p_action))
            order by (usable_for is null), expires_at nulls last, created_at, id
  loop
    exit when v_need = 0;
    v_take := least(r.remaining, v_need);
    update public.credit_lots set remaining = remaining - v_take where id = r.id;
    insert into public.credit_spend_lots values (v_id, r.id, v_take);
    v_need := v_need - v_take;
  end loop;

  -- Any raise rolls back everything above.
  if v_need > 0 then
    raise sqlstate 'PT402' using message = 'Not enough credits', hint = 'NOT_ENOUGH_CREDITS';
  end if;
  return v_id;
end $$;

create function public.credit_capture(p_spend uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.credit_accounts a
    join public.credit_spends s on s.company_id = a.company_id
   where s.id = p_spend for update of a;
  update public.credit_spends set status = 'captured', settled_at = now()
   where id = p_spend and status = 'held';
  return found;
end $$;

-- A new shipment costs credits. The payer is the signed-in user's own company,
-- never the company named in the row.
create function public.charge_new_shipment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_spend uuid;
begin
  if auth.uid() is null or not (select enforced from public.billing_settings) then
    return new;
  end if;
  select company_id into v_company from public.user_profiles where id = auth.uid();
  v_spend := public.credit_hold(v_company, auth.uid(), 'shipment', new.id::text);
  perform public.credit_capture(v_spend);
  return new;
end $$;

create trigger charge_new_shipment before insert on public.shipments
  for each row execute function public.charge_new_shipment();

-- The one read a client has: the signed-in user's own company.
create function public.credit_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_company uuid; v_next timestamptz; v_result jsonb;
begin
  select company_id into v_company from public.user_profiles where id = auth.uid();
  if v_company is null then return null; end if;
  perform public.credit_release_stale(v_company);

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

revoke all on function public.credit_summary() from public, anon;
grant execute on function public.credit_summary() to authenticated;

revoke all on function public.credit_release(uuid), public.credit_release_stale(uuid)
  from public, anon, authenticated;
grant execute on function public.credit_release(uuid), public.credit_release_stale(uuid) to service_role;

revoke all on function public.credit_cost(text), public.credit_bucket(text),
  public.credit_hold(uuid, uuid, text, text, uuid), public.credit_capture(uuid),
  public.charge_new_shipment() from public, anon, authenticated;
revoke all on function public.charge_new_shipment() from service_role;
grant execute on function public.credit_cost(text), public.credit_bucket(text),
  public.credit_hold(uuid, uuid, text, text, uuid), public.credit_capture(uuid) to service_role;
