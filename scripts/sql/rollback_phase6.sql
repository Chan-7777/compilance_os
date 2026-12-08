-- Reverses 20261207000001..3. Run only with the owner's yes, and roll the
-- frontend back FIRST (the Phase 6 screens read these objects).
-- DESTROYS sign-offs, comments, the CA change log, account roles, membership
-- numbers, link scope and data-entry grants. Records a CA entered stay.
BEGIN;

DROP TRIGGER ca_stale_invoice_link ON public.invoices;
DROP TRIGGER ca_stale_signoff ON public.invoices;
DROP TRIGGER ca_stale_signoff ON public.checklist_progress;
DROP TRIGGER ca_stale_signoff ON public.shipments;
DROP TRIGGER ca_log_change ON public.shipments;
DROP TRIGGER ca_stale_signoff ON public.igst_claims;
DROP TRIGGER ca_log_change ON public.igst_claims;
DROP TRIGGER ca_recovery_guard ON public.igst_claims;
DROP POLICY igst_claims_ca_read ON public.igst_claims;
DROP POLICY igst_claims_ca_insert ON public.igst_claims;
DROP POLICY igst_claims_ca_update ON public.igst_claims;
DROP TRIGGER ca_stale_signoff ON public.brc_firc_records;
DROP TRIGGER ca_log_change ON public.brc_firc_records;
DROP TRIGGER ca_recovery_guard ON public.brc_firc_records;
DROP POLICY brc_firc_records_ca_read ON public.brc_firc_records;
DROP POLICY brc_firc_records_ca_insert ON public.brc_firc_records;
DROP POLICY brc_firc_records_ca_update ON public.brc_firc_records;
DROP TRIGGER ca_log_change ON public.aa_licenses;
DROP TRIGGER ca_recovery_guard ON public.aa_licenses;
DROP POLICY aa_licenses_ca_read ON public.aa_licenses;
DROP POLICY aa_licenses_ca_insert ON public.aa_licenses;
DROP POLICY aa_licenses_ca_update ON public.aa_licenses;
DROP TRIGGER ca_log_change ON public.epcg_licenses;
DROP TRIGGER ca_recovery_guard ON public.epcg_licenses;
DROP POLICY epcg_licenses_ca_read ON public.epcg_licenses;
DROP POLICY epcg_licenses_ca_insert ON public.epcg_licenses;
DROP POLICY epcg_licenses_ca_update ON public.epcg_licenses;
DROP POLICY checklist_progress_ca_read ON public.checklist_progress;
DROP TABLE public.ca_signoffs, public.ca_comments, public.ca_change_log;

DROP FUNCTION public.ca_stale_invoice_link(), public.ca_stale_signoff(), public.ca_mark_changed(text, uuid),
  public.add_item_comment(text, uuid, text, uuid), public.ca_sign_off(text, uuid, text, text),
  public.ca_review_item(text, uuid), public.ca_log_change(), public.ca_set_rodtep_claim(uuid, text, text),
  public.ca_recovery_guard(), public.ca_client_context(uuid), public.set_ca_write(uuid, boolean),
  public.approve_ca_scope(uuid), public.respond_ca_link(uuid, boolean, smallint),
  public.list_ca_links(), public.list_incoming_ca_links(),
  public.ca_writable_client_ids(), public.ca_full_client_ids();

ALTER TABLE public.ca_relationships
  DROP CONSTRAINT ca_relationships_write_needs_full_scope,
  DROP COLUMN scope_version, DROP COLUMN can_write, DROP COLUMN ca_membership_no;
ALTER TABLE public.companies DROP COLUMN account_role, DROP COLUMN ca_membership_no;

-- The five functions as in 20260929000002_ca_consent.sql.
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
    (ca_company_id, client_company_id, client_label, requested_email, requested_by, ca_display_name, status)
  VALUES
    (v_co, v_target, v_label, v_email, v_uid,
     (SELECT c.name FROM public.companies c WHERE c.id = v_co), 'pending');
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_ca_link(p_link_id uuid, p_accept boolean)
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
  UPDATE public.ca_relationships r
     SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
         decided_at = now(), decided_by = v_uid
   WHERE r.id = p_link_id AND r.client_company_id = v_co AND r.status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No pending request to answer' USING ERRCODE = 'P0002';
  END IF;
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
     SET status = 'revoked', decided_at = now(), decided_by = v_uid
   WHERE r.id = p_link_id AND r.client_company_id = v_co AND r.status IN ('pending', 'accepted');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No access to revoke' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_ca_links()
RETURNS TABLE (id uuid, client_label text, requested_email text, status text,
               added_at timestamptz, decided_at timestamptz, client_company_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.id, r.client_label, r.requested_email, r.status, r.added_at, r.decided_at,
         CASE WHEN r.status = 'accepted' THEN r.client_company_id END
    FROM public.ca_relationships r
   WHERE r.ca_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid())
   ORDER BY r.added_at DESC
$$;

CREATE OR REPLACE FUNCTION public.list_incoming_ca_links()
RETURNS TABLE (id uuid, ca_display_name text, status text,
               added_at timestamptz, decided_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.id, r.ca_display_name, r.status, r.added_at, r.decided_at
    FROM public.ca_relationships r
    JOIN public.user_profiles p ON p.id = auth.uid()
   WHERE r.client_company_id = p.company_id
     AND p.role IN ('owner', 'admin')
     AND r.status IN ('pending', 'accepted')
   ORDER BY r.added_at DESC
$$;

REVOKE ALL ON FUNCTION public.request_ca_link(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_ca_link(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_ca_link(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_ca_links() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_incoming_ca_links() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_ca_link(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_ca_link(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_ca_link(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_ca_links() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_incoming_ca_links() TO authenticated;

DELETE FROM supabase_migrations.schema_migrations
 WHERE version IN ('20261207000001', '20261207000002', '20261207000003');

COMMIT;
