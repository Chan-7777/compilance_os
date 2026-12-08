-- Phase 6 (CA layer): review and sign-off. Design: docs/ca-consent-design.md
-- "Phase 6 design (D3)" R4, R5, R9, R10, R11 (D-08 to D-11). Additive; needs
-- 20261207000001. Nothing here locks or blocks an edit (D-09).
-- Check: scripts/sql/check_ca_review.sql (local stack).

-- ---------------------------------------------------------------------------
-- Tables. No key to ca_relationships: the history outlives the link (R4).
-- item_id has no key either: it points at one of five tables.
-- clock_timestamp so "latest per firm" is ordered inside one transaction.
-- ---------------------------------------------------------------------------
CREATE TABLE public.ca_signoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_company_id uuid NOT NULL REFERENCES public.companies (id) ON DELETE CASCADE,
  ca_company_id uuid NOT NULL,
  ca_display_name text,
  item_type text NOT NULL CHECK (item_type IN ('invoice', 'igst', 'brc', 'rodtep', 'checklist')),
  item_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('signed', 'needs_fix')),
  comment text CHECK (length(comment) <= 2000),
  signed_by uuid NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  changed_at timestamptz,
  changed_by uuid,
  changed_by_name text
);
CREATE INDEX ca_signoffs_item ON public.ca_signoffs (client_company_id, item_type, item_id);
CREATE INDEX ca_signoffs_firm ON public.ca_signoffs (ca_company_id);

-- ca_company_id names the thread: one per item per firm.
CREATE TABLE public.ca_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_company_id uuid NOT NULL REFERENCES public.companies (id) ON DELETE CASCADE,
  ca_company_id uuid NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('invoice', 'igst', 'brc', 'rodtep', 'checklist')),
  item_id uuid NOT NULL,
  body text NOT NULL CHECK (length(btrim(body, E' \t\r\n')) >= 1 AND length(body) <= 2000),
  author_user_id uuid NOT NULL,
  author_company_id uuid NOT NULL,
  author_name text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ca_comments_item ON public.ca_comments (client_company_id, item_type, item_id);
CREATE INDEX ca_comments_firm ON public.ca_comments (ca_company_id);

REVOKE ALL ON TABLE public.ca_signoffs, public.ca_comments FROM anon, authenticated;
ALTER TABLE public.ca_signoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ca_comments ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.ca_signoffs, public.ca_comments TO authenticated;

CREATE POLICY ca_signoffs_client_read ON public.ca_signoffs
  FOR SELECT TO authenticated
  USING (client_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid()));
CREATE POLICY ca_signoffs_ca_read ON public.ca_signoffs
  FOR SELECT TO authenticated
  USING (ca_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid())
         AND client_company_id IN (SELECT public.ca_full_client_ids()));
CREATE POLICY ca_comments_client_read ON public.ca_comments
  FOR SELECT TO authenticated
  USING (client_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid()));
CREATE POLICY ca_comments_ca_read ON public.ca_comments
  FOR SELECT TO authenticated
  USING (ca_company_id = (SELECT p.company_id FROM public.user_profiles p WHERE p.id = auth.uid())
         AND client_company_id IN (SELECT public.ca_full_client_ids()));

-- ---------------------------------------------------------------------------
-- The item's company, and whether it can be signed off now (Q2, R9). A
-- cancelled invoice cannot, but its thread stays open. Internal only.
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.ca_review_item(p_item_type text, p_item_id uuid, OUT company_id uuid, OUT signable boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  CASE p_item_type
    WHEN 'invoice' THEN
      SELECT i.company_id, i.status = 'issued' INTO company_id, signable
        FROM public.invoices i WHERE i.id = p_item_id AND i.status <> 'draft';
    WHEN 'igst' THEN
      SELECT r.company_id, true INTO company_id, signable FROM public.igst_claims r WHERE r.id = p_item_id;
    WHEN 'brc' THEN
      SELECT r.company_id, true INTO company_id, signable FROM public.brc_firc_records r WHERE r.id = p_item_id;
    WHEN 'rodtep' THEN
      SELECT s.company_id, true INTO company_id, signable
        FROM public.shipments s WHERE s.id = p_item_id AND s.shipping_bill_no IS NOT NULL;
    WHEN 'checklist' THEN
      SELECT c.company_id, true INTO company_id, signable FROM public.checklist_progress c WHERE c.id = p_item_id;
    ELSE
      NULL;
  END CASE;
END;
$$;

CREATE FUNCTION public.ca_sign_off(p_item_type text, p_item_id uuid, p_status text, p_comment text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_item record;
  v_me record;
  v_comment text := nullif(btrim(p_comment, E' \t\r\n'), '');
  v_id uuid;
BEGIN
  SELECT * INTO v_item FROM public.ca_review_item(p_item_type, p_item_id);
  IF v_item.company_id IS NULL OR NOT v_item.signable
     OR v_item.company_id NOT IN (SELECT public.ca_full_client_ids()) THEN
    RAISE EXCEPTION 'Item not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT p.company_id, p.role INTO v_me FROM public.user_profiles p WHERE p.id = auth.uid();
  IF v_me.role IS NULL OR v_me.role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only a firm owner or admin can sign off.' USING ERRCODE = '42501';
  END IF;
  IF p_status = 'needs_fix' AND v_comment IS NULL THEN
    RAISE EXCEPTION 'Add a comment saying what needs fixing.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.ca_signoffs
    (client_company_id, ca_company_id, ca_display_name, item_type, item_id, status, comment, signed_by)
  VALUES
    (v_item.company_id, v_me.company_id, (SELECT c.name FROM public.companies c WHERE c.id = v_me.company_id),
     p_item_type, p_item_id, p_status, v_comment, auth.uid())
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- A client reply names the firm whose thread it answers; a firm user (any
-- role) writes on its own thread, whatever p_ca_company says.
CREATE FUNCTION public.add_item_comment(p_item_type text, p_item_id uuid, p_body text, p_ca_company uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_item record;
  v_me record;
  v_firm uuid;
  v_id uuid;
BEGIN
  SELECT * INTO v_item FROM public.ca_review_item(p_item_type, p_item_id);
  SELECT p.company_id, p.role INTO v_me FROM public.user_profiles p WHERE p.id = auth.uid();
  IF v_item.company_id = v_me.company_id THEN
    IF v_me.role IN ('owner', 'admin') AND EXISTS (
         SELECT 1 FROM public.ca_relationships r
          WHERE r.ca_company_id = p_ca_company AND r.client_company_id = v_item.company_id
            AND r.status = 'accepted' AND r.scope_version = 2) THEN
      v_firm := p_ca_company;
    END IF;
  ELSIF v_item.company_id IN (SELECT public.ca_full_client_ids()) THEN
    v_firm := v_me.company_id;
  END IF;
  IF v_firm IS NULL THEN
    RAISE EXCEPTION 'Item not found.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.ca_comments
    (client_company_id, ca_company_id, item_type, item_id, body, author_user_id, author_company_id, author_name)
  VALUES
    (v_item.company_id, v_firm, p_item_type, p_item_id, p_body, auth.uid(), v_me.company_id,
     (SELECT c.name FROM public.companies c WHERE c.id = v_me.company_id))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ca_review_item(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ca_sign_off(text, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_item_comment(text, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ca_sign_off(text, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_item_comment(text, uuid, text, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- "Changed since sign-off" (D-09, R10): marks each firm's latest sign-off of
-- the item, once. Never raises, never blocks the edit.
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.ca_mark_changed(p_item_type text, p_item_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  UPDATE public.ca_signoffs s
     SET changed_at = now(),
         changed_by = auth.uid(),
         changed_by_name = (SELECT c.name FROM public.user_profiles p
                              JOIN public.companies c ON c.id = p.company_id
                             WHERE p.id = auth.uid())
   WHERE s.changed_at IS NULL
     AND s.id IN (SELECT DISTINCT ON (x.ca_company_id) x.id FROM public.ca_signoffs x
                   WHERE x.item_type = p_item_type AND x.item_id = p_item_id
                   ORDER BY x.ca_company_id, x.signed_at DESC)
$$;
REVOKE ALL ON FUNCTION public.ca_mark_changed(text, uuid) FROM PUBLIC, anon, authenticated;

-- shipment_id is ignored everywhere: deleting a shipment clears it by cascade.
-- A rate filled in where there was none is the app's own backfill, which
-- writes rodtep_match_type with it.
CREATE FUNCTION public.ca_stale_signoff()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_type text := TG_ARGV[0];
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
  v_keys text[];
BEGIN
  IF v_type IN ('igst', 'brc') THEN
    v_old := v_old - ARRAY['id', 'company_id', 'created_at', 'updated_at', 'shipment_id'];
    v_new := v_new - ARRAY['id', 'company_id', 'created_at', 'updated_at', 'shipment_id'];
  ELSE
    v_keys := CASE v_type
      WHEN 'invoice' THEN ARRAY['status']
      WHEN 'checklist' THEN ARRAY['checked_items', 'product']
      ELSE ARRAY['shipping_bill_no', 'date', 'hs_code', 'shipment_value', 'value_currency',
                 'rodtep_rate', 'rodtep_match_type', 'rodtep_claimed', 'rodtep_claim_status',
                 'rodtep_claim_date', 'rodtep_claim_note']
    END;
    IF v_type = 'rodtep' AND v_old->>'rodtep_rate' IS NULL THEN
      v_keys := array_remove(array_remove(v_keys, 'rodtep_rate'), 'rodtep_match_type');
    END IF;
    SELECT jsonb_object_agg(k, v_old->k), jsonb_object_agg(k, v_new->k) INTO v_old, v_new FROM unnest(v_keys) k;
  END IF;
  IF v_old IS DISTINCT FROM v_new THEN
    PERFORM public.ca_mark_changed(v_type, NEW.id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER ca_stale_signoff AFTER UPDATE ON public.igst_claims
  FOR EACH ROW EXECUTE FUNCTION public.ca_stale_signoff('igst');
CREATE TRIGGER ca_stale_signoff AFTER UPDATE ON public.brc_firc_records
  FOR EACH ROW EXECUTE FUNCTION public.ca_stale_signoff('brc');
CREATE TRIGGER ca_stale_signoff AFTER UPDATE ON public.shipments
  FOR EACH ROW EXECUTE FUNCTION public.ca_stale_signoff('rodtep');
CREATE TRIGGER ca_stale_signoff AFTER UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.ca_stale_signoff('invoice');
CREATE TRIGGER ca_stale_signoff AFTER UPDATE ON public.checklist_progress
  FOR EACH ROW EXECUTE FUNCTION public.ca_stale_signoff('checklist');

-- An issued commercial invoice's lines feed the shipment's RoDTEP figure.
CREATE FUNCTION public.ca_stale_invoice_link()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public.ca_mark_changed('rodtep', OLD.shipment_id);
  PERFORM public.ca_mark_changed('rodtep', NEW.shipment_id);
  RETURN NULL;
END;
$$;

CREATE TRIGGER ca_stale_invoice_link AFTER UPDATE OF shipment_id ON public.invoices
  FOR EACH ROW
  WHEN (OLD.shipment_id IS DISTINCT FROM NEW.shipment_id AND NEW.kind = 'commercial' AND NEW.status = 'issued')
  EXECUTE FUNCTION public.ca_stale_invoice_link();

-- Trigger functions: nobody calls them directly.
REVOKE ALL ON FUNCTION public.ca_stale_signoff() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ca_stale_invoice_link() FROM PUBLIC, anon, authenticated;
