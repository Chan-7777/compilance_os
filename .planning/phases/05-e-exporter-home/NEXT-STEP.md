# Phase 5 next step (lean mode: inline, no SUMMARY files, no verifier agent)

DONE: all four plans. NEXT: Release E-1 (steps below). Nothing deployed or pushed.
Commits: 05-01 dcd778e; 05-02 ff26c7c, 0b5366c, 89dfd32; 05-03 88ba59c; 05-04 the commit "feat(05-04)".
05-04 gate (7 Dec 2026): 4296 tests, tsc, token check, ESLint ratchet (base 5f1f665) and build all passed.
The 7 Dec visual check was before 05-04, so the new "Home" title has not been seen in a browser.

## Owner items
- Backlog "From phase 05": undated IGST memos, rejected RoDTEP claims and AA import obligations not listed, sidebar still says "Dashboard".
- "Skip for now" on the first run lasts one browser session.
- The Stage column shows the current stage, as in the approved mockup.

## Release steps (Release E-1)
1. Re-check RoDTEP on content.dgft.gov.in. If DGFT extended past 31 Dec 2026, stop and ask the owner for a quick change to RODTEP_NOTIFIED_UNTIL first.
2. Full gate, then node scripts/release.mjs prepare.
3. Owner's go, then node scripts/release.mjs deploy.
4. Read-only live checks in the owner's signed-in session (Claude in Chrome) at 390, 930, 1440: one h1 "Home"; each Money waiting cell has a source and no cross-currency total; Needs you today in deadline order, one button per row (open, write nothing); a stage row opens its shipment; Compliance context last; a shipment dated 14 Nov 2025 to 4 Jun 2026, if any, gives the AD-bank row and no Overdue. Never read the test-login file.
5. Owner's ok or rollback url; HANDOFF entry "Release E-1", about ten lines.

## 05-02 mutation checks (each undone; 249 tests, tsc, tokens, ratchet green)
- M6 amount before days, M7 D-02 row dated, M8 foreign amount used, M9 failed source silent,
  M10 passed RoDTEP estimate overdue, M11 fulfilled licence let through, M12 AA window 89, M13 percent rounded.
- All killed. M11 first survived: the closed-licence test now uses a past validity date.
- No failing-first run was recorded for 05-02.

## 05-01 notes
- The legacy Dashboard is given rodtepEstimate/Note = null, so the indicative line shows once (on the new card).
- Its old "RoDTEP refund est." tile is still below until 05-04.
- Tests were written with the code; no separate failing-first run was recorded.

## Mutation checks (home-money.ts; each undone, 23 home tests green after)
- M1 credited IGST counted as pending: "leaves credited claims out"
- M2 one total across currencies: "a bill with no BRC record takes the newest non-cancelled invoice", "one total per currency..."
- M3 failed invoices read as empty: "a failed source fails only the figures that read it"
- M4 unexported shipment included: "a shipment with no shipping bill and no BRC record is left out"
- M5 not-covered count dropped: "equals unclaimedRodtepInr and counts the open bill after the notified window (R2)"

## Visual check 7 Dec 2026 (local dev, owner signed in, read-only; desktop 1280 and phone 390)
- All four sections render in order, real data, no console errors or warnings.
- Page header still reads "Compliance Dashboard" and the nav "Dashboard": 05-04.
- Backlog in 05-04: regulatory update rows are squeezed into a narrow column on a phone (legacy panel); shipment names are cut on phone cards.
