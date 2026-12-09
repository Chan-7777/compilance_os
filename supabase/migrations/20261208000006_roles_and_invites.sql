-- Team roles (Phase 7, plan 07-08): viewers are read-only in the database, and
-- owners or admins add people through invite links.
-- Checks: scripts/sql/check_viewer_role.sql and check_invites.sql.

create function public.can_write() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_profiles
                  where id = auth.uid() and role in ('owner', 'admin'))
$$;
revoke all on function public.can_write() from public, anon;
grant execute on function public.can_write() to authenticated, service_role;

-- Restrictive: AND-ed with the existing rules. One per command, never FOR ALL,
-- so reads are untouched. A new writable table must be added the same way.
do $$
declare r record;
begin
  for r in
    select t, cmd from unnest(array[
        'shipments', 'invoices', 'invoice_line_items', 'buyers', 'products', 'bank_accounts', 'signatories',
        'igst_claims', 'brc_firc_records', 'aa_licenses', 'epcg_licenses', 'checklist_progress',
        'compliance_gates', 'user_settings', 'companies', 'api_keys', 'audit_log', 'whatsapp_alert_log']) t
     cross join unnest(array['INSERT', 'UPDATE', 'DELETE']) cmd
     where has_table_privilege('authenticated', 'public.' || t, cmd)
        or (cmd <> 'DELETE' and has_any_column_privilege('authenticated', 'public.' || t, cmd))
  loop
    execute format('create policy %I on public.%I as restrictive for %s to authenticated %s ((select public.can_write()))',
                   r.t || '_role_' || lower(r.cmd), r.t, r.cmd,
                   case r.cmd when 'INSERT' then 'with check' else 'using' end);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Invites
-- ---------------------------------------------------------------------------
create table public.company_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role text not null check (role in ('admin', 'viewer')),
  token_hash text not null unique,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid,
  revoked_at timestamptz
);
create index company_invites_company_idx on public.company_invites (company_id);
create index company_invites_email_idx on public.company_invites (email);
alter table public.company_invites enable row level security;
revoke all on public.company_invites from anon, authenticated;

-- The caller's company, only for an owner or admin.
create function public.team_company() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select company_id into v from public.user_profiles where id = auth.uid() and role in ('owner', 'admin');
  if v is null then
    raise sqlstate 'PT403' using message = 'Only an owner or admin can manage the team', hint = 'VIEW_ONLY';
  end if;
  return v;
end $$;

create function public.create_invite(p_email text, p_role text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_co uuid := public.team_company(); v_email text := lower(btrim(coalesce(p_email, ''))); v_token text;
begin
  if p_role is null or p_role not in ('admin', 'viewer') or v_email not like '%_@_%' then
    raise sqlstate 'PT400' using message = 'Give an email address and the role admin or viewer', hint = 'BAD_INVITE';
  end if;
  -- Free accounts stay at one user (D-13).
  if (select enforced from public.billing_settings)
     and not exists (select 1 from public.credit_lots where company_id = v_co and source = 'purchase') then
    raise sqlstate 'PT402' using message = 'Buy credits to add team members', hint = 'TEAM_NEEDS_PURCHASE';
  end if;
  -- A new link replaces an unused one for the same address.
  update public.company_invites set revoked_at = now()
   where company_id = v_co and email = v_email and accepted_at is null and revoked_at is null;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.company_invites (company_id, email, role, token_hash, created_by)
  values (v_co, v_email, p_role, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), auth.uid());
  return v_token;
end $$;

create function public.revoke_invite(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_co uuid := public.team_company(); -- role checked there
begin
  update public.company_invites set revoked_at = now()
   where id = p_id and company_id = v_co and accepted_at is null and revoked_at is null;
end $$;

create function public.list_invites()
returns table (id uuid, email text, role text, created_at timestamptz, expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_co uuid := public.team_company();
begin
  return query
    select i.id, i.email, i.role, i.created_at, i.expires_at from public.company_invites i
     where i.company_id = v_co and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
     order by i.created_at desc;
end $$;

-- The invite is the permission here, so any role may call it. The caller's
-- current company must hold nothing they would leave behind.
create function public.accept_invite(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.company_invites; v_old uuid;
begin
  select company_id into v_old from public.user_profiles where id = auth.uid() for update;
  select * into i from public.company_invites
   where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') for update;
  if v_old is null or i.id is null or i.accepted_at is not null or i.revoked_at is not null or i.expires_at <= now() then
    raise sqlstate 'PT404' using message = 'This invite link is not valid any more', hint = 'INVITE_INVALID';
  end if;
  if lower(btrim(coalesce(auth.jwt() ->> 'email', ''))) <> i.email then
    raise sqlstate 'PT403' using message = 'This invite is for a different email address', hint = 'INVITE_OTHER_EMAIL';
  end if;
  if v_old = i.company_id
     or exists (select 1 from public.user_profiles where company_id = v_old and id <> auth.uid())
     or exists (select 1 from public.shipments where company_id = v_old)
     or exists (select 1 from public.invoices where company_id = v_old)
     or exists (select 1 from public.payment_orders where company_id = v_old)
     or exists (select 1 from public.ca_relationships where v_old in (ca_company_id, client_company_id)) then
    raise sqlstate 'PT409' using message = 'Your account already has its own data, so it cannot join another company',
      hint = 'COMPANY_NOT_EMPTY';
  end if;
  update public.user_profiles set company_id = i.company_id, role = i.role where id = auth.uid();
  update public.company_invites set accepted_at = now(), accepted_by = auth.uid() where id = i.id;
end $$;

-- ---------------------------------------------------------------------------
-- Team
-- ---------------------------------------------------------------------------
create function public.list_team()
returns table (id uuid, email text, full_name text, role text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.email, p.full_name, p.role from public.user_profiles p
   where p.company_id = (select me.company_id from public.user_profiles me where me.id = auth.uid())
   order by p.created_at, p.email
$$;

-- The caller's own company and not its owner. Nobody changes or removes an
-- owner, so a company can never be left without one.
create function public.team_member(p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_co uuid := public.team_company(); v_role text;
begin
  select role into v_role from public.user_profiles where id = p_user and company_id = v_co for update;
  if v_role is null then
    raise sqlstate 'PT404' using message = 'That person is not in your team', hint = 'NOT_IN_TEAM';
  end if;
  if v_role = 'owner' then
    raise sqlstate 'PT403' using message = 'The owner cannot be changed or removed', hint = 'OWNER_FIXED';
  end if;
  return v_co;
end $$;

create function public.set_member_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.team_member(p_user); -- caller's role and the target are checked there
  if p_role is null or p_role not in ('admin', 'viewer') then
    raise sqlstate 'PT400' using message = 'The role is admin or viewer', hint = 'BAD_ROLE';
  end if;
  update public.user_profiles set role = p_role where id = p_user;
end $$;

-- One free grant per mailbox: Gmail dots and +tags are the same person.
create function public.credit_email_hash(p_email text) returns text
language sql immutable set search_path = '' as $$
  with parts as (
    select split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1) as l,
           split_part(lower(btrim(p_email)), '@', 2) as d)
  select encode(sha256(convert_to(
           case when d in ('gmail.com', 'googlemail.com') then replace(l, '.', '') || '@gmail.com'
                else l || '@' || d end, 'UTF8')), 'hex')
    from parts
$$;

-- The removed person gets a fresh empty company of their own, with no new grant.
create function public.remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_new uuid; v_email text;
begin
  perform public.team_member(p_user); -- caller's role and the target are checked there
  insert into public.companies (name) values ('My Company') returning id into v_new;
  insert into public.user_settings (company_id) values (v_new);
  update public.user_profiles set company_id = v_new, role = 'owner' where id = p_user;
  select email into v_email from auth.users where id = p_user;
  if v_email is not null then
    insert into public.free_grant_claims (claim_type, claim_hash, company_id)
    values ('email', public.credit_email_hash(v_email), v_new)
    on conflict do nothing;
  end if;
end $$;

-- 07-03's grant, plus: none while an invite is waiting for this address.
create or replace function public.credit_ensure_free_grant(p_company uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  select lower(btrim(u.email)) into v_email
    from public.user_profiles p join auth.users u on u.id = p.id
   where p.id = p_user and p.company_id = p_company and p.role = 'owner'
     and u.email_confirmed_at is not null;
  if v_email is null then return; end if;

  if exists (select 1 from public.company_invites where email = v_email
              and accepted_at is null and revoked_at is null and expires_at > now()) then
    return;
  end if;

  insert into public.free_grant_claims (claim_type, claim_hash, company_id)
  values ('email', public.credit_email_hash(v_email), p_company)
  on conflict do nothing;
  if not found then return; end if;

  insert into public.credit_lots (company_id, source, usable_for, granted, remaining)
  values (p_company, 'free', 'shipment', 10, 10), (p_company, 'free', 'ai', 3, 3);
end $$;

revoke all on function public.team_company(), public.team_member(uuid), public.credit_email_hash(text)
  from public, anon, authenticated;
revoke all on function public.create_invite(text, text), public.revoke_invite(uuid), public.list_invites(),
  public.accept_invite(text), public.list_team(), public.set_member_role(uuid, text), public.remove_member(uuid)
  from public, anon;
grant execute on function public.create_invite(text, text), public.revoke_invite(uuid), public.list_invites(),
  public.accept_invite(text), public.list_team(), public.set_member_role(uuid, text), public.remove_member(uuid)
  to authenticated;
