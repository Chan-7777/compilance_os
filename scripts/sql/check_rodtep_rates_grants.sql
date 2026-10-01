-- Read-only. Run 7: rodtep_rates must be SELECT-only for anon/authenticated.
-- Expect: anon and authenticated -> select true (anon still filtered by RLS),
-- insert/update/delete/truncate false; service_role -> all true.
SELECT r AS role,
  has_table_privilege(r, 'public.rodtep_rates', 'SELECT')   AS sel,
  has_table_privilege(r, 'public.rodtep_rates', 'INSERT')   AS ins,
  has_table_privilege(r, 'public.rodtep_rates', 'UPDATE')   AS upd,
  has_table_privilege(r, 'public.rodtep_rates', 'DELETE')   AS del,
  has_table_privilege(r, 'public.rodtep_rates', 'TRUNCATE') AS trunc
FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS r
ORDER BY r;
