-- RoDTEP tariff-line validity (Run 6, 30 Sept 2026).
--
-- Notifications 39/2024-25 (w.e.f. 10.10.2024), 10/2025-26 (01.05.2025) and
-- 15/2026-27 (01.05.2026) add and omit Appendix 4R tariff lines. An omitted
-- line still carries its rate for exports before the omission; an added line
-- has none before it takes effect. NULL = open-ended (the 10.10.2024 appendix
-- rows). The app dates a row with datedRodtepRate (src/lib/rodtep.ts); outside
-- its window a line has no rate.
--
-- rate 0 is a line printed NIL in the appendix: listed, not eligible.
--
-- Additive and nullable: the live frontend selects (hs_code, rate) only and is
-- unaffected. Rows are loaded by scripts/seed_rodtep.mjs --apply from
-- scripts/data/rodtep_rates_rows.json after this runs.

ALTER TABLE public.rodtep_rates
  ADD COLUMN valid_from date,
  ADD COLUMN valid_until date,
  ADD CONSTRAINT rodtep_rates_validity_order
    CHECK (valid_from IS NULL OR valid_until IS NULL OR valid_from <= valid_until),
  ADD CONSTRAINT rodtep_rates_rate_nonnegative CHECK (rate >= 0);
