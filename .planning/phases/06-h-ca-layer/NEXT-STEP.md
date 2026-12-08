# Phase 6 next step (lean mode: inline, no SUMMARY files, no verifier agent)

## Done
- 06-01: consent design written, D3 recorded.
- 06-02: migration 20261207000001 (not on production), consent controls; two commits "feat(06-02)".
  Gate: 1171 view and ca-links tests, tsc, tokens, ratchet (base d6ff6e3). New UI tests failed before the code.
  Do not release this branch before 06-10: Accept now sends p_scope, which production does not have yet.

- 06-03: migration 20261207000002 (not on production): CA write rules, company/shipment guard,
  ca_set_rodtep_claim, ca_change_log. tsc passes. Commit "feat(06-03)".
  Added beyond the plan: ca_change_log.client_company_id references companies ON DELETE CASCADE,
  so the log is erased with the client's account.

- 06-04: account role in the app (useAccountRole, CA menu, onboarding CA path, sidebar switch, RolePrompt).
  Commit "feat(06-04)". Gate: 2662 hooks, components and App tests, tsc, tokens, ratchet (base d6ff6e3), build.
  New tests failed before the code. One routing test changed: a CA-link holder with no role now keeps
  the Accountant access tab (D-13). Not seen in a browser yet.

- 06-05: migration 20261207000003 (not on production): ca_signoffs, ca_comments, ca_sign_off,
  add_item_comment, stale-mark triggers. Commit "feat(06-05)". tsc passes.
  For 06-08: add_item_comment from a client needs p_ca_company; sign-off errors are shown as raised
  ("Item not found.", "Only a firm owner or admin can sign off.", "Add a comment saying what needs fixing.").
  A cancelled invoice cannot be signed but still takes comments.

## Owner items
- Q1 to Q5 confirmed as written (7 Dec 2026).

## Next
- 06-07. Run /clear, then /gsd-execute-phase 6.

## Mutation checks
- 06-03, check_ca_write.sql, each red then undone (rolled back): M-W1 CA delete policy -> "CA delete removed rows";
  M-W2 no company_id freeze -> "CA takes client row was not refused"; M-W3 no shipping_bill_no condition ->
  "rpc without shipping bill was not refused"; M-W4 exporter edits logged -> "exporter edits logged".
- 06-05, check_ca_review.sql, each red then rolled back: M-R1 no needs_fix comment rule ->
  "needs_fix no comment was not refused"; M-R2 viewer may sign -> "viewer sign was not refused";
  M-R3 updated_at meaningful -> "updated_at only marked"; M-R4 backfill marks -> "rate backfill marked";
  M-R5 no live-link condition -> "firm reads 18 sign-offs after revoke".

## Local DB runs
- Setup: start Docker Desktop; in supabase/config.toml change ports 5432x to 5532x and add [local_smtp] enabled = false
  (never commit; restore after). `npx supabase stop` then `start`, or old containers keep the old ports.
  After `db reset` wait for /auth/v1/health. Run the integration tests (twice for grants) before the SQL check: it needs four users.
- 7 Dec 2026, 06-02: 18 integration tests passed; check_ca_consent.sql ALL CHECKS PASSED.
- 7 Dec 2026, 06-03: before the migration, check_ca_write.sql failed ("expected 8 CA insert/update policies")
  and 3 of 4 new integration cases failed. After: ALL CHECKS PASSED (write and consent); ca-access and grants
  integration 22 passed, twice. check_ca_write.sql makes its own users. config.toml restored, stack stopped.
- 8 Dec 2026, 06-05: before the migration, check_ca_review.sql failed (no ca_signoffs) and the 2 new
  integration cases failed. After: review and write checks ALL CHECKS PASSED; ca-access and grants
  24 passed, twice. check_ca_consent.sql passes after db reset + one integration run, but fails after two
  (it borrows the first four users and finds leftover links).

## 06-06 (8 Dec 2026), commit "feat(06-06)"
- Client view at /ca-dashboard/<clientId>, read only, all CA-05 screens. Not seen in a browser yet.
- Gate: 2827 components, hooks, App and routes tests, tsc, tokens, ratchet (base d6ff6e3), build.
- Tests failed before the code. Mutation checks (each killed, undone): RoDTEP backfill on in client view; checklist read-only guard removed.
- Differs from the plan: Label Checker gets no shipments (no noLocalSave prop); the Documents stage "Link invoice"
  button is now a write button, so exporter viewers see it greyed too; no test for the paywall bypass (D-01),
  it is the order of two lines in App renderView.
- A scope-1 shipment page shows a banner that IGST and BRC are not shared (rows there read "Not linked").
- Next: 06-07 (data entry).

## 06-07 (8 Dec 2026), commit "feat(06-07)"
- CA data entry in the client view (IGST, BRC/FIRC, AA & EPCG, RoDTEP via ca_set_rodtep_claim), no Delete,
  "Entered by" with History on those four screens for exporter and CA. Not seen in a browser yet.
- Gate: full suite without integration tests 4395 passed, tsc, tokens, ratchet (base d6ff6e3), build.
- Tests failed before the code. Mutation checks (each killed, undone): IGST Delete shown in client view;
  client-view RoDTEP using updateRodtepClaimStatus.
- Wording change for exporters too: a save that touches no row now says "Not saved. You may not have permission."
  (four tests in tracker-writes.test.tsx updated).
- The exporter screens now read ca_change_log: one more reason not to release before 06-10.
- Next: 06-08.

## 06-08 (8 Dec 2026), two commits "feat(06-08)"
- Review and sign-off on both sides: src/lib/ca-review.ts, src/components/review/, "Needs you today" fix rows.
  Not seen in a browser yet.
- Gate: full suite without integration tests 4424 passed, tsc, tokens, ratchet (base d6ff6e3), build.
- Mutation checks (each killed, undone): M-N1 marked-changed needs-fix rows kept; M-N2 a revoked firm's rows
  dropped; M-N3 review rows in tier 2. No dangerouslySetInnerHTML in src/components/review.
- Differs from the plan: no per-row review in Invoices/Checklist; a ReviewPanel sits under each screen
  (exporter Invoices lists all reviewed invoices, the CA's lists unlinked ones). It reloads on each visit.
- The CA's client home leaves the fix rows out.
- Tests came first for ca-review, the components and needs-today; the screen wiring tests came after the
  code and were then shown to fail without it.
- The exporter screens now read ca_signoffs and ca_comments: with those tables missing, production would
  show "Couldn't load review." Do not release before 06-10.
- Next: 06-09. Run /clear, then /gsd-execute-phase 6.
