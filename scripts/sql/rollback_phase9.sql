-- Reverses 20261213000001. Run only with the owner's yes, and only after
-- `node scripts/release.mjs rollback` has put the old frontend back (the Phase 9
-- screens read these columns).
-- DELETES DATA: dropping the columns loses every LEO date, EGM, EDPMS closure and
-- rupee value typed after the release. A RoDTEP rate that was re-dated with a
-- LEO date keeps its new value.
BEGIN;

DROP FUNCTION public.ca_set_shipment_stage(uuid[], jsonb);
DROP TRIGGER shipment_stage_guard ON public.shipments;
DROP FUNCTION public.shipment_stage_guard();

-- ca_log_change as in 20261212000001.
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
  IF TG_OP = 'INSERT' AND coalesce((v_new->>'auto_created')::boolean, false) THEN
    RETURN NULL;
  END IF;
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

ALTER TABLE public.shipments
  DROP CONSTRAINT shipments_egm_no_check,
  DROP CONSTRAINT shipments_edpms_closed_how_check,
  DROP CONSTRAINT shipments_edpms_closure_pair_check,
  DROP CONSTRAINT shipments_edpms_closure_ref_check,
  DROP CONSTRAINT shipments_edpms_ref_needs_closure_check,
  DROP CONSTRAINT shipments_sb_value_inr_check;

ALTER TABLE public.shipments
  DROP COLUMN leo_date,
  DROP COLUMN egm_date,
  DROP COLUMN egm_no,
  DROP COLUMN edpms_closed_on,
  DROP COLUMN edpms_closed_how,
  DROP COLUMN edpms_closure_ref,
  DROP COLUMN sb_value_inr;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261213000001';

COMMIT;
