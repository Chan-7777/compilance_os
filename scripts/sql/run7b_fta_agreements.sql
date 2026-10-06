-- Run 7b (6 Oct 2026): correct the EU, US and UK rows of fta_agreements.
-- The app overlays these rows onto src/data/fta.ts at runtime, so the code
-- fix alone does not change what users see. Text matches src/lib/gsp.ts.
-- Sources: Proclamation 9902 (84 FR 26323); CBP GSP page; Reg (EU) 2025/1909;
-- EC EU-India agreements page (11 Sept 2026); GOV.UK DCTS India graduation (4 Sept 2026).
--
-- STEP 1 (read-only): run this first and keep the output.
--   SELECT country_code, name, status, effective_date, round, preferential_tariff, notes, updated_at
--   FROM public.fta_agreements ORDER BY country_code;
--
-- STEP 2: run the block below. It changes exactly 3 rows or rolls back.
BEGIN;

UPDATE public.fta_agreements SET
  notes = 'No GSP: India''s designation was terminated effective 5 June 2019 (Proclamation 9902), and the US GSP programme lapsed on 31 Dec 2020 (pending Congressional renewal). No FTA.',
  updated_at = now()
WHERE country_code = 'US';

UPDATE public.fta_agreements SET
  name = 'India-UK CETA',
  status = 'Active',
  effective_date = DATE '2026-07-15',
  round = NULL,
  -- false on purpose: true makes the app estimate MFN - 3.5, not a CETA rate.
  preferential_tariff = false,
  notes = 'India-UK CETA in force since 15 July 2026. DCTS preferences can still be claimed until 15 July 2028 (proofs of origin are not interchangeable). CETA preferential rates are not loaded in this app.',
  updated_at = now()
WHERE country_code = 'UK';

UPDATE public.fta_agreements SET
  round = 'Concluded, not in force',
  notes = 'India-EU FTA concluded 27 Jan 2026; Commission proposed signature and conclusion to the Council on 11 Sept 2026. Not in force: MFN applies, and EU GSP is suspended for India in 12 sections from 1 Jan 2026 (Reg (EU) 2025/1909).',
  updated_at = now()
WHERE country_code = 'EU';

DO $$
BEGIN
  IF (SELECT count(*) FROM public.fta_agreements
      WHERE country_code IN ('US', 'UK', 'EU') AND updated_at >= now() - interval '1 minute') <> 3 THEN
    RAISE EXCEPTION 'expected exactly 3 updated rows (US, UK, EU); rolling back';
  END IF;
END $$;

COMMIT;

-- STEP 3 (read-only): re-run the STEP 1 SELECT; US/UK/EU notes as above.
