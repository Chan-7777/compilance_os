-- Collect once (Phase 8, plan 08-01): the moment a shipment's shipping bill
-- number is saved, the database creates its IGST row, from any write path
-- (app, CSV import, CA definer function, seeds). Check:
-- scripts/sql/check_collect_once.sql.
--
-- Owner decision (Task 1, option a): "one per shipment" holds for auto rows only
-- (partial unique index), the bill date is shipments.date, no auto row when the
-- company already holds a claim for the same bill number, an auto_created marker
-- rather than a new refund_status, and RoDTEP gets no row (its claim state is
-- the shipment row). No amounts, ARN or dates are invented, and no date
-- arithmetic happens here: the realisation deadline is derived in the browser
-- by src/lib/brc.ts only.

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
-- The trigger. SECURITY DEFINER so the rows appear even for a user the billing
-- lock would stop from writing them; the user still cannot edit them until the
-- recovery tools are unlocked. It never raises: a failed placeholder must not
-- fail the user's shipment save.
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

  return null;
end $$;

create trigger collect_once_rows after insert or update of shipping_bill_no on public.shipments
  for each row execute function public.collect_once_rows();

revoke all on function public.collect_once_rows() from public, anon, authenticated;
