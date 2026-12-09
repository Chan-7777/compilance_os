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

## Phase 6 design (D3) - 7 Dec 2026

### What a CA reads
| | Scope 1: link accepted before Phase 6 | Scope 2: approved or newly accepted |
|---|---|---|
| Company profile, shipments, invoices, invoice lines | yes | yes |
| IGST claims, BRC/FIRC and realisation, AA and EPCG licences, checklist ticks | no | yes |
| Product and markets (two values through a definer function, not the settings table) | no | yes |
| Review, sign-off, comments, CA change history | no | yes |
| Masters (buyers, products, bank accounts, signatories), Settings, API keys, audit log | never | never |

- The client's plan never limits the view in this phase (D-01).
- A new acceptance gets scope 2. An old link stays scope 1 until a client owner/admin presses approve; nothing new is disclosed before that (D-02).
- All or nothing; the client does not pick areas (D-03).
- A link covers the whole company, all branches. No branch work (D-16).

### What a CA writes
- A per-link "Can enter data" switch: off by default, set only by a client owner/admin, needs scope 2, cleared on revoke. Turning it off keeps read access (D-04).
- IGST claims, BRC/FIRC, AA and EPCG by row policies, plus RoDTEP claim status on shipments through one definer function. No shipments, invoices or company profile. There is no other write path (D-05).
- A CA never deletes; the database keeps the row (D-06).
- A trigger logs every CA insert and update with old and new values. Rows show "Entered by <firm>, <date>" from that log (D-07).

### Review and sign-off
| Item | Where it is signed off |
|---|---|
| Issued invoice | Shipment strip when linked, else the client's Invoices screen |
| IGST claim, BRC/FIRC row | Shipment strip when linked, else the client's own screen |
| RoDTEP claim (a shipment with a shipping bill) | Shipment strip |
| Checklist, one per company per country | The client's Checklist screen |

- Items are as listed (D-08). Statuses: signed, or needs fix with a required comment; the exporter sees it and can reply (D-10).
- Editing a meaningful field marks the sign-off "Changed since sign-off" (who, when), keeps history and returns the item to the CA's list (D-09).
- Sign-offs from several firms stay separate. Sign-offs, comments and the log snapshot the firm id and name and never reference ca_relationships: the client keeps them after revoke or removal, the CA loses all access (D-11).
- Firm viewers comment but cannot sign off.

### Roles
- Exporter, CA/CHA or Both is chosen at onboarding step 1; the sign-up form is unchanged (D-12).
- Both = one company with account_role 'both' and a sidebar switch; no multi-company membership (D-13).
- account_role NULL means not asked; owners/admins get a one-time prompt at next sign-in (D-14).
- Optional ICAI membership or CHA licence number, unverified, shown to the client as "not verified" (D-15).

### Research flags
| Flag | Resolution | Built in |
|---|---|---|
| R1 | Open EDPMS has no data until Phase 9: filter shown disabled, "Not recorded yet", never a number | 06-09 |
| R2 | CA writes RoDTEP status only through ca_set_rodtep_claim; no CA UPDATE policy on shipments | 06-03 |
| R3 | A guard trigger freezes company_id, id and created_at and checks the shipment's company | 06-03 |
| R4 | No foreign key from sign-offs, comments or log to ca_relationships | 06-03, 06-05 |
| R5 | Checklist sign-off is per company per country | 06-05, 06-08 |
| R6 | Product and markets come from ca_client_context, scope 2 only; no policy on user_settings | 06-02 |
| R7 | The RoDTEP screen's on-load rate backfill and CSV import never run in the client view | 06-06 |
| R8 | A denied CA delete returns 0 rows with no error: tests assert the row survives, no Delete for a CA, 0-row saves count as failures | 06-03, 06-07 |
| R9 | "To sign off" = issued invoices, IGST claims, BRC/FIRC rows, shipments with a shipping bill and checklist rows, all dates, with no current signed sign-off from this firm, or one marked changed | 06-08, 06-09 |
| R10 | Meaningful-field lists per table; a null-to-value RoDTEP rate backfill and shipment_id cascades are ignored; linking or unlinking an issued commercial invoice marks that shipment's RoDTEP sign-off changed | 06-05 |
| R11 | Every review feature needs scope 2 | 06-05 |
| R12 | Data entry is for CA-firm owners/admins only | 06-03 |

### Consent wording (used verbatim)
- Accepting a request: "{Firm} will be able to see your company profile, shipments, invoices and invoice lines, IGST refund claims, BRC/FIRC and payment records, Advance Authorisation and EPCG licences, checklist ticks, your product and export markets, and the history of changes it makes. It can review, comment on and sign off these records. It cannot see your buyers, products, bank accounts, signatories or settings. You can remove access at any time."
- Approving wider access on an old link: "{Firm} can now see your company profile, shipments and invoices. If you approve, it will also see IGST refund claims, BRC/FIRC and payment records, Advance Authorisation and EPCG licences, checklist ticks, your product and export markets, and the history of changes it makes, and it can review, comment on and sign off your records. Nothing changes unless you approve."
- Beside "Can enter data": "Let {firm} add and edit your IGST claims, BRC/FIRC and payment records, RoDTEP claim status and Advance Authorisation and EPCG entries, and add new shipments for you, paid by {firm}. It cannot delete anything or change existing shipments, invoices or your company profile. Every change is recorded. You can turn this off at any time." (8 Dec 2026, Phase 7 D-16)

### Owner to confirm (all confirmed as written, 7 Dec 2026)
- Q1: Open EDPMS is shown as "Not recorded yet" until Phase 9 (R1).
- Q2: Sign-off covers issued invoices only, not drafts.
- Q3: CA-firm viewers cannot enter data (R12).
- Q4: Branches are deferred to their own phase (D-16 was Claude's recommendation).
- Q5: Onboarding step 1 offers Exporter, CA/CHA, Both (exporter and CA); the "I export and import" card goes, since the app has no import features (NAV-04).
