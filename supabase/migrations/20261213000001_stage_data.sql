-- Phase 9: LEO date, EGM, EDPMS closure and the rupee value on a shipment.
-- Additive only, no backfill.

alter table public.shipments
  add column leo_date date,
  add column egm_date date,
  add column egm_no text,
  add column edpms_closed_on date,
  add column edpms_closed_how text,
  add column edpms_closure_ref text,
  add column sb_value_inr numeric(14,2),
  add constraint shipments_egm_no_check check (char_length(egm_no) between 1 and 40),
  add constraint shipments_edpms_closed_how_check check (edpms_closed_how in ('bank_marked_off', 'exporter_declaration')),
  add constraint shipments_edpms_closure_pair_check check ((edpms_closed_on is null) = (edpms_closed_how is null)),
  add constraint shipments_edpms_closure_ref_check check (char_length(edpms_closure_ref) <= 200),
  add constraint shipments_edpms_ref_needs_closure_check check (edpms_closure_ref is null or edpms_closed_on is not null),
  add constraint shipments_sb_value_inr_check check (sb_value_inr > 0);

-- ---------------------------------------------------------------------------
-- Rules for every writer. Each is checked only when a column it reads is set or
-- changed, so an unrelated edit never trips on older data. Clearing a closure
-- is always allowed. No exchange rate is ever applied to the Rs 10 lakh limit.
-- ---------------------------------------------------------------------------
create function public.shipment_stage_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_inr numeric;
begin
  if new.leo_date is not null and public.sb_key(new.shipping_bill_no) is null
     and (tg_op = 'INSERT' or new.leo_date is distinct from old.leo_date
          or new.shipping_bill_no is distinct from old.shipping_bill_no) then
    raise exception 'Add the shipping bill before the LEO date' using errcode = '23514';
  end if;

  if new.edpms_closed_on is not null
     and (tg_op = 'INSERT'
          or new.edpms_closed_on is distinct from old.edpms_closed_on
          or new.edpms_closed_how is distinct from old.edpms_closed_how
          or new.sb_value_inr is distinct from old.sb_value_inr
          or new.shipping_bill_no is distinct from old.shipping_bill_no) then
    if public.sb_key(new.shipping_bill_no) is null then
      raise exception 'Add the shipping bill before recording a closure' using errcode = '23514';
    end if;
    if not exists (select 1 from public.brc_firc_records b
                    where b.shipment_id = new.id and b.status = 'realized') then
      raise exception 'Mark the BRC realised before recording a closure' using errcode = '23514';
    end if;
    if new.edpms_closed_how = 'exporter_declaration' then
      v_inr := case when upper(new.value_currency) = 'INR' then new.shipment_value else new.sb_value_inr end;
      if v_inr is null or v_inr > 1000000 then
        raise exception 'A declaration closure needs a rupee value of Rs 10 lakh or less' using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end $$;

create trigger shipment_stage_guard before insert or update on public.shipments
  for each row execute function public.shipment_stage_guard();

revoke all on function public.shipment_stage_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- CAs cannot update shipments. This writes the stage columns only, on clients
-- with the data-entry grant (D-16). Fixed column list, all rows or none.
-- ---------------------------------------------------------------------------
create function public.ca_set_shipment_stage(p_shipments uuid[], p_fields jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_want integer := (select count(distinct i) from unnest(p_shipments) i);
  v_done integer;
begin
  if cardinality(p_shipments) > 200 then
    raise exception 'Too many shipments (200 at most)' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_fields) k
              where k <> all (array['leo_date', 'egm_date', 'egm_no', 'edpms_closed_on', 'edpms_closed_how',
                                    'edpms_closure_ref', 'sb_value_inr', 'rodtep_rate', 'rodtep_match_type'])) then
    raise exception 'That field cannot be changed here' using errcode = '22023';
  end if;
  -- A re-dated rate travels only with its new LEO date, one shipment at a time (D-04).
  if (p_fields ? 'rodtep_rate' or p_fields ? 'rodtep_match_type')
     and not (p_fields ? 'leo_date' and v_want = 1) then
    raise exception 'A rate is set only with the LEO date of one shipment' using errcode = '22023';
  end if;

  update public.shipments s set
    leo_date          = case when p_fields ? 'leo_date' then (p_fields->>'leo_date')::date else s.leo_date end,
    egm_date          = case when p_fields ? 'egm_date' then (p_fields->>'egm_date')::date else s.egm_date end,
    egm_no            = case when p_fields ? 'egm_no' then p_fields->>'egm_no' else s.egm_no end,
    edpms_closed_on   = case when p_fields ? 'edpms_closed_on' then (p_fields->>'edpms_closed_on')::date else s.edpms_closed_on end,
    edpms_closed_how  = case when p_fields ? 'edpms_closed_how' then p_fields->>'edpms_closed_how' else s.edpms_closed_how end,
    edpms_closure_ref = case when p_fields ? 'edpms_closure_ref' then p_fields->>'edpms_closure_ref' else s.edpms_closure_ref end,
    sb_value_inr      = case when p_fields ? 'sb_value_inr' then (p_fields->>'sb_value_inr')::numeric else s.sb_value_inr end,
    rodtep_rate       = case when p_fields ? 'rodtep_rate' then (p_fields->>'rodtep_rate')::numeric else s.rodtep_rate end,
    rodtep_match_type = case when p_fields ? 'rodtep_match_type' then p_fields->>'rodtep_match_type' else s.rodtep_match_type end
  where s.id = any (p_shipments)
    and s.company_id in (select public.ca_writable_client_ids());
  get diagnostics v_done = row_count;

  if v_done = 0 or v_done <> v_want then
    raise exception 'No access to change this shipment' using errcode = 'P0002';
  end if;
end $$;

revoke all on function public.ca_set_shipment_stage(uuid[], jsonb) from public, anon;
grant execute on function public.ca_set_shipment_stage(uuid[], jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- The change log also records the stage and rate columns. Same body as
-- 20261212000001 except the logged shipments column list.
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
  v_logged constant text[] := array['rodtep_claimed', 'rodtep_claim_date', 'rodtep_claim_status', 'rodtep_claim_note',
    'leo_date', 'egm_date', 'egm_no', 'edpms_closed_on', 'edpms_closed_how', 'edpms_closure_ref',
    'sb_value_inr', 'rodtep_rate', 'rodtep_match_type'];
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
    select jsonb_object_agg(k, v_old->k), jsonb_object_agg(k, v_new->k) into v_old, v_new from unnest(v_logged) k;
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
