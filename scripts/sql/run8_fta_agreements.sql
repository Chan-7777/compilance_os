-- Run 8 (6 Oct 2026): UK row of fta_agreements names the DCTS goods graduation.
-- The app overlays these rows onto src/data/fta.ts at runtime, so the code
-- change alone does not change what users see. Text matches UK_TRADE_NOTE in
-- src/lib/gsp.ts.
-- Source: GOV.UK "Developing Countries Trading Scheme (DCTS): goods graduation
-- from 1 January 2026 to 31 December 2028" (published 30 Sept 2025, read
-- 6 Oct 2026), section 3.1: 19 chapters for India.
-- No other column changes. UAE/Japan/Australia keep preferential_tariff true:
-- since Run 8 that flag no longer produces a saving without loaded rates.
--
-- STEP 1 (read-only): run this first and keep the output.
--   SELECT country_code, name, status, effective_date, round, preferential_tariff, notes, updated_at
--   FROM public.fta_agreements ORDER BY country_code;
--
-- STEP 2: run the block below. It changes exactly 1 row or rolls back.
BEGIN;

UPDATE public.fta_agreements SET
  notes = 'India-UK CETA in force since 15 July 2026. DCTS preferences can still be claimed until 15 July 2028 (proofs of origin are not interchangeable), except in 19 chapters graduated for India from 1 Jan 2026 to 31 Dec 2028 (incl. Ch 52, 62, 63, 71, 73; GOV.UK notice of 30 Sept 2025). CETA preferential rates are not loaded in this app.',
  updated_at = now()
WHERE country_code = 'UK';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.fta_agreements
      WHERE country_code = 'UK' AND updated_at = now()) <> 1 THEN
    RAISE EXCEPTION 'expected exactly 1 updated row (UK); rolling back';
  END IF;
  IF (SELECT count(*) FROM public.fta_agreements WHERE updated_at = now()) <> 1 THEN
    RAISE EXCEPTION 'a row other than UK was touched; rolling back';
  END IF;
END $$;

COMMIT;

-- STEP 3 (read-only): re-run the STEP 1 SELECT; only the UK notes and
-- updated_at differ from STEP 1.
