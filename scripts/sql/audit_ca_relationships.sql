-- Audit every CA link (Run 3b). For the OWNER to run in the production SQL
-- editor. Read-only. Not run by the assistant with any key.
--
-- Any row you do not recognise is a company that could read another
-- company's companies row, shipments, invoices and invoice lines.
-- ca_relationships has no created_at column; added_at is its creation time.

select
  r.id                    as link_id,
  r.added_at              as linked_at,
  r.ca_company_id,
  ca.name                 as ca_company,
  r.client_company_id,
  cl.name                 as client_company,
  r.client_label,
  (ca.id is null)         as ca_company_missing,
  (cl.id is null)         as client_company_missing
from public.ca_relationships r
left join public.companies ca on ca.id = r.ca_company_id
left join public.companies cl on cl.id = r.client_company_id
order by r.added_at;
