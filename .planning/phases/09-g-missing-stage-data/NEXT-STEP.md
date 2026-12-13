# Phase 9 next step (13 Dec 2026)

Done: 09-01, local only (two `feat(09-01)` commits on recover-untracked-edge-functions).
Gates green: vitest 4790, tsc, check:tokens, eslint ratchet vs 89b8059, SQL checks on a reset stack.

Run `/gsd-execute-phase 9` again for 09-02 (inline, no subagents), then 09-03 (release; the owner pushes the migration).

Carry into 09-02:
- Stage writes: `src/lib/stage-write.ts` (`exporterStageWriter`) and `caStageWriter` in `src/lib/ca-write.ts`. Closure reuses both.
- In-page editors: `src/components/shipment/stage-fields.tsx`. New shipment files go in both style guard lists.
- Migration 20261213000001 already has the closure columns, guard and CA function. The guard also re-checks a declaration closure when sb_value_inr or the shipping bill number changes.
- After a save the app reloads shipments quietly (`onStageSaved`), so the open page does not remount.
- `check_ca_consent.sql` fails on a clean reset ("need four companies"); it needs seeded data.
