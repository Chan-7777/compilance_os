-- Run 9 (6 Oct 2026): read-only grants audit of every public table.
-- One row per table: RLS on/off, the privileges anon and authenticated hold,
-- and the policies per command with the roles they apply to.
-- Read-only: SELECTs on catalogs only. Paste the full result back.
WITH t AS (
  SELECT c.oid, c.relname, c.relrowsecurity AS rls, c.relforcerowsecurity AS rls_forced
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
),
privs AS (
  SELECT t.relname, g.grantee, string_agg(g.privilege_type, ',' ORDER BY g.privilege_type) AS p
  FROM t
  JOIN information_schema.role_table_grants g
    ON g.table_schema = 'public' AND g.table_name = t.relname
  WHERE g.grantee IN ('anon', 'authenticated')
  GROUP BY t.relname, g.grantee
),
pol AS (
  SELECT tablename,
         string_agg(cmd || '[' || array_to_string(roles, '|') || ']:' || policyname,
                    '; ' ORDER BY cmd, policyname) AS policies
  FROM pg_policies
  WHERE schemaname = 'public'
  GROUP BY tablename
)
SELECT t.relname AS table_name,
       t.rls,
       t.rls_forced,
       coalesce(a.p, '-')  AS anon_privs,
       coalesce(u.p, '-')  AS authenticated_privs,
       coalesce(pol.policies, '(no policies)') AS policies
FROM t
LEFT JOIN privs a ON a.relname = t.relname AND a.grantee = 'anon'
LEFT JOIN privs u ON u.relname = t.relname AND u.grantee = 'authenticated'
LEFT JOIN pol ON pol.tablename = t.relname
ORDER BY t.relname;

-- Also (read-only): default privileges that new tables will inherit.
-- SELECT pg_get_userbyid(defaclrole) AS owner, defaclobjtype, defaclacl
-- FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace
-- WHERE n.nspname = 'public';
