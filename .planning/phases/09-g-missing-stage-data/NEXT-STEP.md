# Phase 9 next step (14 Dec 2026)

Done: 09-01 and 09-02, local only on recover-untracked-edge-functions.
Gates green after 09-02: vitest 4826, tsc, check:tokens, eslint ratchet vs 89b8059. M6 to M10 are in the first 09-02 commit body.
Not done: 09-02 has not been clicked through in a browser on a local stack.

Run `/gsd-execute-phase 9` again for 09-03 (release; the owner pushes migration 20261213000001).

Carry into 09-03:
- ShipmentsList loads realised BRC ids itself (`loadRealisedShipmentIds`), from the `companyId` both callers pass.
- `check_ca_consent.sql` fails on a clean reset ("need four companies"); it needs seeded data.

09-03: LIVE 14 Dec 2026 (HEAD c5757e2). Owner pushed 20261213000001; release.mjs deploy + verify passed (18/18 identical).
Owner ok 14 Dec 2026; "Release G-1" entry is in HANDOFF.md. Phase 9 closed. No VERIFICATION.md (lean rule); signed-in live check not run.
