-- Collect once (Phase 8, plan 08-01): the moment a shipment's shipping bill
-- number is saved, the database creates its IGST row and its BRC row, from any
-- write path (app, CSV import, CA definer function, seeds). One backfill covers
-- shipments that already have a bill. Also the two link columns later plans
-- need: BRC row -> invoice, shipment -> buyer, each guarded so a link cannot
-- cross companies or shipments. Check: scripts/sql/check_collect_once.sql.
--
-- Owner decision (Task 1, option a): "one per shipment" holds for auto rows only
-- (partial unique index), the IGST bill date is shipments.date, no auto IGST row
-- when the company already holds a claim for the same bill number, an
-- auto_created marker rather than a new refund_status, the BRC row takes its
-- currency from shipments.value_currency, and RoDTEP gets no row (its claim
-- state is the shipment row). No amount, ARN, BRC/FIRC number or realisation
-- date is invented, and no date arithmetic happens here: the realisation
-- deadline is derived in the browser by src/lib/brc.ts only.
--
-- Undo after the push: delete rows where auto_created is true (this also
-- deletes anything a user typed into them).

-- ---------------------------------------------------------------------------
-- IGST: placeholders carry no amount.
-- ---------------------------------------------------------------------------
alter table public.igst_claims
  alter column invoice_value drop not null,
  alter column igst_paid drop not null,
  add column auto_created boolean not null default false;

create unique index igst_claims_one_auto_per_shipment
  on public.igst_claims (shipment_id) where auto_created;

-- ---------------------------------------------------------------------------
-- BRC: the 'USD' default must not assert a currency nobody entered, so the
-- columns may be empty. invoice_id is the D-04 link to the invoice.
-- ---------------------------------------------------------------------------
alter table public.brc_firc_records
  alter column invoice_amount drop not null,
  alter column invoice_currency drop not null,
  add column auto_created boolean not null default false,
  add column invoice_id uuid references public.invoices (id) on delete set null;

create unique index brc_firc_records_one_auto_per_shipment
  on public.brc_firc_records (shipment_id) where auto_created;

-- D-15: a shipment's buyer.
alter table public.shipments
  add column buyer_id uuid references public.buyers (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Link guards. FKs ignore RLS and policies are OR-ed, so neither can tell a
-- same-company, same-shipment link from any other (D-04: the database enforces
-- what the picker shows). Definer so the lookup is not filtered by the writer's
-- RLS. A row is re-checked only when its link or shipment changes, so editing
-- another field of a linked row never trips over an invoice moved later.
-- ---------------------------------------------------------------------------
create function public.brc_invoice_link_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.invoice_id is null then return new; end if;
  if tg_op = 'UPDATE'
     and new.invoice_id is not distinct from old.invoice_id
     and new.shipment_id is not distinct from old.shipment_id then
    return new;
  end if;
  if not exists (select 1 from public.invoices i
                  where i.id = new.invoice_id
                    and i.company_id = new.company_id
                    and i.shipment_id = new.shipment_id) then
    raise exception 'That invoice is not on this shipment' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger brc_invoice_link_guard before insert or update on public.brc_firc_records
  for each row execute function public.brc_invoice_link_guard();

create function public.shipment_buyer_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.buyer_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.buyer_id is not distinct from old.buyer_id then return new; end if;
  if not exists (select 1 from public.buyers b
                  where b.id = new.buyer_id and b.company_id = new.company_id) then
    raise exception 'That buyer is not on this account' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger shipment_buyer_guard before insert or update of buyer_id on public.shipments
  for each row execute function public.shipment_buyer_guard();

revoke all on function public.brc_invoice_link_guard() from public, anon, authenticated;
revoke all on function public.shipment_buyer_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The trigger. SECURITY DEFINER so the rows appear even for a user the billing
-- lock would stop from writing them; the user still cannot edit them until the
-- recovery tools are unlocked. It inserts only the shipment row's own company
-- and id, and never raises: a failed placeholder must not fail the user's
-- shipment save (guards plus ON CONFLICT DO NOTHING on every insert).
-- ---------------------------------------------------------------------------
create function public.collect_once_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.sb_key(new.shipping_bill_no) is null then return null; end if;
  -- Only when a bill number first appears or really changes.
  if tg_op = 'UPDATE'
     and public.sb_key(old.shipping_bill_no) is not distinct from public.sb_key(new.shipping_bill_no) then
    return null;
  end if;

  insert into public.igst_claims (company_id, shipment_id, shipping_bill_no, shipping_bill_date, hs_code, auto_created)
  select new.company_id, new.id, new.shipping_bill_no, new.date, new.hs_code, true
   where not exists (select 1 from public.igst_claims c
                      where c.company_id = new.company_id
                        and (c.shipment_id = new.id
                             or public.sb_key(c.shipping_bill_no) = public.sb_key(new.shipping_bill_no)))
  on conflict do nothing;

  insert into public.brc_firc_records (company_id, shipment_id, invoice_currency, auto_created)
  select new.company_id, new.id, new.value_currency, true
   where not exists (select 1 from public.brc_firc_records b where b.shipment_id = new.id)
  on conflict do nothing;

  return null;
end $$;

create trigger collect_once_rows after insert or update of shipping_bill_no on public.shipments
  for each row execute function public.collect_once_rows();

revoke all on function public.collect_once_rows() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- A CA creating a client shipment must not see the auto rows logged as the CA
-- firm's entries. Same body as 20261207000002, plus one early return.
-- to_jsonb because shipments and the licence tables have no auto_created.
-- ---------------------------------------------------------------------------
create or replace function public.ca_log_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_co uuid;
  v_old jsonb;
  v_new jsonb := to_jsonb(new);
  v_claim constant text[] := array['rodtep_claimed', 'rodtep_claim_date', 'rodtep_claim_status', 'rodtep_claim_note'];
begin
  if tg_op = 'INSERT' and coalesce((v_new->>'auto_created')::boolean, false) then
    return null;
  end if;
  select p.company_id into v_co from public.user_profiles p where p.id = v_uid;
  if v_co is null or v_co = new.company_id then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
  end if;
  if tg_table_name = 'shipments' then
    select jsonb_object_agg(k, v_old->k), jsonb_object_agg(k, v_new->k) into v_old, v_new from unnest(v_claim) k;
    if v_old = v_new then
      return null;
    end if;
  end if;
  insert into public.ca_change_log
    (client_company_id, ca_company_id, ca_display_name, user_id, table_name, row_id, op, old, new)
  values
    (new.company_id, v_co, (select c.name from public.companies c where c.id = v_co),
     v_uid, tg_table_name, new.id, tg_op, v_old, v_new);
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- One-time backfill (D-02): billed shipments that have no rows get one IGST and
-- one BRC row under the same guards as the trigger, so a second run adds
-- nothing. Two shipments of one company with the same bill share one IGST row
-- (the earliest), as the trigger would have done. A function so the check can
-- run the very same statements again; nobody but the owner role can call it.
-- ---------------------------------------------------------------------------
create function public.collect_once_backfill() returns integer
language plpgsql security definer set search_path = '' as $$
declare n_igst integer; n_brc integer;
begin
  insert into public.igst_claims (company_id, shipment_id, shipping_bill_no, shipping_bill_date, hs_code, auto_created)
  select distinct on (s.company_id, public.sb_key(s.shipping_bill_no))
         s.company_id, s.id, s.shipping_bill_no, s.date, s.hs_code, true
    from public.shipments s
   where public.sb_key(s.shipping_bill_no) is not null
     and not exists (select 1 from public.igst_claims c
                      where c.company_id = s.company_id
                        and (c.shipment_id = s.id
                             or public.sb_key(c.shipping_bill_no) = public.sb_key(s.shipping_bill_no)))
   order by s.company_id, public.sb_key(s.shipping_bill_no), s.created_at, s.id
  on conflict do nothing;
  get diagnostics n_igst = row_count;

  insert into public.brc_firc_records (company_id, shipment_id, invoice_currency, auto_created)
  select s.company_id, s.id, s.value_currency, true
    from public.shipments s
   where public.sb_key(s.shipping_bill_no) is not null
     and not exists (select 1 from public.brc_firc_records b where b.shipment_id = s.id)
  on conflict do nothing;
  get diagnostics n_brc = row_count;

  return n_igst + n_brc;
end $$;

revoke all on function public.collect_once_backfill() from public, anon, authenticated;

select public.collect_once_backfill();
