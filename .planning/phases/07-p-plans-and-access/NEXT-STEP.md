# Phase 7 next step (lean mode: inline, no SUMMARY files, no verifier agent)

## Done
- 07-12 done 9 Dec 2026 (commits 12a2ad9 and the Team/invite commit): viewers see read-only screens. App wraps the screen area in ReadOnlyScope for role viewer (one "View only - ask the owner" note); ds Buttons that write or run AI got `write`; plain inputs/buttons use the new useWriteLock() hook, and Settings profile and notifications sit in a new WriteFence (disabled fieldset). Viewers skip the user_settings backup upsert and saveSettings, so no write and no error. CA firm viewers lose Request access and Remove; the plan badge and the plan read in CAHome are gone (no company.plan or client.plan read is left under src). Team tab in Settings (owner/admin manage, viewer reads): members with role change and Remove, pending invites with Revoke, invite form showing the link once with Copy; Locked card "Add team members after your first credit purchase" when billing is on and nothing was bought, or on PT402 TEAM_NEEDS_PURCHASE. /invite#TOKEN: token kept in sessionStorage, shown on the sign-in screen with the note, accept_invite runs before onboarding, then a full load to /dashboard; refusals show plain wording and the token is cleared. Light path; tests written after the code. Gates: unit 4550/4550, tsc, tokens, build. Local only.
  - Deviation: /invite is NOT added to PUBLIC_PATHS (that list renders the CBAM checker); routes.ts has isInviteLocation instead, and App handles the token itself.
  - Not covered: a viewer's raw controls on RoDTEP/IGST/BRC/Licence/Masters rely on ds Buttons with `write` (already set); the invitee must confirm email in the same browser tab or the token is lost.
- 07-11 done 9 Dec 2026: with billing on, IGST, BRC/FIRC and AA & EPCG show a Locked card ("Opens for good after your first credit purchase", Buy credits) until credit_summary().recovery_unlocked; every other screen is open. feature-access requires is now 'every-plan' | 'recovery'; context is { recoveryUnlocked, paywallEnforced }. App.tsx no longer reads companies.plan; it reads useCredits once (loading or a failed read counts as unlocked, the database still refuses writes) and refreshes it when a payment return is confirmed. RoDTEP keeps the total, calculator and CSV import; with the lock on, the bill list, status buttons and claim register CSV are one Locked card (shown only when bills exist). Menu and feature label now read "Buy credits"; LockedCard has an optional buttonLabel. Light path; tests were written before the code but not run red first. Gates: unit 4536/4536 after fixing two App.credits assertions (the menu's Buy credits item now exists), tsc, tokens, build. Local only.
  - Left for 07-12: CaLinks.tsx:152 still shows client.plan as a badge (the only remaining plan read).
  - Not changed: ds preview nav-items still labels Upgrade (design preview only); the sidebar lock aria-label still says "not in your plan".
- 07-10 done 9 Dec 2026: every refusal now has plain wording and a next step (credits.ts holds the one map). Six metered calls send a requestKey (optional last argument, so a caller can reuse one on retry). A 402/403/429 from an AI function throws the plain text and also raises an app-level banner with Buy credits. Add Shipment sends one client_request_id per form (same form retried = same id); PT409 or a 23505 on client_request_id reloads the list with no error. CSV import shows the free-vs-10-credits message and the FREE_IMPORT_LOCKED / SB_NUMBER_LOCKED reasons per row. Checklist: fetchChecklist never calls the AI any more (the CA client view too); "Generate checklist (1 credit)" button does, once, with a key kept for retries that were not refusals. Payment return: polls credit_summary every 3 s for 60 s, says "Payment received - credits added" only when the balance rises above the first reading, else "Payment is being confirmed; credits will appear shortly"; the old hard page reload is gone. Light path, no mutation checks; tests were written after the code, not seen failing first. Gates: unit 4526/4526 (integration files excluded), tsc, tokens, build. Local only.
  - Finding: the app has no form that edits a shipping bill number; the CSV import update path is the only place FREE_IMPORT_LOCKED and SB_NUMBER_LOCKED reach the screen.
  - If the webhook credits the account before the app loads after the return, the balance never rises above the first reading, so the user sees "being confirmed" although credits are there. Honest but not ideal; fix by having Upgrade save the pre-payment balance before the redirect (07-11 or later).
  - Not changed: the AI screens' own error displays (they show the thrown text), whatsapp-alert and hs-lookup (not metered).
- 07-09 done 9 Dec 2026: Buy credits page (balance from credit_summary via useCredits, held line, free grant meters, expiry, history, owner-only buy sending { packs, buyerGstin, callbackUrl }); landing shows the three price lines; CHECKOUT_PLANS, LANDING_TIERS and checkoutPlanById removed; plans.test.ts forbids literal prices in Landing and Upgrade. Screen title is now "Buy credits" (menu and feature labels still say Plans until 07-11). Upgrade takes teamRole instead of currentPlan. Light path, no mutation checks. Gates: unit 4492/4492, tsc, tokens (baseline lowered, 5 counts), build. Local only.
- 07-08 done 9 Dec 2026: viewers are read-only in the database; invite links and team functions exist, no screens yet (migration 20261208000006). Local only. An invitee's empty throwaway company is left in place. A new invite to the same address replaces the old link. "Bought credits" for inviting means a purchase lot, so a CA paying for a client shipment does not let the client invite.
- 07-07 done 9 Dec 2026: with billing on, recovery records and RoDTEP claim status are read-only until money is spent on the account; a CA with data entry can add a client shipment paid from the firm's credits (migration 20261208000005). Local only. The cost line in the client view shows only when VITE_ENFORCE_PAYWALL is true. The CA form has no invoice OCR or HS suggest (both spend AI credits). Lock cases are all in check_ca_write.sql.
- 07-06 done 9 Dec 2026: owner buys 50-credit packs by Razorpay payment link; only the signed webhook adds credits (migration 20261208000004). Local only; no Razorpay key set or read.
- 07-05 done 8 Dec 2026: daily limits now count and users cannot reset them (migration 20261208000003); compliance-ai, hs-lookup, sanctions-check and whatsapp-alert need a signed-in user; whatsapp-alert uses the caller's own company. Local only.
- 07-04 done 8 Dec 2026: six AI functions spend credits through _shared/credits.ts. Nothing pushed or deployed; billing off. hs-checklist still answers 200 with an empty list for a bad body (unchanged, not charged). label-vision: mock results are never charged; an answer with no rule in it is now an error, not an all-pass.
- 07-03 done 8 Dec 2026: free imports, request-id retries, billing guard, free grant (migration 20261208000002). Added beyond the plan: users can no longer change companies.created_at (it would have made every shipment free). Local only; nothing pushed or deployed.
- 07-02 done 8 Dec 2026 (commits fe47ae8, 9a1beb2): credit ledger, price file CREDIT_PRICING, shipment charge trigger, refusal on Add shipment. Nothing pushed or deployed; billing off by default.
- 07-01 Task 1: FIX-28 and PLAN-01..15 restated for prepaid credits; ROADMAP Phase 7 updated.
- 07-01 Task 2: live vs repo comparison (below).
- 07-01 Task 3: six functions committed and deployed. 07-01 done.

## Owner items
- Lawyer: the expiry and no-refund line on Buy credits ("Credits expire 12 months after purchase. No refunds.") states D-05 and D-06 plainly; the lawyer's wording replaces it before switch-on (07-14 readiness list).
- Before 07-13 ships 07-07: confirm production holds only demo accounts. "Can enter data" now also lets the firm add shipments, so existing grants get wider; if real accounts exist, a re-consent step is needed first.
- Bank chargeback (manual, no refund path in the product): as service role run `select public.credit_adjust('<company id>', -<credits>, '<reason>');`. It takes paid or adjusted credits only and refuses to go below zero.
- A webhook log line "payment needs a manual look" means money arrived but no credits were added: check the order in payment_orders.
- Razorpay: keep the customer-pays-fee setting off, or the paid amount will not match and no credits are added.
- whatsapp-alert still sends any text to any number a signed-in user puts in the body (now capped at 100 a day). Settings' test send uses the typed number, so locking it to the saved number would change that screen. Decide before real WhatsApp keys are set.
- label-vision returns made-up pass/fail results when OPENAI_API_KEY is missing (existing code). Check the key is set in production, or remove the mock.
- label-vision marks any rule the AI skipped as compliant (existing code).
- RESOLVED 8 Dec 2026: six AI function edits, owner chose deploy-now. Commit 9c2ef48; all six deployed and verified (live = commit). Way back: redeploy from 4fca4b6.
- RESOLVED 8 Dec 2026: owner says "Confirm email" is ON in production.
- Accountant: GST rate, time of tax, tax invoice.
- Lawyer: wording for 12-month expiry, no refunds, account closure.
- Anthropic account credit top-up (R3).
- Razorpay keys and webhook.
- Lawyer: how long may hashes of email and PAN be kept after an account is deleted (DPDP)?

## Assumptions
- Research assumptions A1-A9 (07-RESEARCH.md) are unconfirmed.
- D-19..D-24 (07-CONTEXT) are defaults the owner has not confirmed.
- Planner choices listed in the individual plans apply.
- 07-03: a free-import claim is per bill number only, not per port (D-25).
- 07-03: made-up GSTIN/IEC numbers that pass the checks are an accepted risk (D-26). Someone typing another firm's IEC can use up its free grant; support fixes it.
- 07-03: with no GSTIN/IEC, purchased credit still pays; PT422 only when the free credit would have been needed.
- 07-08 must add "no pending team invite" to credit_ensure_free_grant.
- 07-10 must show messages for PT409, PT422 (IEC_OR_GSTIN_NEEDED, FREE_IMPORT_LOCKED, SB_NUMBER_LOCKED) and the used-PAN PT402.

## Live vs repo (8 Dec 2026, read-only download, compared after esbuild normalisation)
Live equals HEAD for all six and for _shared/rate-limit.ts. None of the working-tree edits is live.

| Function | Live = HEAD | Working-tree edit adds | Live accepts a call with no signed-in user |
|---|---|---|---|
| compliance-ai | yes | one-line prompt/config change only | no (401) |
| contract-review | yes | 401 without user, JSON schema output, PDF input, max_tokens 16000, server verdict, usage log | yes |
| document-ocr | yes | 401 without user, JSON schema output, usage log | yes |
| document-review | yes | 401 without user, JSON schema output, server verdict, usage log | yes |
| hs-checklist | yes | JSON schema output, max_tokens 16000, usage log | no (401) |
| hs-mismatch-check | yes | 401 without user, rate limit, JSON schema output, max_tokens 16000, usage log | yes |

## For 07-13 (release)
- Deploy razorpay-create-link only with the 07-09 frontend: the live Upgrade screen still sends { plan }, which the new function refuses.
- razorpay-webhook must be deployed with verify_jwt = false (config.toml block). Migration 20261208000004 goes first.
- Order: apply migration 20261208000003 BEFORE deploying functions. The new limiter calls rate_limit_hit and refuses to run without it. The old live functions are unaffected by the migration (they write rate_limits with the service role).
- Redeploy every importer of _shared/rate-limit.ts: climatiq-emissions, compliance-ai, contract-review, document-ocr, document-review, hs-checklist, hs-lookup, hs-mismatch-check, label-vision, sanctions-check, whatsapp-alert.
- Limits start refusing on deploy, per user per day: climatiq-emissions 50, document-ocr 20, label-vision 30, hs-lookup 200 (AI fallback only; database matches keep working), sanctions-check 200, compliance-ai 20, hs-checklist 20, document-review, contract-review, hs-mismatch-check and whatsapp-alert 100.

## Mutation checks
- 07-08, each red: M-W1 (shipments UPDATE policy dropped; red in the catalogue check and, with it skipped, in the table test), M-I1 email match, M-I2 empty-company check, M-I3 owner can be changed or removed.
- 07-07, each red then restored: M-U1 billing-off branch dropped; M-U2 writer's company instead of row's; M-U3 purchased-source condition dropped; M-U4 row's company pays; M-U5 CA path takes free import.
- 07-06: M-W1 (amount comparison removed) red in SQL and unit; M-W2 (already-paid check removed) red in SQL and unit; both restored.
- 07-05: M-R1 (dropped "+ 1") turned check_rate_limits red ("call 3 allowed past limit 2"), then restored.
- 07-04: M-A1 (capture in finally) turned the throw and unusable-result tests red, then restored.
- 07-03, each red then restored: M-S1..M-S6, M-G1..M-G5.
- 07-02, each seen red then undone: M-C1 restricted-first order; M-C2 expiry > to >=; M-C3 PT402 raise removed; M-C4 FOR UPDATE removed (red in 2 of 3 runs, race dependent); M-C5 idempotency check; M-C6 capture on released; M-C7 billing flag inverted; M-P1 gstPercent 0.18; M-P2 SQL shipment cost 9.

## Local DB runs
- 07-08 failing first: check_viewer_role "no role policy for ..." (all 18 tables), check_invites "relation company_invites does not exist", roles integration "no function create_invite". Passing: all check_*.sql, integration 128/128.
- 07-07 failing first: check_ca_write "never bought, owner: insert igst_claims was not refused". Passing: all check_*.sql (consent and review with 4 users inserted), unit 4508/4508, tsc, tokens. Integration: 122/123 in the full run; the cold function runtime fails the first AI file run, which was 43/43 on two warm reruns.
- 07-06 failing first: unit module missing, check_credits "relation payment_orders does not exist". Passing: all check_*.sql, integration 122/122, unit suite, tsc. The first calls after db reset gave 500/502 (cold runtime); a warm rerun was clean. The integration test and the two functions were written together, so that test was not seen failing first.
- 07-05: check_rate_limits red first (no rate_limit_hit), then all check_*.sql pass, AI integration 43/43, unit 4484/4484, tsc. First runs right after db reset gave dropped sockets and 502s from the cold function runtime; a rerun was clean.
- 07-04 failing first: 24 of 36 AI cases red. Passing: AI 36/36, other integration files green, tsc. Unit 4479/4484 under load; the 5 timeouts passed when their files were rerun alone. The first call right after db reset can drop the socket: rerun.
- 07-03 failing first: 12 new integration cases red; check_credits "relation free_import_claims does not exist". Passing: all check_*.sql, integration 69/69, gstin 11/11, tsc.
- 07-02 failing first: integration "relation billing_settings does not exist"; credit_pricing 5 red, check_credits red (no credit_release), summary red. Passing: integration 57/57, all check_*.sql, unit 4466/4466, tsc.
- Local stack runs on the default 5432x ports (npx supabase start); config.toml unchanged.
- check_ca_consent and check_ca_review need a clean db reset plus four auth users (insert 4 rows into auth.users); leftover integration data makes them fail falsely. check_credits makes its own.
- vitest.integration.config.ts now runs files one at a time (billing flag is global).

## For 07-12 (viewer screens)
- Viewer writes now fail. App.tsx writes user_settings in persistSettings and in the localStorage backup upsert in loadSettings (the backup is removed even if the write is refused): skip both for viewers.
- A refused update or delete returns 0 rows and no error: treat 0 rows as failure.
- Edge functions using the service role (whatsapp-alert) are not covered by these policies.

## Next
- 07-13 (release P-1, owner checkpoints). Resume with /gsd-execute-phase 7.

## 07-13 progress (9 Dec 2026)
- Plans 07-01..07-12 closed out in ROADMAP/STATE (lean, no SUMMARY files). `release.mjs prepare` passed for 16054cf.
- Production held 1 company and 1 user (demo, gmail): demo-only confirmed. Owner approved migrations and functions ("if you feel ok").
- Migrations 20261208000001..06 pushed to production (additive; billing off). 12 functions deployed (compliance-ai, contract-review, document-ocr, document-review, hs-checklist, hs-lookup, hs-mismatch-check, label-vision, razorpay-create-link, razorpay-webhook, sanctions-check, whatsapp-alert).
- DONE 9 Dec 2026: owner go and ok; Release P-1 live (index-DklHiadG.js). 07-13 complete. Next: 07-14 (needs lawyer wording, accountant GST answer, Razorpay keys + webhook, Anthropic credit, R2 re-check).

## Queue (12 Dec 2026)
- Owner decision: 07-14 (paywall switch-on) and its owner items (lawyer wording, accountant GST answer, Razorpay keys and webhook, Anthropic credit top-up, R2 re-check) are pushed to the back. Other work goes first. Billing stays off; Phase 7 is not verified or closed until 07-14 runs.
