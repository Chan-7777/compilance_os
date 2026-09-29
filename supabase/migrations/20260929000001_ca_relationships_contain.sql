-- Contain CA linking (Run 3b).
--
-- Policy ca_can_manage_own_relationships is FOR ALL with USING
-- (ca_company_id = own company) and no WITH CHECK, so any signed-in company
-- could INSERT or UPDATE a row naming ANY client_company_id. That row grants
-- read access to the client's companies row, shipments, invoices and invoice
-- lines (ca_can_read_client_*, invoices_ca_read, invoice_lines_ca_read), and
-- the client can neither see nor remove it.
--
-- Until a consent flow exists, API roles may not create or repoint a link.
-- A CA keeps SELECT and DELETE on its own rows (the policy still limits both
-- to ca_company_id = own company). Policies are NOT changed here; existing
-- links keep working. service_role and the table owner are unaffected.

REVOKE INSERT, UPDATE ON TABLE public.ca_relationships FROM authenticated, anon;
