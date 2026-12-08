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

## 06-09 (8 Dec 2026), two commits "feat(06-09)" and "fix(06-09)"; Task 3 NOT run
- CA home "Clients": src/components/ca/{ca-home.ts, CAHome.tsx, CaLinks.tsx}. CADashboard.tsx removed.
  Not seen in a browser yet.
- Gate: full suite without integration tests had 1 failure of 4447 (page-header test expected a sidebar item a
  non-CA account does not have), fixed; then App, ca, views CA tests and src/test: 378 passed. tsc, tokens,
  ratchet (base d6ff6e3), build (build ran before the last lint fix).
- Mutation checks (ca-home.ts, each killed, undone): M-C1 day 31 counted; M-C2 confirm_with_ad overdue;
  M-C3 realised counted overdue (same overdue test as M-C2); M-C4 scope 1 read as zero; M-C5 EDPMS a number
  (EDPMS test); M-C6 needs_fix left out (to-sign-off test).
- Tests were written with the code; no failing-first run was recorded.
- Differs from the plan: page title is "Clients" (sidebar still "CA Dashboard"); IGST is not loaded separately
  (review items read it); "Clients" and "Active shipments" summary tiles are gone (All N button; per link row);
  active shipments and last shipment now count shipments without an HS code too; the "critical alerts" cell,
  which was always empty, is removed.

## Next
- 06-09 Task 3: full gate, SQL checks, integration tests and the two-account browser run on the local stack
  (needs Docker Desktop running). Then 06-10.

## 06-09 Task 3, part 1 (8 Dec 2026): automated gate PASSED
- tsc, full vitest 4446 passed (191 files), tokens, ratchet (base d6ff6e3), build.
- Local stack: integration 52 passed; check_ca_write.sql, check_ca_review.sql, check_ca_consent.sql ALL CHECKS PASSED.
- check_ca_consent.sql after an integration run now needs this first (local only):
  delete from public.ca_relationships; delete from public.checklist_progress; delete from public.shipments;
- config.toml restored, stack stopped.

## Resume here
- Only the two-account browser run is left (06-09-PLAN.md Task 3 action; dev server env as HANDOFF.md 662-663). Then 06-10.

## 06-09 Task 3, part 2 (8 Dec 2026): two-account browser run PASSED on the local stack
- Users ca-flow-ca@example.test and ca-flow-client@example.test. Passed: CA/CHA sign-up with number; request shows
  "(not verified)"; accept; CA home; client screens read only; "Can enter data"; CA adds IGST claim and marks RoDTEP
  filed; "Entered by"; sign off and needs fix; Needs you today; reply; "Changed since sign-off"; revoke; "both" switch;
  role NULL prompt once; 390 wide no overflow; no console errors apart from the reply-after-revoke below.
- Seeded by SQL, not the UI: shipment, first IGST claim, BRC row, the "both" and NULL roles, link restored for 390.
- Found and fixed (fix(06-09) commit): IGST claims and BRC/FIRC rows with no linked shipment counted under
  "To sign off" but had no review panel on either side. BRC/FIRC labels now upper case. Tests failed first.
- Seen once, not repeated: the first "Can enter data" click did not save; five later toggles all saved.
- Gate after the fix: tsc, 4448 tests (191 files), tokens, ratchet (base d6ff6e3), build. config.toml restored,
  stack stopped. Three smaller findings are in .planning/BACKLOG.md.

## Resume here
- 06-10 (release). Run /clear, then /gsd-execute-phase 6.

## 06-10 Task 1 (8 Dec 2026): rollback and live check proven locally
- scripts/sql/rollback_phase6.sql and phase6_live_check.sql. State at 20261027000001 and after rollback: live check
  output identical. After the three migrations: all outside_* rows identical, 68 -> 87 policies.
- Found by the live check: four trigger functions had anon EXECUTE. REVOKE lines added to 20261207000002/3 (not yet
  on production). After that: integration 52 passed; write, consent and (on a fresh reset) review checks
  ALL CHECKS PASSED; pre-6 consent check passes after rollback.
- check_ca_review.sql fails if run after check_ca_write.sql on the same database (leftover sign-off).

## Release steps (H-1)
1. Owner approves migrations -> live check "before" -> `npx supabase db push --linked` -> live check "after"
   (only Phase 6 objects differ) -> `migration list --linked` -> `node scripts/live-state.mjs --record migration` x3.
2. `node scripts/release.mjs prepare d6ff6e3` -> owner "go" -> `deploy`.
3. Read-only live checks -> owner "ok" or "rollback <url>". Database way back: frontend first, then the SQL (owner's yes).

## 06-10 Task 2 (8 Dec 2026): migrations LIVE (owner: "apply")
- 20261207000001..3 pushed; migration list local = remote; stamped in live-state.
- Live check before/after (read only): outside_policies 68 288f89ed..., outside_table_grants 290 6b00f9b6...,
  outside_column_grants 22 2b12cc9e..., rows 1 company / 8 shipments / 0 CA links: all identical. 68 -> 87 policies.
- Live check now reads grants from the catalogs (information_schema showed 0 to the read-only login).
- Next: Task 3, release.mjs prepare d6ff6e3, owner's go.

## 06-10 Task 3 (8 Dec 2026): frontend DEPLOYED at aef6775 (owner: "go")
- Both hosts serve index-BGQym80p.css, index-ClCXjLNu.js; byte compare 18/18; headers and deep link ok.
- Task 4 open: signed-in read-only check not done (Chrome extension not connected). Then owner "ok" or rollback,
  then HANDOFF "Release H-1" entry.

## 06-10 Task 4 (8 Dec 2026)
- Owner answered the role prompt as CA or CHA by mistake; no screen could change it. With the owner's "fix both":
  one production update set the only company back to 'exporter', and fix(06-10) 89d55e2 added the Settings choice.
  Gate: 4454 tests, tsc, tokens, ratchet (base aef6775), build. Deployed with the owner's "go": index-D69kA1ol.js,
  both hosts, byte compare 18/18.
- Read-only signed-in check (DevTools browser, owner signed in): full exporter menu; Accountant access shows no links;
  shipment page has no review strip; 390 and 930 wide no overflow; no console errors. Scope-2 switch not seen (no links).
- Open: owner "ok" or rollback (previous: compilance-qsukrxca7; before Phase 6: compilance-8001uqdrk), then the
  HANDOFF "Release H-1" entry.

## Phase 6 DONE (8 Dec 2026)
- Owner "ok". HANDOFF.md "Release H-1". Nothing left in this phase.
