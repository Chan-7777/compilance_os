-- Export realisation deadline inputs (9 Oct 2026).
--
-- The realisation period runs from the shipment date for goods (FEMA
-- 23(R)/2026-RB Reg 5(1)), so the BRC screen counts from the linked
-- shipment's date and says where that date came from:
--   shipments.date_source = 'shipping_bill'  set by the shipping-bill import
--                           'entered'        typed in by the user (default)
--
-- Backfill: shipping_bill_no is written only by the shipping-bill import
-- (src/lib/sb-import.ts), which always sets date from the bill, and by the
-- demo seed, whose dates are its bills' dates. Any future screen that edits
-- shipments.date by hand must set date_source = 'entered' with it.
--
-- AD bank dates on a BRC/FIRC record:
--   ad_extended_due_date   extension granted by the AD bank (Reg 5 proviso)
--   ad_confirmed_due_date  due date the AD bank has confirmed; overrides the
--                          computed and extended dates and clears the
--                          "confirm with your AD bank" label
--
-- Additive: the live frontend never selects these columns. Table-level grants
-- already cover new columns.

ALTER TABLE public.shipments
  ADD COLUMN date_source text NOT NULL DEFAULT 'entered',
  ADD CONSTRAINT shipments_date_source_check CHECK (date_source IN ('entered', 'shipping_bill'));

UPDATE public.shipments SET date_source = 'shipping_bill' WHERE shipping_bill_no IS NOT NULL;

ALTER TABLE public.brc_firc_records
  ADD COLUMN ad_extended_due_date date,
  ADD COLUMN ad_confirmed_due_date date;
