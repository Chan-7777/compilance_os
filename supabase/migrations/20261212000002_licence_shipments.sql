-- Phase 8, plan 08-03 (COLL-07, D-16): an AA or EPCG obligation counts only the
-- shipments the user links to the licence, by id. Nothing is matched on a typed
-- licence number. One licence per shipment (owner decision, option a).
-- Additive; needs 20261207000001 (CA scope), 20261208000005 (recovery_allowed)
-- and 20261208000006 (can_write). Check: scripts/sql/check_licence_links.sql and
-- scripts/sql/check_viewer_role.sql (local stack). Not applied anywhere but local.
-- Undo: drop table public.licence_shipments; drop function public.licence_link_guard();

create table public.licence_shipments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  aa_license_id uuid references public.aa_licenses(id) on delete cascade,
  epcg_license_id uuid references public.epcg_licenses(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint licence_shipments_one_licence check (num_nonnulls(aa_license_id, epcg_license_id) = 1),
  -- A shipment counts toward one licence only (A6, option a).
  constraint licence_shipments_one_per_shipment unique (shipment_id)
);

create index idx_licence_shipments_company on public.licence_shipments (company_id);
create index idx_licence_shipments_aa on public.licence_shipments (aa_license_id) where aa_license_id is not null;
create index idx_licence_shipments_epcg on public.licence_shipments (epcg_license_id) where epcg_license_id is not null;

alter table public.licence_shipments enable row level security;

-- Links are added and removed, never edited. Not for anon.
revoke all on table public.licence_shipments from public, anon, authenticated;
grant select, insert, delete on table public.licence_shipments to authenticated;
grant all on table public.licence_shipments to service_role;

-- ---------------------------------------------------------------------------
-- Owner rules, as on the licence tables
-- ---------------------------------------------------------------------------
create policy licence_shipments_own_read on public.licence_shipments
  for select to authenticated
  using (company_id in (select company_id from public.user_profiles where id = (select auth.uid())));
create policy licence_shipments_own_insert on public.licence_shipments
  for insert to authenticated
  with check (company_id in (select company_id from public.user_profiles where id = (select auth.uid())));
create policy licence_shipments_own_delete on public.licence_shipments
  for delete to authenticated
  using (company_id in (select company_id from public.user_profiles where id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- CA rules, as on the licence tables: read with full access, add where the
-- client granted data entry, never delete (D-06).
-- ---------------------------------------------------------------------------
create policy licence_shipments_ca_read on public.licence_shipments
  for select to authenticated
  using (company_id in (select public.ca_full_client_ids()));
create policy licence_shipments_ca_insert on public.licence_shipments
  for insert to authenticated
  with check (company_id in (select public.ca_writable_client_ids()));

-- ---------------------------------------------------------------------------
-- Restrictive, AND-ed with the above: a locked free account adds no link
-- (unlinking stays open, D-22), and viewers write nothing. One per command,
-- never FOR ALL, so reads are untouched.
-- ---------------------------------------------------------------------------
create policy licence_shipments_unlocked_insert on public.licence_shipments
  as restrictive for insert to authenticated
  with check (public.recovery_allowed(company_id));
create policy licence_shipments_role_insert on public.licence_shipments
  as restrictive for insert to authenticated
  with check ((select public.can_write()));
create policy licence_shipments_role_delete on public.licence_shipments
  as restrictive for delete to authenticated
  using ((select public.can_write()));

-- ---------------------------------------------------------------------------
-- Guard, for every writer: the licence and the shipment both belong to the
-- row's company. Policies are OR-ed and foreign keys ignore RLS, so neither
-- can do this (T-08-09). Same idea as ca_recovery_guard.
-- ---------------------------------------------------------------------------
create function public.licence_link_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.aa_license_id is not null and not exists (
       select 1 from public.aa_licenses l where l.id = new.aa_license_id and l.company_id = new.company_id) then
    raise exception 'That licence is not on this account' using errcode = '23514';
  end if;
  if new.epcg_license_id is not null and not exists (
       select 1 from public.epcg_licenses l where l.id = new.epcg_license_id and l.company_id = new.company_id) then
    raise exception 'That licence is not on this account' using errcode = '23514';
  end if;
  if not exists (
       select 1 from public.shipments s where s.id = new.shipment_id and s.company_id = new.company_id) then
    raise exception 'That shipment is not on this account' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.licence_link_guard() from public, anon, authenticated;

create trigger licence_link_guard before insert on public.licence_shipments
  for each row execute function public.licence_link_guard();
