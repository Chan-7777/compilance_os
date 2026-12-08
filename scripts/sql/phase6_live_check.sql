-- Phase 6 before/after check. READ ONLY: one SELECT, one result set.
-- "outside_*" rows must be identical before and after the push.
WITH new_policies(t, p) AS (
  VALUES ('igst_claims','igst_claims_ca_read'), ('igst_claims','igst_claims_ca_insert'), ('igst_claims','igst_claims_ca_update'),
         ('brc_firc_records','brc_firc_records_ca_read'), ('brc_firc_records','brc_firc_records_ca_insert'), ('brc_firc_records','brc_firc_records_ca_update'),
         ('aa_licenses','aa_licenses_ca_read'), ('aa_licenses','aa_licenses_ca_insert'), ('aa_licenses','aa_licenses_ca_update'),
         ('epcg_licenses','epcg_licenses_ca_read'), ('epcg_licenses','epcg_licenses_ca_insert'), ('epcg_licenses','epcg_licenses_ca_update'),
         ('checklist_progress','checklist_progress_ca_read')
), new_tables(t) AS (
  VALUES ('ca_signoffs'), ('ca_comments'), ('ca_change_log')
), outside_policies AS (
  SELECT concat_ws('|', schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check) AS d
    FROM pg_policies
   WHERE NOT (schemaname = 'public' AND (tablename IN (SELECT t FROM new_tables)
              OR (tablename, policyname) IN (SELECT t, p FROM new_policies)))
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
), outside_table_grants AS (
  SELECT concat_ws('|', t, grantee, priv) AS d FROM grants
   WHERE col IS NULL AND grantee IN ('anon', 'authenticated', 'PUBLIC') AND t NOT IN (SELECT t FROM new_tables)
), outside_column_grants AS (
  SELECT concat_ws('|', t, col, grantee, priv) AS d FROM grants
   WHERE col IS NOT NULL AND grantee IN ('anon', 'authenticated', 'PUBLIC') AND t NOT IN (SELECT t FROM new_tables)
     AND NOT (t IN ('companies', 'ca_relationships')
              AND col IN ('account_role', 'ca_membership_no', 'scope_version', 'can_write'))
)
SELECT 'policies_total' AS key, count(*)::text AS value FROM pg_policies
UNION ALL SELECT 'outside_policies', count(*) || ' ' || md5(coalesce(string_agg(d, E'\n' ORDER BY d), '')) FROM outside_policies
UNION ALL SELECT 'outside_table_grants', count(*) || ' ' || md5(coalesce(string_agg(d, E'\n' ORDER BY d), '')) FROM outside_table_grants
UNION ALL SELECT 'outside_column_grants', count(*) || ' ' || md5(coalesce(string_agg(d, E'\n' ORDER BY d), '')) FROM outside_column_grants
UNION ALL SELECT 'rows_companies', count(*)::text FROM public.companies
UNION ALL SELECT 'rows_shipments', count(*)::text FROM public.shipments
UNION ALL SELECT 'rows_ca_relationships', count(*)::text FROM public.ca_relationships
UNION ALL
SELECT 'fn ' || p.oid::regprocedure::text,
       format('definer=%s config=%s anon=%s authenticated=%s', p.prosecdef, coalesce(p.proconfig::text, '-'),
              has_function_privilege('anon', p.oid, 'EXECUTE'), has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname IN (
   'ca_full_client_ids', 'ca_writable_client_ids', 'respond_ca_link', 'approve_ca_scope', 'set_ca_write',
   'request_ca_link', 'revoke_ca_link', 'list_ca_links', 'list_incoming_ca_links', 'ca_client_context',
   'ca_recovery_guard', 'ca_set_rodtep_claim', 'ca_log_change', 'ca_review_item', 'ca_sign_off',
   'add_item_comment', 'ca_mark_changed', 'ca_stale_signoff', 'ca_stale_invoice_link')
UNION ALL
SELECT 'grants ' || t.t,
       coalesce((SELECT string_agg(g.grantee || ':' || g.priv, ',' ORDER BY g.grantee, g.priv)
                   FROM grants g
                  WHERE g.col IS NULL AND g.t = t.t AND g.grantee IN ('anon', 'authenticated', 'PUBLIC')), 'none')
  FROM new_tables t
 WHERE to_regclass('public.' || t.t) IS NOT NULL
ORDER BY 1;
