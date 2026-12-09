-- Prepaid credits (Phase 7, plan 07-06): payment orders, the apply-once purchase,
-- the support adjustment and purchase history. Money is integer paise.

create table public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  -- RESTRICT: a company with money records cannot be removed by cascade.
  company_id uuid not null references public.companies(id) on delete restrict,
  user_id uuid not null,
  packs integer not null check (packs between 1 and 10),
  credits integer not null check (credits > 0),
  base_paise integer not null check (base_paise > 0),
  gst_paise integer not null check (gst_paise >= 0),
  amount_paise integer not null check (amount_paise = base_paise + gst_paise),
  currency text not null default 'INR' check (currency = 'INR'),
  buyer_gstin text check (buyer_gstin ~ '^[0-9A-Z]{15}$'),
  test_mode boolean not null,
  razorpay_link_id text unique,
  razorpay_payment_id text unique,
  status text not null default 'created' check (status in ('created', 'paid', 'mismatch', 'failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index payment_orders_company_idx on public.payment_orders (company_id, created_at desc);
alter table public.payment_orders enable row level security;
revoke all on public.payment_orders from anon, authenticated;

-- Why support changed a balance.
alter table public.credit_lots add column note text;
alter table public.credit_spends add column note text;

-- The only way a payment adds credits. The order row lock makes replayed and
-- parallel deliveries add nothing.
create function public.credit_apply_purchase(p_order uuid, p_payment_id text, p_link_id text,
                                             p_amount integer, p_currency text)
returns text language plpgsql security definer set search_path = '' as $$
declare o public.payment_orders;
begin
  select * into o from public.payment_orders where id = p_order for update;
  if not found then return 'unknown'; end if;
  if o.status = 'paid' then return 'duplicate'; end if;
  if o.status = 'mismatch' then return 'mismatch'; end if;
  if p_amount is distinct from o.amount_paise or p_currency is distinct from o.currency
     or p_link_id is distinct from o.razorpay_link_id then
    update public.payment_orders set status = 'mismatch' where id = p_order;
    return 'mismatch';
  end if;

  update public.payment_orders set status = 'paid', razorpay_payment_id = p_payment_id, paid_at = now()
   where id = p_order;
  insert into public.credit_accounts (company_id) values (o.company_id) on conflict do nothing;
  update public.credit_accounts
     set first_purchase_at = coalesce(first_purchase_at, now()),
         recovery_unlocked_at = coalesce(recovery_unlocked_at, now())
   where company_id = o.company_id;
  insert into public.credit_lots (company_id, source, granted, remaining, expires_at)
  values (o.company_id, 'purchase', o.credits, o.credits, now() + interval '12 months');
  return 'applied';
end $$;

-- Support only (a bank chargeback, a goodwill credit). Taking credits away uses
-- paid or adjusted credits, never the free ones, earliest expiry first.
create function public.credit_adjust(p_company uuid, p_credits integer, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_need integer := -p_credits; v_id uuid; r record; v_take integer;
begin
  if p_credits = 0 or coalesce(btrim(p_reason), '') = '' then
    raise exception 'A non-zero number of credits and a reason are needed';
  end if;
  insert into public.credit_accounts (company_id) values (p_company) on conflict do nothing;
  perform 1 from public.credit_accounts where company_id = p_company for update;
  if p_credits > 0 then
    insert into public.credit_lots (company_id, source, granted, remaining, expires_at, note)
    values (p_company, 'adjustment', p_credits, p_credits, now() + interval '12 months', p_reason);
    return;
  end if;

  insert into public.credit_spends (company_id, actor_user_id, action, credits, status,
                                    idempotency_key, settled_at, note)
  values (p_company, '00000000-0000-0000-0000-000000000000', 'adjustment', v_need, 'captured',
          gen_random_uuid()::text, now(), p_reason)
  returning id into v_id;
  for r in select id, remaining from public.credit_lots
            where company_id = p_company and remaining > 0 and usable_for is null
              and (expires_at is null or expires_at > now())
            order by expires_at nulls last, created_at, id
  loop
    exit when v_need = 0;
    v_take := least(r.remaining, v_need);
    update public.credit_lots set remaining = remaining - v_take where id = r.id;
    insert into public.credit_spend_lots values (v_id, r.id, v_take);
    v_need := v_need - v_take;
  end loop;
  if v_need > 0 then
    raise sqlstate 'PT402' using message = 'Not enough credits', hint = 'NOT_ENOUGH_CREDITS';
  end if;
end $$;

-- credit_summary() gains the paid orders, for owners and admins.
alter function public.credit_summary() rename to credit_summary_base;
revoke all on function public.credit_summary_base() from public, anon, authenticated;

create function public.credit_summary() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_result jsonb := public.credit_summary_base();
begin
  if v_result is null then return null; end if;
  return v_result || jsonb_build_object('orders', (
    select coalesce(jsonb_agg(to_jsonb(o) order by o.paid_at desc), '[]'::jsonb) from (
      select p.paid_at, p.packs, p.credits, p.base_paise, p.gst_paise, p.amount_paise,
             p.buyer_gstin, p.razorpay_payment_id
        from public.payment_orders p
        join public.user_profiles u on u.company_id = p.company_id
       where u.id = auth.uid() and u.role in ('owner', 'admin') and p.status = 'paid'
       order by p.paid_at desc limit 50) o));
end $$;

revoke all on function public.credit_summary() from public, anon;
grant execute on function public.credit_summary() to authenticated;

revoke all on function public.credit_apply_purchase(uuid, text, text, integer, text),
  public.credit_adjust(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.credit_apply_purchase(uuid, text, text, integer, text),
  public.credit_adjust(uuid, integer, text) to service_role;
-- razorpay-create-link checks the buyer's GSTIN with the same rule as the database.
grant execute on function public.gstin_valid(text) to service_role;
