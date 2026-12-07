# Phase 6 next step (lean mode: inline, no SUMMARY files, no verifier agent)

## Done
- 06-01: consent design written, D3 recorded.
- 06-02: migration 20261207000001 (not on production), consent controls; two commits "feat(06-02)".
  Gate: 1171 view and ca-links tests, tsc, tokens, ratchet (base d6ff6e3). New UI tests failed before the code.
  Do not release this branch before 06-10: Accept now sends p_scope, which production does not have yet.

## Owner items
- Q1 to Q5 confirmed as written (7 Dec 2026).

## Next
- 06-03 (CA recovery writes), local DB only. Run /gsd-execute-phase 6.

## Mutation checks

## Local DB runs
- Setup: start Docker Desktop; in supabase/config.toml change ports 5432x to 5532x and add [inbucket] enabled = false
  (never commit; restore after). `npx supabase stop` then `start`, or old containers keep the old ports.
  After `db reset` wait for /auth/v1/health. Run the integration tests (twice for grants) before the SQL check: it needs four users.
- 7 Dec 2026, 06-02: 18 integration tests passed; check_ca_consent.sql ALL CHECKS PASSED.
