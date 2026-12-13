-- Reverses 20261212000002 and 20261212000001. Run only with the owner's yes, and
-- roll the frontend back FIRST (the Phase 8 screens read these objects).
-- Deletes every licence link and the auto rows nobody has touched. An auto row
-- the user typed anything into is KEPT (its id is listed first). NOT NULL is
-- deliberately not restored on the IGST and BRC amounts: rows kept or saved
-- after the release may have empty amounts.
BEGIN;

DROP TRIGGER collect_once_rows ON public.shipments;
DROP FUNCTION public.collect_once_rows();
DROP FUNCTION public.collect_once_backfill();
DROP TRIGGER brc_invoice_link_guard ON public.brc_firc_records;
DROP FUNCTION public.brc_invoice_link_guard();
DROP TRIGGER shipment_buyer_guard ON public.shipments;
DROP FUNCTION public.shipment_buyer_guard();
DROP TABLE public.licence_shipments;
DROP FUNCTION public.licence_link_guard();

-- ca_log_change as in 20261207000002.
CREATE OR REPLACE FUNCTION public.ca_log_change()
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

CREATE TEMP TABLE untouched_auto ON COMMIT DROP AS
  SELECT 'igst' AS kind, id FROM public.igst_claims
   WHERE auto_created AND arn_no IS NULL AND invoice_value IS NULL AND igst_paid IS NULL
     AND refund_amount IS NULL AND credited_date IS NULL AND notes IS NULL AND port_code IS NULL
     AND refund_status = 'filed'
  UNION ALL
  SELECT 'brc', id FROM public.brc_firc_records
   WHERE auto_created AND document_no IS NULL AND invoice_no IS NULL AND invoice_date IS NULL
     AND invoice_amount IS NULL AND realized_amount IS NULL AND realization_date IS NULL
     AND bank_name IS NULL AND ad_code IS NULL AND notes IS NULL AND invoice_id IS NULL
     AND ad_extended_due_date IS NULL AND ad_confirmed_due_date IS NULL AND status = 'pending';

SELECT 'kept igst' AS kept, id FROM public.igst_claims
 WHERE auto_created AND id NOT IN (SELECT id FROM untouched_auto)
UNION ALL
SELECT 'kept brc', id FROM public.brc_firc_records
 WHERE auto_created AND id NOT IN (SELECT id FROM untouched_auto);

DELETE FROM public.igst_claims WHERE id IN (SELECT id FROM untouched_auto WHERE kind = 'igst');
DELETE FROM public.brc_firc_records WHERE id IN (SELECT id FROM untouched_auto WHERE kind = 'brc');

DROP INDEX public.igst_claims_one_auto_per_shipment;
DROP INDEX public.brc_firc_records_one_auto_per_shipment;
ALTER TABLE public.igst_claims DROP COLUMN auto_created;
ALTER TABLE public.brc_firc_records DROP COLUMN auto_created, DROP COLUMN invoice_id;
ALTER TABLE public.shipments DROP COLUMN buyer_id;

DELETE FROM supabase_migrations.schema_migrations WHERE version IN ('20261212000001', '20261212000002');

COMMIT;
