-- Run 9 (6 Oct 2026): EU row of fta_agreements: status 'No FTA'.
-- Owner decision (6 Oct): the India-EU FTA was concluded 27 Jan 2026 but is
-- not in force, so nothing applies yet. round stays 'Concluded, not in force';
-- notes, name and preferential_tariff are unchanged. No new status value:
-- the CHECK constraint allows only Active / Under Negotiation / No FTA.
-- Matches FTA_DATABASE.EU in src/data/fta.ts (the app overlays these rows at
-- runtime, so the code change alone does not change what users see).
--
-- STEP 1 (read-only): run this first and keep the output.
--   SELECT country_code, name, status, round, preferential_tariff, notes, updated_at
--   FROM public.fta_agreements ORDER BY country_code;
--
-- STEP 2: run the block below. It changes exactly 1 row or rolls back.
BEGIN;

UPDATE public.fta_agreements SET
  status = 'No FTA',
  updated_at = now()
WHERE country_code = 'EU'
  AND status = 'Under Negotiation'
  AND round = 'Concluded, not in force';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.fta_agreements
      WHERE country_code = 'EU' AND status = 'No FTA'
        AND round = 'Concluded, not in force' AND updated_at = now()) <> 1 THEN
    RAISE EXCEPTION 'expected exactly 1 updated row (EU); rolling back';
  END IF;
  IF (SELECT count(*) FROM public.fta_agreements WHERE updated_at = now()) <> 1 THEN
    RAISE EXCEPTION 'a row other than EU was touched; rolling back';
  END IF;
END $$;

COMMIT;

-- STEP 3 (read-only): re-run the STEP 1 SELECT; only the EU status and
-- updated_at differ from STEP 1.
