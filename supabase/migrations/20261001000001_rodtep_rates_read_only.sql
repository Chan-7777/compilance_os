-- rodtep_rates is reference data: read-only for app roles (Run 7, 1 Oct 2026).
--
-- RLS allows authenticated SELECT only (anon has no policy), but the baseline
-- grants ALL to anon and authenticated. Today RLS blocks INSERT/UPDATE/
-- DELETE (no policy) and PostgREST exposes no TRUNCATE, but RLS never covers
-- TRUNCATE: any SQL that runs as these roles (an invoker-rights function, a
-- policy added by mistake) would inherit the write grant. Make the grant
-- match the policy. Writes come only from scripts/seed_rodtep.mjs
-- (service_role) and the SQL editor (postgres); neither is touched here.
-- SELECT stays granted: the app reads rates as authenticated.

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.rodtep_rates FROM anon, authenticated;
