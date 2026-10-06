# CA links with client consent — design (Run 3b, 29 Sept 2026)

Status: IMPLEMENTED and LIVE in Run 3c (29 Sept 2026) -- see HANDOFF
"Run 3c" and migration 20260929000002_ca_consent; where this text differs
from the migration, the migration wins. Originally: proposed. Builds on the
Run 3b containment (INSERT/UPDATE on `ca_relationships` revoked from
`authenticated` and `anon`; Add client paused; production audit: 0 links).

## Goal
A CA can ask to see a client's data. The client sees the request, accepts
or rejects it, and can revoke any CA at any time. Every CA read policy
applies only to accepted links. At no point does a CA learn a client's
`company_id`, and nobody can tell from the product whether an email has an
account.

## Data model — `ca_relationships` (one migration)
New columns:
- `status text not null default 'pending'`,
  check in (`pending`, `accepted`, `rejected`, `revoked`)
- `requested_by uuid` (auth user of the CA who asked)
- `ca_display_name text not null`: a snapshot of the CA company's name,
  taken at request time. The client reads the CA's name from here, so the
  `companies` policies never need to open the CA's row to the client.
- `decided_at timestamptz`, `decided_by uuid` (the client user who
  accepted, rejected or revoked)

Existing rows: none in production. The migration still sets any existing
row to `pending`, so nothing is ever grandfathered into access.
`added_at` stays as the request time.

## Who can do what
All state changes go through SECURITY DEFINER functions with
`SET search_path = ''`. Direct INSERT/UPDATE stays revoked, so no
policy's USING clause can double as a check again.

| Action | Function | Who | Rule |
|---|---|---|---|
| Request | `request_ca_link(p_email text, p_label text)` | CA user, role owner/admin | Exact, case-insensitive email match on `user_profiles`. Inserts `pending` with `ca_company_id = get_user_company_id()`. Returns **nothing identifying**: the same "request sent if that account exists" answer whether the email exists, is your own company, or is already linked. Never returns `company_id`. |
| Accept / reject | `respond_ca_link(p_link_id uuid, p_accept boolean)` | Client user, role owner/admin | Row must be `pending` and `client_company_id = get_user_company_id()`. Sets status, `decided_at`, `decided_by`. |
| Revoke | `revoke_ca_link(p_link_id uuid)` | Client user, role owner/admin | Row must be `accepted` or `pending` for the caller's company. Sets `revoked`. Kept as a record, not deleted. |
| Withdraw / remove | direct DELETE (kept) | CA | The existing policy limits it to the CA's own rows. |

Anti-abuse inside `request_ca_link`:
- At most N requests per CA company per day (proposed 20), using the
  existing `rate_limits` table.
- No new request for the same pair within 30 days of a `rejected` or
  `revoked` decision. Because of the unique (ca, client) constraint, a CA
  must first delete the old row, and the function refuses while the
  cool-down runs.
- `EXECUTE` is granted to `authenticated` only and revoked from `anon`
  and `public`.

## Policies
- `ca_relationships` SELECT:
  - CA side (existing): `ca_company_id = own company`.
  - New client side: `client_company_id = own company`, so the client
    sees incoming requests and active CAs.
- Every CA read policy adds `AND status = 'accepted'` to its subquery:
  `ca_can_read_client_companies`, `ca_can_read_client_shipments`,
  `invoices_ca_read`, `invoice_lines_ca_read`.
- `ca_can_read_client_shipments` currently targets role `{public}`. It is
  narrowed to `authenticated` like the others.
- Before acceptance, the CA sees only its own row: the label it typed,
  the status and the date. It sees no client name and no client data.

## UI
- **CA Dashboard**: the "Add client" form returns as "Request access"
  (email + label). It always answers "If that email has a ComplianceOS
  account, they'll see your request." The list shows each link with a
  status: *Awaiting approval* (no data), *Active* (data as today),
  *Declined* / *Revoked* (no data; Remove). Remove must report a failed
  or 0-row delete (today it ignores both).
- **Settings → "Accountant access"** (client side, owner/admin only):
  - Pending requests: CA name (the snapshot), date, **Accept** / **Reject**.
  - Active CAs: **Revoke**, with a note that the CA immediately loses
    access to shipments and invoices.
  - A badge on Settings in the sidebar when a request is pending.
    No email in v1.

## Tests (written first)
- SQL check script (the successor to
  `scripts/sql/check_ca_relationships_contained.sql`):
  - pending, rejected and revoked links grant no read on any of the four
    tables; an accepted link does;
  - a client cannot respond for another company, and a `viewer` cannot
    respond at all;
  - `request_ca_link` gives the same answer for an unknown email, your
    own email and an existing link;
  - direct INSERT/UPDATE is still refused;
  - the cool-down and rate limit hold;
  - policy diff = exactly the intended changes.
- Vitest: the CA Dashboard status states and Remove failures; the
  Settings accept, reject and revoke flows and their failure alerts.

## Release order
1. Migration (columns, functions, policies). Safe before the frontend:
   Add client is paused, and there are 0 links in production.
2. Frontend (CA Dashboard + Settings).
3. Signed-in check with two accounts: the CA requests, the client
   accepts, the CA sees data; the client revokes, the CA sees none.

## Decisions for the owner
1. Who on the client side may approve: owner/admin only (recommended), or
   any user?
2. Cool-down after reject/revoke: 30 days (proposed)?
3. Should an accepted CA see all past data (as today) or only data from
   the link date? All past data is recommended, because a CA reviews
   history.
4. Is an in-app notice enough for v1, or should the client get an email?

## Razorpay: company_id in payment-link notes
- Where it is: `razorpay-create-link` sends
  `notes: { company_id, plan, user_id }`. `razorpay-webhook` reads
  `notes.company_id` to set the plan, after a signature check.
- Razorpay's own docs describe `notes` only as "Key-value pair that can
  be used to store additional information about the entity". They never
  document it as shown to the customer. What the payer sees is
  `description`, the amount and the customer details. The callback
  redirect carries only `razorpay_payment_id`, `razorpay_payment_link_id`,
  `razorpay_payment_link_reference_id`, `razorpay_payment_link_status`
  and `razorpay_signature`, not notes. Sources:
  https://razorpay.com/docs/api/payments/payment-links/create-standard/ ,
  https://razorpay.com/docs/payments/payment-links/apis/
- Not verified by experiment: the docs do not describe the hosted link
  page or the notification email in detail. A test-mode link would settle
  it.
- Risk now: low.
  - The payer is the company's own user, who already knows its id.
  - Since Run 3b, knowing a company_id no longer lets anyone create a link.
  - Razorpay (a processor) holds it either way.
- Recommendation: no urgent change. When the consent work lands, stop
  sending ids in notes. Instead, store a `payment_attempts` row (id,
  company_id, plan, user_id) server-side, pass only its id as
  `reference_id`, and have the webhook look the company up from it. Then
  no internal id leaves the system at all.
- Related, seen while reading: the function's default `callback_url` is
  `https://app.complianceos.in/?payment=success`, which is not the live
  domain (`www.complianceos.co.in`). It only applies when the app sends
  no callback_url. Upgrade.tsx does send one, but the default should be
  corrected or removed. It also accepts any client-supplied
  `callback_url`: consider allow-listing the app origin.
