-- Phase 8 before/after check. READ ONLY: one SELECT, one result set, and it runs
-- both before and after the push (auto_created is read through to_jsonb).
-- Before: "predict_*" is what the backfill will create, per company.
-- After: "auto_*" must equal those numbers, "predict_*" and "duplicate_auto_*"
-- must be gone, and "outside_*" must be identical to before.
-- sb_key() is written out here: the read-only login may not call it.
-- Run: npx supabase db query --linked --read-only -f scripts/sql/phase8_live_check.sql
-- Migration versions: npx supabase migration list --linked.
WITH billed AS (
  SELECT s.company_id, s.id, nullif(upper(regexp_replace(s.shipping_bill_no, '\s', '', 'g')), '') AS sb
    FROM public.shipments s
   WHERE nullif(upper(regexp_replace(s.shipping_bill_no, '\s', '', 'g')), '') IS NOT NULL
), predict_igst AS (
  SELECT b.company_id, count(DISTINCT b.sb) AS n FROM billed b
   WHERE NOT EXISTS (SELECT 1 FROM public.igst_claims c
                      WHERE c.company_id = b.company_id
                        AND (c.shipment_id = b.id OR nullif(upper(regexp_replace(c.shipping_bill_no, '\s', '', 'g')), '') = b.sb))
   GROUP BY b.company_id
), predict_brc AS (
  SELECT b.company_id, count(*) AS n FROM billed b
   WHERE NOT EXISTS (SELECT 1 FROM public.brc_firc_records r WHERE r.shipment_id = b.id)
   GROUP BY b.company_id
), auto_rows AS (
  SELECT 'igst' AS kind, company_id, shipment_id FROM public.igst_claims c
   WHERE (to_jsonb(c)->>'auto_created')::boolean
  UNION ALL
  SELECT 'brc', company_id, shipment_id FROM public.brc_firc_records r
   WHERE (to_jsonb(r)->>'auto_created')::boolean
), grants AS (
  -- From the catalogs: information_schema hides grants from a read-only login.
  SELECT c.relname::text AS t, NULL::text AS col,
         CASE x.grantee WHEN 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END AS grantee, x.privilege_type AS priv
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(c.relacl) x
   WHERE n.nspname = 'public'
  UNION ALL
  SELECT c.relname::text, a.attname::text,
         CASE x.grantee WHEN 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END, x.privilege_type
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace,
         aclexplode(a.attacl) x
   WHERE n.nspname = 'public' AND NOT a.attisdropped
), outside_policies AS (
  SELECT concat_ws('|', schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check) AS d
    FROM pg_policies WHERE NOT (schemaname = 'public' AND tablename = 'licence_shipments')
), outside_grants AS (
  SELECT concat_ws('|', t, col, grantee, priv) AS d FROM grants
   WHERE grantee IN ('anon', 'authenticated', 'PUBLIC') AND t NOT LIKE '%licence\_shipments%'
     AND t NOT LIKE '%one\_auto\_per\_shipment'
)
SELECT 'predict_igst ' || company_id AS key, n::text AS value FROM predict_igst
UNION ALL SELECT 'predict_brc ' || company_id, n::text FROM predict_brc
UNION ALL SELECT 'auto_' || kind || ' ' || company_id, count(*)::text FROM auto_rows GROUP BY kind, company_id
UNION ALL SELECT 'duplicate_auto_' || kind || ' ' || shipment_id, count(*)::text FROM auto_rows GROUP BY kind, shipment_id HAVING count(*) > 1
UNION ALL SELECT 'outside_policies', count(*) || ' ' || md5(coalesce(string_agg(d, E'\n' ORDER BY d), '')) FROM outside_policies
UNION ALL SELECT 'outside_grants', count(*) || ' ' || md5(coalesce(string_agg(d, E'\n' ORDER BY d), '')) FROM outside_grants
UNION ALL SELECT 'rows_companies', count(*)::text FROM public.companies
UNION ALL SELECT 'rows_shipments', count(*)::text FROM public.shipments
UNION ALL SELECT 'rows_igst_claims', count(*)::text FROM public.igst_claims
UNION ALL SELECT 'rows_brc_firc_records', count(*)::text FROM public.brc_firc_records
ORDER BY 1;
