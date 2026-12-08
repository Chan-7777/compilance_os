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

## Owner items
- Q1 to Q5 confirmed as written (7 Dec 2026).

## Next
- 06-05 (wave 4; 06-06 is also wave 4). Run /gsd-execute-phase 6.

## Mutation checks
- 06-03, check_ca_write.sql, each red then undone (rolled back): M-W1 CA delete policy -> "CA delete removed rows";
  M-W2 no company_id freeze -> "CA takes client row was not refused"; M-W3 no shipping_bill_no condition ->
  "rpc without shipping bill was not refused"; M-W4 exporter edits logged -> "exporter edits logged".

## Local DB runs
- Setup: start Docker Desktop; in supabase/config.toml change ports 5432x to 5532x and add [local_smtp] enabled = false
  (never commit; restore after). `npx supabase stop` then `start`, or old containers keep the old ports.
  After `db reset` wait for /auth/v1/health. Run the integration tests (twice for grants) before the SQL check: it needs four users.
- 7 Dec 2026, 06-02: 18 integration tests passed; check_ca_consent.sql ALL CHECKS PASSED.
- 7 Dec 2026, 06-03: before the migration, check_ca_write.sql failed ("expected 8 CA insert/update policies")
  and 3 of 4 new integration cases failed. After: ALL CHECKS PASSED (write and consent); ca-access and grants
  integration 22 passed, twice. check_ca_write.sql makes its own users. config.toml restored, stack stopped.
