-- Run 9 (6 Oct 2026): least-privilege table grants for anon and authenticated.
-- The baseline granted ALL on every public table to both roles. RLS limits
-- SELECT/INSERT/UPDATE/DELETE, but TRUNCATE ignores RLS, and a write grant
-- with no policy behind it is one mistaken policy away from being live.
--
-- 1. TRUNCATE: revoked from anon and authenticated on every public table.
-- 2. anon: no INSERT/UPDATE/DELETE anywhere except INSERT on cbam_leads (the
--    public CBAM checker). Every other write policy that names anon ("public")
--    needs auth.uid() or get_user_company_id(), which are null for anon.
-- 3. authenticated: INSERT/UPDATE/DELETE revoked where no policy permits that
--    command. Tables with a policy for the command keep the grant (including
--    api_keys, which no code uses: drop it by its own migration if wanted).
-- SELECT is unchanged. service_role and SECURITY DEFINER functions (owner
-- postgres: handle_new_user, the CA link RPCs) are unaffected. Edge functions
-- write with the service role key.

-- 1
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- 2
REVOKE INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM anon;
GRANT INSERT ON public.cbam_leads TO anon;

-- 3: reference data, read-only to users (SELECT policy or no policy at all)
REVOKE INSERT, UPDATE, DELETE ON
  public.certifications,
  public.countries,
  public.export_schemes,
  public.fta_agreements,
  public.hs_codes,
  public.hs_tariff_rates,
  public.product_categories,
  public.regulatory_changes,
  public.sanctions_aliases,
  public.sanctions_entries
FROM authenticated;

-- 3: user tables where only some commands have a policy
REVOKE INSERT, UPDATE, DELETE ON public.cbam_leads   FROM authenticated; -- SELECT only
REVOKE INSERT, UPDATE, DELETE ON public.user_profiles FROM authenticated; -- SELECT only; rows made by handle_new_user
-- companies: UPDATE is NOT touched. Production grants authenticated UPDATE per
-- column (baseline: name, gstin, onboarded_at, ...), never plan/billing
-- columns; a table-level REVOKE UPDATE would revoke those column grants too.
REVOKE INSERT, DELETE         ON public.companies     FROM authenticated; -- SELECT, UPDATE (columns)
REVOKE UPDATE, DELETE         ON public.audit_log     FROM authenticated; -- SELECT, INSERT
REVOKE DELETE                 ON public.user_settings FROM authenticated; -- SELECT, INSERT, UPDATE
