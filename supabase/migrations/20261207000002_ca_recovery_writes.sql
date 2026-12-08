-- Phase 6 (CA layer): CA data entry on the recovery records, its change log.
-- Design: docs/ca-consent-design.md "Phase 6 design (D3)" R2, R3, R4, R8, R12
-- (D-04 to D-07, D-11). Additive; needs 20261207000001.
-- No CA DELETE policy anywhere (D-06), and no CA rule on shipments, invoices,
-- invoice lines, companies or checklist_progress (D-05).
-- Check: scripts/sql/check_ca_write.sql (local stack).

-- ---------------------------------------------------------------------------
-- Write rules: client's grant, CA-firm owner/admin (ca_writable_client_ids).
-- ---------------------------------------------------------------------------
CREATE POLICY igst_claims_ca_insert ON public.igst_claims
  FOR INSERT TO authenticated
  WITH CHECK (company_id IN (SELECT public.ca_writable_client_ids()));
CREATE POLICY igst_claims_ca_update ON public.igst_claims
  FOR UPDATE TO authenticated
  USING (company_id IN (SELECT public.ca_writable_client_ids()))
  WITH CHECK (company_id IN (SELECT public.ca_writable_client_ids()));
CREATE POLICY brc_firc_records_ca_insert ON public.brc_firc_records
  FOR INSERT TO authenticated
  WITH CHECK (company_id IN (SELECT public.ca_writable_client_ids()));
CREATE POLICY brc_firc_records_ca_update ON public.brc_firc_records
  FOR UPDATE TO authenticated
  USING (company_id IN (SELECT public.ca_writable_client_ids()))
  WITH CHECK (company_id IN (SELECT public.ca_writable_client_ids()));
CREATE POLICY aa_licenses_ca_insert ON public.aa_licenses
  FOR INSERT TO authenticated
  WITH CHECK (company_id IN (SELECT public.ca_writable_client_ids()));
CREATE POLICY aa_licenses_ca_update ON public.aa_licenses
  FOR UPDATE TO authenticated
  USING (company_id IN (SELECT public.ca_writable_client_ids()))
  WITH CHECK (company_id IN (SELECT public.ca_writable_client_ids()));
CREATE POLICY epcg_licenses_ca_insert ON public.epcg_licenses
  FOR INSERT TO authenticated
  WITH CHECK (company_id IN (SELECT public.ca_writable_client_ids()));
CREATE POLICY epcg_licenses_ca_update ON public.epcg_licenses
  FOR UPDATE TO authenticated
  USING (company_id IN (SELECT public.ca_writable_client_ids()))
  WITH CHECK (company_id IN (SELECT public.ca_writable_client_ids()));

-- ---------------------------------------------------------------------------
-- Guard, for every writer: a row never changes company, and its shipment is
-- the same company's. Policies are OR-ed and FKs ignore RLS, so neither can
-- do this (R3). to_jsonb because the licence tables have no shipment_id.
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.ca_recovery_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_ship text := to_jsonb(NEW)->>'shipment_id';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.company_id IS DISTINCT FROM OLD.company_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'A record cannot be moved or re-dated' USING ERRCODE = '23514';
    END IF;
    IF v_ship IS NOT DISTINCT FROM to_jsonb(OLD)->>'shipment_id' THEN
      RETURN NEW;
    END IF;
  END IF;
  IF v_ship IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.shipments s WHERE s.id = v_ship::uuid AND s.company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'That shipment is not on this account' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ca_recovery_guard BEFORE INSERT OR UPDATE ON public.igst_claims
  FOR EACH ROW EXECUTE FUNCTION public.ca_recovery_guard();
CREATE TRIGGER ca_recovery_guard BEFORE INSERT OR UPDATE ON public.brc_firc_records
  FOR EACH ROW EXECUTE FUNCTION public.ca_recovery_guard();
CREATE TRIGGER ca_recovery_guard BEFORE INSERT OR UPDATE ON public.aa_licenses
  FOR EACH ROW EXECUTE FUNCTION public.ca_recovery_guard();
CREATE TRIGGER ca_recovery_guard BEFORE INSERT OR UPDATE ON public.epcg_licenses
  FOR EACH ROW EXECUTE FUNCTION public.ca_recovery_guard();

-- ---------------------------------------------------------------------------
-- RoDTEP claim status lives on shipments, which CAs cannot update. Same
-- column rule as updateRodtepClaimStatus in src/lib/api.ts.
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.ca_set_rodtep_claim(p_shipment uuid, p_status text, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF length(p_note) > 500 THEN
    RAISE EXCEPTION 'Note is too long (500 characters at most)' USING ERRCODE = '22023';
  END IF;
  UPDATE public.shipments s
     SET rodtep_claim_status = p_status,
         rodtep_claimed = p_status IN ('filed', 'credited'),
         rodtep_claim_date = CASE WHEN p_status = 'unclaimed' THEN NULL ELSE (now() AT TIME ZONE 'utc')::date END,
         rodtep_claim_note = p_note
   WHERE s.id = p_shipment
     AND s.company_id IN (SELECT public.ca_writable_client_ids())
     AND s.shipping_bill_no IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No access to change this claim' USING ERRCODE = 'P0002';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.ca_set_rodtep_claim(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ca_set_rodtep_claim(uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Change log. No key to ca_relationships: the history outlives the link (R4).
-- It goes only with the client's own account.
-- ---------------------------------------------------------------------------
CREATE TABLE public.ca_change_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_company_id uuid NOT NULL REFERENCES public.companies (id) ON DELETE CASCADE,
  ca_company_id uuid NOT NULL,
  ca_display_name text,
  user_id uuid NOT NULL,
  table_name text NOT NULL,
  row_id uuid NOT NULL,
  op text NOT NULL,
  old jsonb,
  new jsonb,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ca_change_log_row ON public.ca_change_log (client_company_id, table_name, row_id);
REVOKE ALL ON TABLE public.ca_change_log FROM anon, authenticated;
ALTER TABLE public.ca_change_log ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.ca_change_log TO authenticated;

CREATE POLICY ca_change_log_client_read ON public.ca_change_log
  FOR SELECT TO authenticated
  USING (client_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid()));
CREATE POLICY ca_change_log_ca_read ON public.ca_change_log
  FOR SELECT TO authenticated
  USING (ca_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid())
         AND client_company_id IN (SELECT public.ca_full_client_ids()));

-- Logs changes made by anyone outside the row's company. On shipments, only
-- the four RoDTEP claim columns.
CREATE FUNCTION public.ca_log_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_co uuid;
  v_old jsonb;
  v_new jsonb := to_jsonb(NEW);
  v_claim constant text[] := ARRAY['rodtep_claimed', 'rodtep_claim_date', 'rodtep_claim_status', 'rodtep_claim_note'];
BEGIN
  SELECT p.company_id INTO v_co FROM public.user_profiles p WHERE p.id = v_uid;
  IF v_co IS NULL OR v_co = NEW.company_id THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
  END IF;
  IF TG_TABLE_NAME = 'shipments' THEN
    SELECT jsonb_object_agg(k, v_old->k), jsonb_object_agg(k, v_new->k) INTO v_old, v_new FROM unnest(v_claim) k;
    IF v_old = v_new THEN
      RETURN NULL;
    END IF;
  END IF;
  INSERT INTO public.ca_change_log
    (client_company_id, ca_company_id, ca_display_name, user_id, table_name, row_id, op, old, new)
  VALUES
    (NEW.company_id, v_co, (SELECT c.name FROM public.companies c WHERE c.id = v_co),
     v_uid, TG_TABLE_NAME, NEW.id, TG_OP, v_old, v_new);
  RETURN NULL;
END;
$$;

CREATE TRIGGER ca_log_change AFTER INSERT OR UPDATE ON public.igst_claims
  FOR EACH ROW EXECUTE FUNCTION public.ca_log_change();
CREATE TRIGGER ca_log_change AFTER INSERT OR UPDATE ON public.brc_firc_records
  FOR EACH ROW EXECUTE FUNCTION public.ca_log_change();
CREATE TRIGGER ca_log_change AFTER INSERT OR UPDATE ON public.aa_licenses
  FOR EACH ROW EXECUTE FUNCTION public.ca_log_change();
CREATE TRIGGER ca_log_change AFTER INSERT OR UPDATE ON public.epcg_licenses
  FOR EACH ROW EXECUTE FUNCTION public.ca_log_change();
CREATE TRIGGER ca_log_change AFTER UPDATE ON public.shipments
  FOR EACH ROW EXECUTE FUNCTION public.ca_log_change();

-- Trigger functions: nobody calls them directly.
REVOKE ALL ON FUNCTION public.ca_recovery_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ca_log_change() FROM PUBLIC, anon, authenticated;
