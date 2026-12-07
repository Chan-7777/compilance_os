-- Phase 6 (CA layer): link scope, data-entry grant and account role.
-- Design: docs/ca-consent-design.md "Phase 6 design (D3)" (D-02 to D-04,
-- D-13, D-15). Additive: the live frontend's calls keep working, because this
-- ships before the new frontend. The four older CA read policies and
-- ca_accepted_client_ids() are not touched.
-- Check: scripts/sql/check_ca_consent.sql (local stack).

-- ---------------------------------------------------------------------------
-- Columns. Existing links stay scope 1 until the client approves more.
-- ---------------------------------------------------------------------------
ALTER TABLE public.ca_relationships
  ADD COLUMN scope_version smallint NOT NULL DEFAULT 1 CHECK (scope_version IN (1, 2)),
  ADD COLUMN can_write boolean NOT NULL DEFAULT false,
  ADD COLUMN ca_membership_no text CHECK (length(ca_membership_no) <= 40),
  ADD CONSTRAINT ca_relationships_write_needs_full_scope
    CHECK (NOT can_write OR (status = 'accepted' AND scope_version = 2));

-- NULL account_role means "not asked yet" (D-14).
ALTER TABLE public.companies
  ADD COLUMN account_role text CHECK (account_role IN ('exporter', 'ca', 'both')),
  ADD COLUMN ca_membership_no text CHECK (length(ca_membership_no) <= 40);
GRANT UPDATE (account_role, ca_membership_no) ON public.companies TO authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.ca_full_client_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.client_company_id
    FROM public.ca_relationships r
   WHERE r.ca_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid())
     AND r.status = 'accepted'
     AND r.scope_version = 2
     AND r.client_company_id IS NOT NULL
$$;

-- Clients the caller may enter data for: CA-firm owners/admins only (R12).
CREATE FUNCTION public.ca_writable_client_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.client_company_id
    FROM public.ca_relationships r
    JOIN public.user_profiles p ON p.id = auth.uid() AND p.company_id = r.ca_company_id
   WHERE p.role IN ('owner', 'admin')
     AND r.status = 'accepted'
     AND r.scope_version = 2
     AND r.can_write
     AND r.client_company_id IS NOT NULL
$$;

-- ---------------------------------------------------------------------------
-- Consent
-- ---------------------------------------------------------------------------
-- p_scope defaults to 1: the old two-argument call grants the old scope.
DROP FUNCTION public.respond_ca_link(uuid, boolean);
CREATE FUNCTION public.respond_ca_link(p_link_id uuid, p_accept boolean, p_scope smallint DEFAULT 1)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_co uuid;
  v_role text;
BEGIN
  SELECT p.company_id, p.role INTO v_co, v_role FROM public.user_profiles p WHERE p.id = v_uid;
  IF v_co IS NULL OR v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only an owner or admin can answer an access request' USING ERRCODE = '42501';
  END IF;
  IF p_scope IS NULL OR p_scope NOT IN (1, 2) THEN
    RAISE EXCEPTION 'Unknown access scope' USING ERRCODE = '22023';
  END IF;
  UPDATE public.ca_relationships r
     SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
         scope_version = CASE WHEN p_accept THEN p_scope ELSE r.scope_version END,
         decided_at = now(), decided_by = v_uid
   WHERE r.id = p_link_id AND r.client_company_id = v_co AND r.status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No pending request to answer' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

-- Both functions below answer every refusal as they answer an unknown id.
CREATE FUNCTION public.approve_ca_scope(p_link_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.ca_relationships r
     SET scope_version = 2
    FROM public.user_profiles p
   WHERE p.id = auth.uid() AND p.role IN ('owner', 'admin')
     AND r.id = p_link_id AND r.client_company_id = p.company_id AND r.status = 'accepted';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No access to change' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

CREATE FUNCTION public.set_ca_write(p_link_id uuid, p_on boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.ca_relationships r
     SET can_write = coalesce(p_on, false)
    FROM public.user_profiles p
   WHERE p.id = auth.uid() AND p.role IN ('owner', 'admin')
     AND r.id = p_link_id AND r.client_company_id = p.company_id
     AND r.status = 'accepted' AND r.scope_version = 2;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No access to change' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_ca_link(p_email text, p_label text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_co uuid;
  v_role text;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
  v_target uuid;
  v_count int;
  v_old public.ca_relationships%ROWTYPE;
BEGIN
  SELECT p.company_id, p.role INTO v_co, v_role FROM public.user_profiles p WHERE p.id = v_uid;
  IF v_co IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  IF v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only an owner or admin can request access' USING ERRCODE = '42501';
  END IF;
  IF length(v_email) > 320 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address' USING ERRCODE = '22023';
  END IF;
  IF length(v_label) > 100 THEN
    RAISE EXCEPTION 'Label is too long (100 characters at most)' USING ERRCODE = '22023';
  END IF;

  -- 20 requests per CA company per day: rate_limits keeps one row per user
  -- (user_id references auth.users), summed over the company's users.
  INSERT INTO public.rate_limits AS rl (user_id, fn_name, window_date, count)
  VALUES (v_uid, 'request_ca_link', current_date, 1)
  ON CONFLICT (user_id, fn_name, window_date)
  DO UPDATE SET count = rl.count + 1, updated_at = now();
  SELECT coalesce(sum(rl.count), 0) INTO v_count
    FROM public.rate_limits rl
    JOIN public.user_profiles p ON p.id = rl.user_id
   WHERE p.company_id = v_co AND rl.fn_name = 'request_ca_link' AND rl.window_date = current_date;
  IF v_count > 20 THEN
    RAISE EXCEPTION 'Too many access requests today. Try again tomorrow.';
  END IF;

  -- The same email again: nothing new, unless its decision has cooled down.
  SELECT * INTO v_old FROM public.ca_relationships r
   WHERE r.ca_company_id = v_co AND r.requested_email = v_email;
  IF FOUND THEN
    IF v_old.status IN ('rejected', 'revoked') AND v_old.decided_at < now() - interval '30 days' THEN
      DELETE FROM public.ca_relationships WHERE id = v_old.id;
    ELSE
      RETURN;
    END IF;
  END IF;

  SELECT p.company_id INTO v_target FROM public.user_profiles p
   WHERE lower(p.email) = v_email ORDER BY p.created_at LIMIT 1;
  IF v_target = v_co THEN
    v_target := NULL;
  END IF;

  -- One real link per pair. A pending or accepted link, or a decision still
  -- in its 30-day cool-down, turns this request into one that reaches nobody.
  IF v_target IS NOT NULL THEN
    SELECT * INTO v_old FROM public.ca_relationships r
     WHERE r.ca_company_id = v_co AND r.client_company_id = v_target;
    IF FOUND THEN
      IF v_old.status IN ('rejected', 'revoked') AND v_old.decided_at < now() - interval '30 days' THEN
        DELETE FROM public.ca_relationships WHERE id = v_old.id;
      ELSE
        v_target := NULL;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.ca_relationships
    (ca_company_id, client_company_id, client_label, requested_email, requested_by, ca_display_name, ca_membership_no, status)
  VALUES
    (v_co, v_target, v_label, v_email, v_uid,
     (SELECT c.name FROM public.companies c WHERE c.id = v_co),
     (SELECT nullif(btrim(c.ca_membership_no), '') FROM public.companies c WHERE c.id = v_co), 'pending');
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_ca_link(p_link_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_co uuid;
  v_role text;
BEGIN
  SELECT p.company_id, p.role INTO v_co, v_role FROM public.user_profiles p WHERE p.id = v_uid;
  IF v_co IS NULL OR v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only an owner or admin can revoke access' USING ERRCODE = '42501';
  END IF;
  UPDATE public.ca_relationships r
     SET status = 'revoked', can_write = false, decided_at = now(), decided_by = v_uid
   WHERE r.id = p_link_id AND r.client_company_id = v_co AND r.status IN ('pending', 'accepted');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No access to revoke' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- Lists: new columns appended, old names and order kept.
-- ---------------------------------------------------------------------------
DROP FUNCTION public.list_ca_links();
CREATE FUNCTION public.list_ca_links()
RETURNS TABLE (id uuid, client_label text, requested_email text, status text,
               added_at timestamptz, decided_at timestamptz, client_company_id uuid,
               scope_version smallint, can_write boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.id, r.client_label, r.requested_email, r.status, r.added_at, r.decided_at,
         CASE WHEN r.status = 'accepted' THEN r.client_company_id END,
         CASE WHEN r.status = 'accepted' THEN r.scope_version END,
         r.can_write
    FROM public.ca_relationships r
   WHERE r.ca_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid())
   ORDER BY r.added_at DESC
$$;

DROP FUNCTION public.list_incoming_ca_links();
CREATE FUNCTION public.list_incoming_ca_links()
RETURNS TABLE (id uuid, ca_display_name text, status text,
               added_at timestamptz, decided_at timestamptz,
               scope_version smallint, can_write boolean, ca_membership_no text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.id, r.ca_display_name, r.status, r.added_at, r.decided_at,
         r.scope_version, r.can_write, r.ca_membership_no
    FROM public.ca_relationships r
    JOIN public.user_profiles p ON p.id = auth.uid()
   WHERE r.client_company_id = p.company_id
     AND p.role IN ('owner', 'admin')
     AND r.status IN ('pending', 'accepted')
   ORDER BY r.added_at DESC
$$;

-- Product and markets only; user_settings itself stays closed to the CA (R6).
CREATE FUNCTION public.ca_client_context(p_client uuid)
RETURNS TABLE (selected_product text, selected_countries text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT s.selected_product::text, s.selected_countries::text[]
    FROM public.user_settings s
   WHERE s.company_id = p_client
     AND p_client IN (SELECT public.ca_full_client_ids())
$$;

REVOKE ALL ON FUNCTION public.ca_full_client_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ca_writable_client_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_ca_link(uuid, boolean, smallint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.approve_ca_scope(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_ca_write(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_ca_links() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_incoming_ca_links() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ca_client_context(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ca_full_client_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ca_writable_client_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_ca_link(uuid, boolean, smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_ca_scope(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_ca_write(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_ca_links() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_incoming_ca_links() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ca_client_context(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Scope-2 reads
-- ---------------------------------------------------------------------------
CREATE POLICY igst_claims_ca_read ON public.igst_claims
  FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.ca_full_client_ids()));
CREATE POLICY brc_firc_records_ca_read ON public.brc_firc_records
  FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.ca_full_client_ids()));
CREATE POLICY aa_licenses_ca_read ON public.aa_licenses
  FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.ca_full_client_ids()));
CREATE POLICY epcg_licenses_ca_read ON public.epcg_licenses
  FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.ca_full_client_ids()));
CREATE POLICY checklist_progress_ca_read ON public.checklist_progress
  FOR SELECT TO authenticated
  USING (company_id IN (SELECT public.ca_full_client_ids()));
