-- Checklist ticks: one row per (company, shipment-or-none, country) (27 Oct 2026, FIX-24).
--
-- Why: checklist_progress.shipment_id is nullable and the unique constraint
-- treated every NULL as different, so the app's upsert
--   onConflict 'company_id,shipment_id,country_code'
-- never conflicted when no shipment was picked: each save inserted a new row
-- and a refresh could load an older one, so a tick did not survive.
--
-- What this does, in order:
--   1. Merge: in every group of rows sharing (company_id, country_code,
--      shipment_id, NULL counted as equal) that has more than one row, the
--      newest row (updated_at, then id) gets the union of the group's
--      checked_items. Where the same key appears more than once the newest
--      value wins. Rows that are alone in their group are not updated.
--   2. Delete: the strictly older rows of those groups. A row outside a
--      duplicate group is never deleted, and groups never cross companies.
--   3. Replace the unique constraint with UNIQUE NULLS NOT DISTINCT, under
--      the SAME name, so the frontend onConflict string stays valid.
--
-- Data effect: duplicate groups shrink to their newest row, which now holds
-- every tick the group held. This delete cannot be undone without a backup.
--
-- Needs PostgreSQL 15 or later (NULLS NOT DISTINCT). Production was confirmed
-- as PostgreSQL 17.6 and the local stack is 17.
--
-- No new table, so no grants. RLS policies, indexes and the updated_at trigger
-- are unchanged.

UPDATE public.checklist_progress k
SET checked_items = m.merged
FROM (
  SELECT t.newest_id,
         jsonb_object_agg(e.key, e.value ORDER BY a.updated_at, a.id) AS merged
  FROM (
    SELECT company_id, country_code, shipment_id,
           (array_agg(id ORDER BY updated_at DESC, id DESC))[1] AS newest_id
    FROM public.checklist_progress
    GROUP BY company_id, country_code, shipment_id
    HAVING count(*) > 1
  ) t
  JOIN public.checklist_progress a
    ON a.company_id = t.company_id
   AND a.country_code = t.country_code
   AND a.shipment_id IS NOT DISTINCT FROM t.shipment_id
  CROSS JOIN LATERAL jsonb_each(
    CASE WHEN jsonb_typeof(a.checked_items) = 'object' THEN a.checked_items ELSE '{}'::jsonb END
  ) e
  GROUP BY t.newest_id
) m
WHERE k.id = m.newest_id;

DELETE FROM public.checklist_progress a
USING public.checklist_progress b
WHERE a.company_id = b.company_id
  AND a.country_code = b.country_code
  AND a.shipment_id IS NOT DISTINCT FROM b.shipment_id
  AND (a.updated_at, a.id) < (b.updated_at, b.id);

ALTER TABLE public.checklist_progress
  DROP CONSTRAINT checklist_progress_company_id_shipment_id_country_code_key,
  ADD CONSTRAINT checklist_progress_company_id_shipment_id_country_code_key
    UNIQUE NULLS NOT DISTINCT (company_id, shipment_id, country_code);
