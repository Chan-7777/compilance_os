---
phase: 01-a-quick-fixes-honest-screens-and-claims
plan: "03"
subsystem: database
tags: [postgres, supabase, migration, unique-constraint, nulls-not-distinct, checklist_progress]

requires:
  - phase: none
    provides: wave 1, no dependencies
provides:
  - "checklist_progress unique constraint redefined as UNIQUE NULLS NOT DISTINCT (company_id, shipment_id, country_code), same name, live in production"
  - "Duplicate checklist_progress rows merged (newest row holds the union of ticks) then deleted before the constraint swap"
  - "Static SQL test and local-stack integration test guarding the migration shape and the NULL-shipment upsert"
affects: [01-04 (FIX-24 frontend half, ships only after this), HANDOFF.md release entry for Release A-3]

actuals:
  tokens: 2150
  tasks: 3
  commits: 2
plan_head_before: 41e069cd79bd3343f2287ec56873b9bc47fafd7c
plan_head_after: 59090ada26aafaca713762f849901c4c08cf4afa
commits: 2

tech-stack:
  added: []
  patterns:
    - "Merge-then-delete dedupe before adding a stricter unique constraint (UPDATE newest row via jsonb_object_agg ordered by updated_at,id; then self-join DELETE with IS NOT DISTINCT FROM and (updated_at,id) row comparison)"
    - "Keep the constraint name when changing its shape so app onConflict strings stay valid"

key-files:
  created:
    - supabase/migrations/20261027000001_checklist_progress_nulls_not_distinct.sql
    - src/lib/checklist-progress-migration.test.ts
  modified:
    - src/lib/grants.integration.test.ts
    - .live-state.json

key-decisions:
  - "FIX-24 dedupe: merge-then-delete; production PG 17.6; migration 20261027000001 live 28 Oct 2026"
  - "Constraint keeps its existing name so the frontend onConflict 'company_id,shipment_id,country_code' needs no change"

patterns-established:
  - "Static SQL guard test: reads the migration with readFileSync and asserts scoped DELETE, no TRUNCATE/DROP TABLE/GRANT/ALTER POLICY, statement order"

requirements-completed: []  # FIX-24 is also declared by 01-04 (not yet complete); FIX-24 stays Pending until 01-04 finishes (shared-ID gate, #2388)

coverage:
  - id: D1
    description: "Migration dedupes checklist_progress (merge then delete, scoped to duplicate groups) and swaps the unique constraint to NULLS NOT DISTINCT under the same name"
    requirement: FIX-24
    verification:
      - kind: unit
        ref: "src/lib/checklist-progress-migration.test.ts"
        status: pass
      - kind: integration
        ref: "src/lib/grants.integration.test.ts#NULL-shipment upsert leaves one row (local stack)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Production checklist_progress carries the NULLS NOT DISTINCT constraint, zero duplicate groups, migration recorded in schema_migrations"
    requirement: FIX-24
    verification: []
    human_judgment: true
    rationale: "Production state is changed by the owner's db push and confirmed by read-only queries outside the test suite; no automated test reaches production by design (HR-4, HR-8)"

duration: ~15 min active executor time (08:26 to 08:39 IST) plus owner wait at the push checkpoint
completed: 2026-10-28
status: complete
---

# Phase 1 Plan 03: checklist_progress NULLS NOT DISTINCT Summary

**checklist_progress now enforces UNIQUE NULLS NOT DISTINCT (company_id, shipment_id, country_code) in production, after a merge-then-delete dedupe, so an upsert with a NULL shipment_id finally conflicts instead of inserting a duplicate.**

## Performance

- **Duration:** about 15 min of executor time across continuations, plus owner time at the decision and push checkpoints
- **Started:** 2026-10-28 (plan base `41e069c`, 08:25 IST)
- **Completed:** 2026-10-28T03:10Z
- **Tasks:** 3 (1 owner decision, 1 tracer with TDD, 1 owner push)
- **Files modified:** 4 (3 plan files plus `.live-state.json` written by the owner's live-state record)

## Accomplishments

- Migration `20261027000001_checklist_progress_nulls_not_distinct.sql`: (1) UPDATE merges every duplicate group's ticks into its newest row (newest value wins per key), (2) DELETE removes only strictly older rows of the same (company_id, country_code, shipment_id IS NOT DISTINCT FROM) group, (3) one ALTER TABLE drops and re-adds `checklist_progress_company_id_shipment_id_country_code_key` as UNIQUE NULLS NOT DISTINCT. No grants, RLS, index or trigger changes.
- Static unit test (`checklist-progress-migration.test.ts`) pins the migration shape: constraint text, name in both DROP and ADD, self-join with IS NOT DISTINCT FROM, no TRUNCATE/DROP TABLE/GRANT/ALTER POLICY, UPDATE before DELETE, jsonb_object_agg present.
- Local-stack integration test: two upserts on (company, NULL shipment, 'EU') with the app's exact onConflict string leave one row holding the second write; existing real-shipment upsert test still passes.
- Owner pushed to production and confirmed (see Production Evidence). The database half of ROADMAP Phase 1 success criterion 2 ("a tick survives a refresh") is in place before 01-04 ships the frontend half.

## Task Commits

1. **Task 1: owner decision (merge-then-delete, production PostgreSQL 17.6)** - no commit (checkpoint)
2. **Task 2 RED: failing tests** - `bada3ef` (test)
3. **Task 2 GREEN: migration, applied to local stack only** - `59090ad` (feat)
4. **Task 3: owner db push and confirmation** - no commit (owner action); `.live-state.json` recorded by the owner's script, committed with the plan metadata

**Plan metadata:** the docs(01-03) commit that follows this file (see git log).

`commits: 2` is measured: `git rev-list --count 41e069cd79bd3343f2287ec56873b9bc47fafd7c..HEAD` at SUMMARY time.

## Failing-first evidence (HR-1)

- Unit test RED: ENOENT on the not-yet-existing migration file, as the plan specifies.
- Integration test RED: the real assertion failed, 2 rows instead of 1 for the NULL-shipment case, before the migration was applied locally.
- After applying the migration locally with `npx supabase migration up` (never `--linked`), both verify commands passed.

## Local merge verification

Run against seeded local data: the UK group merged to `{a:true, b:false, c:true, d:true}`; the EU / NULL-shipment group collapsed to the newest row; unrelated rows untouched; 12 rows became 9; the local constraint reads NULLS NOT DISTINCT.

## Production Evidence (28 Oct 2026)

Task 3 was resolved by the owner and read-only orchestrator queries; the executor did not touch production.

| Step | Result |
|------|--------|
| Production version (task 1) | PostgreSQL 17.6 (>= 15 requirement met) |
| BEFORE (read-only, Supabase MCP) | total_rows = 1, duplicate groups = 0, constraint = `UNIQUE (company_id, shipment_id, country_code)` |
| Owner: `npx supabase db push --linked` | "Applying migration 20261027000001_checklist_progress_nulls_not_distinct.sql... Finished supabase db push." |
| Owner: `node scripts/live-state.mjs --record migration 20261027000001_checklist_progress_nulls_not_distinct.sql` | "recorded migration ... as deployed just now" (wrote `.live-state.json`, deployedAt 2026-10-28T03:08:24Z) |
| AFTER (read-only) | total_rows = 1, duplicate groups = 0, constraint `checklist_progress_company_id_shipment_id_country_code_key` = `UNIQUE NULLS NOT DISTINCT (company_id, shipment_id, country_code)` |
| Remote migration record | `supabase_migrations.schema_migrations` contains 20261027000001 (the owner did not paste `migration list` output; the schema_migrations row is the equivalent proof) |

Because production held one row and no duplicate groups, the merge and delete statements were no-ops there; the constraint swap was the effective change. 01-04 should copy these figures into the HANDOFF.md release entry.

## Files Created/Modified

- `supabase/migrations/20261027000001_checklist_progress_nulls_not_distinct.sql` - merge, scoped delete, constraint swap
- `src/lib/checklist-progress-migration.test.ts` - static checks on the migration SQL
- `src/lib/grants.integration.test.ts` - NULL-shipment upsert case on the local stack
- `.live-state.json` - deployed-migration record (diff is exactly the one new migration entry; script output, not hand edited)

## Decisions Made

- Owner chose merge-then-delete (task 1) over keep-newest and over stopping; production PostgreSQL 17.6 confirmed.
- Kept the constraint name unchanged so the app's `onConflict: 'company_id,shipment_id,country_code'` stays valid.

## Deviations from Plan

None - plan executed exactly as written. The items below are disclosures, not deviations.

## Issues Encountered / Disclosures

1. An earlier `npx supabase migration list` run without `--local` reached the linked project read-only (history listing and CLI login-role initialisation). No write occurred; noted because the plan forbids touching production from the executor.
2. Static unit-test checks are coupled to the SQL's alias layout (`a`/`b` self-join, `k`/`m` update). A harmless rename in the migration would need the test updated.
3. The local database holds seeded UK/US test rows; `supabase db reset` clears them.
4. `LIVE_STATE.md` shows no diff after the record command; the script wrote `.live-state.json` instead, which is the file committed here.

## Known Stubs

None.

## Threat Flags

None. T-01-05 (scoped DELETE), T-01-06 (company-scoped predicates), T-01-07 (PG version confirmed 17.6) were all mitigated as planned.

## User Setup Required

None - no external service configuration required (the owner's db push is complete).

## Next Phase Readiness

- 01-04 (FIX-24 frontend half: await the upsert and surface save failures) may now ship; the production constraint it relies on is live.
- FIX-24 stays Pending in REQUIREMENTS.md until 01-04 completes, since both plans declare it.
- Plan 01-01 is still paused at its deploy checkpoint and is unaffected by this plan.

## Self-Check: PASSED

- FOUND: supabase/migrations/20261027000001_checklist_progress_nulls_not_distinct.sql
- FOUND: src/lib/checklist-progress-migration.test.ts
- FOUND: commits bada3ef and 59090ad (ancestors of HEAD)

---
*Phase: 01-a-quick-fixes-honest-screens-and-claims*
*Completed: 2026-10-28*
