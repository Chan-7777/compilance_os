# Phase 5 next step (lean mode: inline, no SUMMARY files, no verifier agent)

DONE: 05-01, 05-02, 05-03 (Shipments by stage, compliance context last; full suite 4292 green).
NEXT: 05-04. Run /gsd-execute-phase 5; skip 05-01 to 05-03.
ESLint ratchet base 5f1f665. No deploy or push. Re-check the RoDTEP notified-until date before release.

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
