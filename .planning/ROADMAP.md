# Roadmap: ComplianceOS

## Overview

ComplianceOS is already live. This roadmap takes it from the 27 Oct 2026 walkthrough state (screens that fail silently, show placeholders as facts, disagree with each other, and make claims the product cannot back) to the target in UI-UX-PLAN.md, revised 27 Oct 2026. The order is the plan's: fix what lies (A), give the app one design system (B) and one navigation (C), review mockups of the shipment page, exporter home and CA home with the owner, then build the shipment page (D) and the exporter home (E), then the CA layer (H) and plans and access (P) with the paywall switched on last, then finish collect-once (F) and the missing stage data (G).

Phase letters are the names used in UI-UX-PLAN.md; phase numbers are the GSD sequence.

| Phase | Plan letter | Name |
|-------|-------------|------|
| 1 | A | Quick fixes: honest screens and claims |
| 2 | B | Design system |
| 3 | C | Navigation and routing |
| 4 | D | Shipment page (mockup review first) |
| 5 | E | Exporter home |
| 6 | H | CA layer |
| 7 | P | Plans and access (paywall last) |
| 8 | F | Finish collect-once |
| 9 | G | Missing stage data |

Rules for every phase: the hard rules HR-1 to HR-12 and technical constraints TC-1 to TC-5 in PROJECT.md apply to every release in every phase (tests first and shown failing; `npx tsc -b`, `npx vitest run`, `npm run build`, lint changed files; owner approves each release; owner deploys; commit only the release's files; verify the live bundle with curl + cmp; signed-in checks only with the owner signing in by hand; never read the test-login file or credentials; regulatory values from primary sources, cited; legal wording from the lawyer; record each release in HANDOFF.md; never remove features to simplify). Phases are released as small releases, each approved by the owner on its own.

## Owner gates

PENDING items are open. Each sits before the phase that needs it. Detail in PROJECT.md "Pending Owner Decisions".

| Gate | What | Must be settled before | Status |
|------|------|------------------------|--------|
| O-1 | Owner "go" for Release A-1 (A5, A6, A9) | Release A-1 ships | RESOLVED 2026-10-27: go |
| O-2 | Avatar in the top bar: remove, or keep as the sign-out menu | A6 inside Release A-1 | RESOLVED 2026-10-27: keep as sign-out menu |
| D2 | Plan names and prices | FIX-28 (last release of Phase 1) and Phase 7 | PENDING |
| Lawyer | Replacement wording for the removed landing claims and CBAM wording | Release A-9 (FIX-22) | PENDING |
| R2 check | Verify RoDTEP status and claim windows on dgft.gov.in, cited | Planning of Phase 5 and again of Phase 7 | OPEN |
| M | Mockup review of D, E and CA home (items M1-M3 below) | Phase 4 build | PENDING |
| D4 | Realisation period 14 Nov 2025 - 4 Jun 2026 (owner + lawyer) | Phase 5 ranks realisation deadlines (HOME-01) | PENDING |
| D3 | CA visibility and client-granted write permission | Resolved by plan 06-01, the first plan of Phase 6 | PENDING |
| D1 | Free-plan scope: PLAN-05 (variant 1) or PLAN-06 (variant 2) | Phase 7 is planned | PENDING |
| D2 related | AI allowance per plan; whether a CA pays for a paying client; annual price; money-back / GST / plan wording (lawyer) | Phase 7 is planned | PENDING |

Mockup review items (gate M, plan 04-01):

- **M1**: Mockups of the shipment page (D), exporter home (E) and CA home. The CA home is drawn on the UX-SPEC base; D3 may adjust it.
- **M2**: Sidebar order against UX-SPEC. UX-SPEC 6 says the sidebar is "grouped by stage, in pipeline order" and UX-SPEC 2 says Documents never come before Checks. Phase 3 (C) puts PIPELINE (Shipments, Invoices, Masters) before CHECKS, and groups BRC/FIRC (a Realisation item in UX-SPEC) with AA/EPCG under RECOVERIES. Settle here; if the order changes it is applied as the first release of Phase 4.
- **M3**: Free first run (HOME-04) assumes Free can import shipping bills and see the RoDTEP total; that depends on D1. Not part of the owner-approved handling: if the owner wants to settle D1 earlier, this is the cheapest point.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

- [ ] **Phase 1: A - Quick fixes: honest screens and claims** - Fix what lies or fails silently, in small owner-approved releases, with no redesign (A1-A23 plus four added defects)
- [ ] **Phase 2: B - Design system** - One meaning per colour, one number/date/icon/layout style, shared states, and the locked / usage / read-only components
- [ ] **Phase 3: C - Navigation and routing** - Pipeline-grouped, role-aware sidebar, working URLs, one feature-to-plan map
- [ ] **Phase 4: D - Shipment page** - Mockup review, then one page per shipment showing its whole pipeline, recoveries and finance
- [ ] **Phase 5: E - Exporter home** - "Needs you today", "Money waiting", pipeline table and the free first run
- [ ] **Phase 6: H - CA layer** - CA sign-up role, CA home, client view, review and sign-off, client-granted data entry (starts with consent design)
- [ ] **Phase 7: P - Plans and access** - Plans in the database, server-side limits, roles, team invites, downgrade rules; paywall switched on last
- [ ] **Phase 8: F - Finish collect-once** - Data entered once flows into every later tool
- [ ] **Phase 9: G - Missing stage data** - LEO date, EGM and EDPMS closure

## Phase Details

### Phase 1: A - Quick fixes: honest screens and claims

**Goal**: Every control works, every figure is backed or labelled, and the app no longer claims what it cannot do. No redesign, and no feature is removed (controls that do nothing and claims that are false are not features).
**Depends on**: Nothing (first phase). Live baseline: frontend `82c197d`.
**Requirements**: FIX-01, FIX-02, FIX-03, FIX-04, FIX-05, FIX-06, FIX-07, FIX-08, FIX-09, FIX-10, FIX-11, FIX-12, FIX-13, FIX-14, FIX-15, FIX-16, FIX-17, FIX-18, FIX-19, FIX-20, FIX-21, FIX-22, FIX-23, FIX-24, FIX-25, FIX-26, FIX-27, FIX-28, FIX-29, FIX-30, FIX-31
**Gates**: O-1 and O-2 (Release A-1); FIX-24 decided 2026-10-27: option M (migration: dedupe, then UNIQUE NULLS NOT DISTINCT; own release, migration first; owner confirms production Postgres >= 15); primary-source checks for FIX-10, FIX-18, FIX-25, FIX-26; lawyer wording for FIX-22; D2 for FIX-28.
**Success Criteria** (what must be TRUE):
  1. Every screen names itself correctly with one title, the top bar has no controls that do nothing, "Set up CBAM compliance" opens EU Compliance / CBAM, and at 390px none of the 7 tabs cuts off content, with 44px tap targets and BRC "Realise by" visible at about 930px.
  2. While data loads no screen shows Rs 0 or "none overdue" as fact; a failed load or save says so with Retry; Settings shows Saved / "Couldn't save - Retry"; the Checklist opens on open items grouped by phase and a tick survives a refresh.
  3. No status or number misleads: a fulfilled AA licence reads "Discharged", Label Checker opens neutral, Shipments list needs-action first, the gate is offered only before Customs, MEIS is marked replaced, and the 0.5% RoDTEP default, Trade Deals "Net duty" and Dashboard "RoDTEP refund est." are each backed by data the app can cite or labelled indicative.
  4. Landed cost and HS mismatch show their error with Retry and send the shipment's own currency and product; the ICEGATE draft is filled from the shipment, marks what is missing and says "Sample - not for filing"; the Gate shows the shipment's own EU risk (36), the same emissions figure as the CBAM estimator, and "No FTA in force"; GSP/REX is blocked with a reason where the section is suspended.
  5. Upgrade is reachable from the sidebar and lists only features that exist; the landing page no longer claims a trial, India hosting or Notification 60 and the unused ISO/SOC badges are gone, with any replacement wording from the lawyer; after D2, landing, Upgrade and Razorpay show the same plan names and prices from one source file.

**Plans**: 10 releases proposed (A-1 is agreed; A-2 to A-10 are a proposed grouping the owner may reshape)

Plans:
- [ ] 01-11-PLAN.md
- [ ] 01-12-PLAN.md
- [ ] 01-13-PLAN.md
- [ ] 01-14-PLAN.md
- [ ] 01-15-PLAN.md
- [ ] 01-16-PLAN.md
- [ ] 01-17-PLAN.md

**Wave 1**
- [ ] 01-01: Release A-1 - A5 header titles, A6 remove dead top-bar controls (avatar kept as the sign-out menu, O-2), A9 CBAM link. Owner gave "go" 2026-10-27 (O-1).
- [x] 01-03: Release A-3 (proposed) - A2 AA licence status, A3 Label Checker empty state, A7 Shipments order, A8 gate before Customs only, A10 MEIS

**Wave 2** *(blocked on Wave 1 completion)*
- [ ] 01-02: Release A-2 (proposed) - A1 checklist default + FIX-24 ticks saved, A4 loading/failed states, A13 Settings save state

**Wave 3** *(blocked on Wave 2 completion)*
- [ ] 01-04: Release A-4 (proposed) - A11 and A12 BRC/Shipments tables, A23 phone width on all 7 tabs

**Wave 4** *(blocked on Wave 3 completion)*
- [ ] 01-05: Release A-5 (proposed) - A14 silent failures, A15 ICEGATE placeholders

**Wave 5** *(blocked on Wave 4 completion)*
- [ ] 01-06: Release A-6 (proposed) - A16 risk value, A17 one emissions calculation, A18 "No FTA in force", A19 GSP/REX block

**Wave 6** *(blocked on Wave 5 completion)*
- [ ] 01-07: Release A-7 (proposed) - FIX-25 RoDTEP default, FIX-26 Trade Deals net duty, FIX-27 Dashboard estimate

**Wave 7** *(blocked on Wave 6 completion)*
- [ ] 01-08: Release A-8 (proposed) - A20 structure (one price source file, sidebar Upgrade link) with A21 (remove features that do not exist)

**Wave 8** *(blocked on Wave 7 completion)*
- [ ] 01-09: Release A-9 (proposed) - A22 false claims out; lawyer wording

**Wave 9** *(blocked on Wave 8 completion)*
- [ ] 01-10: Release A-10 (proposed) - FIX-28 price values and plan names after D2. If D2 is not decided when A-9 ships, the owner may move this plan to the start of Phase 7.

**UI hint**: yes

### Phase 2: B - Design system

**Goal**: Screens look and behave the same way, so Phases 3-7 build on shared pieces instead of one-off styling; the components Phase 7 needs (locked, usage, read-only) exist before they are wired to plans.
**Depends on**: Phase 1
**Requirements**: DS-01, DS-02, DS-03, DS-04, DS-05, DS-06, DS-07, DS-08, DS-09
**Success Criteria** (what must be TRUE):
  1. Colour means the same thing on every screen (green done, amber needs you, red breach/blocked, teal actions only, grey information), and the UI has no emoji or flag emoji: one line-icon set, a distinct icon per sidebar item, countries as 2-letter chips.
  2. Every number on screen has a label, money shows in its own currency with lakh/crore on one line, and every date reads `15 Jul 2026` (inputs dd/mm/yyyy) without wrapping.
  3. Every screen has the same page header (title, one-line description, one primary action) inside one content width, with one primary button per area.
  4. Loading, Empty (with the next step), Error (with Retry) and Saved/Failed look identical on every screen, and read paths under 640px show cards, 2x2 stats and 44px targets.
  5. A Locked card, a Usage meter and a Read-only state ("View only - ask the owner") can each be seen working in a preview, locked features shown and never hidden.

**Plans**: TBD (how far existing screens are retrofitted is decided in plan-phase)
**UI hint**: yes

### Phase 3: C - Navigation and routing

**Goal**: Users find every screen in a sidebar grouped by the pipeline, can use Back, refresh and links, and each role sees the screens meant for it.
**Depends on**: Phase 2
**Requirements**: NAV-01, NAV-02, NAV-03, NAV-04, NAV-05, NAV-06
**Gates**: Sidebar order is built as one navigation list and confirmed at gate M (item M2); a reorder after the review is a config change applied as the first release of Phase 4. Planning question: until Phase 6 adds the CA sign-up role, how a CA account is recognised for NAV-04 (for example, accounts that already hold CA links).
**Success Criteria** (what must be TRUE):
  1. The sidebar shows HOME, PIPELINE, CHECKS, RECOVERIES, UPDATES and Settings in the agreed order, each item with its own icon.
  2. Browser Back, refresh and a copied link return to the same screen; refresh no longer lands on Dashboard.
  3. An exporter never sees the CA Dashboard, sign-up no longer offers "Importer", and each role finds its CA links in exactly one place.
  4. One feature-to-plan map drives sidebar visibility and button states; with the paywall off nothing a user could reach before is lost, and the public CBAM checker, Regulatory Updates, RoDTEP and Trade Deals calculators and Notifications stay open to every plan.

**Plans**: TBD
**UI hint**: yes

### Phase 4: D - Shipment page

**Goal**: A user opens one shipment and sees its whole pipeline: every stage in order, every existing tool prefilled from the shipment, the shipment's own invoice, shipping bill, IGST claim, BRC and RoDTEP, with recoveries and finance beside it.
**Depends on**: Phase 3 and the mockup review (gate M)
**Requirements**: REV-01, SHIP-01, SHIP-02, SHIP-03, SHIP-04
**Gates**: Plan 04-01 is the mockup review (M1-M3) and the owner's approval of the mockups; no build plan starts before it. Realisation deadlines on this page inherit the D4 stopgap (both dates shown, never "overdue" in the unsettled window).
**Success Criteria** (what must be TRUE):
  1. A strip at the top shows Order / Checks / Docs / Customs / Shipped / Realisation / Closure, each as ticked, in progress or "no data yet"; a stage with no data is never shown as ticked (LEO, EGM and EDPMS closure show "no data yet" until Phase 9).
  2. Stages run top to bottom and every existing tool (gate check, HS mismatch, FTA, CBAM, labels, documents, ICEGATE payload, landed cost) opens inside its stage already filled from the shipment.
  3. The page shows this shipment's own invoice, shipping bill, IGST claim, BRC record and RoDTEP line together.
  4. A right column shows Recoveries (RoDTEP, IGST, buyer payment, each with its amount and deadline) and optional Finance with the compliance status beside each option; finance is never locked behind Checks.
  5. The page matches the mockup the owner approved at the review.

**Plans**: TBD (first plan fixed)

Plans:
- [ ] 04-01: Mockups of D, E and CA home for owner review; settle M2 (sidebar order) and record the answer in HANDOFF.md

**UI hint**: yes

### Phase 5: E - Exporter home

**Goal**: The exporter's first screen shows the money waiting and the next action, ahead of compliance context, and a new account's first session ends with its money figure.
**Depends on**: Phase 4
**Requirements**: HOME-01, HOME-02, HOME-03, HOME-04, HOME-05
**Gates**: D4 before realisation deadlines are ranked in HOME-01. Verify RoDTEP status and claim windows on dgft.gov.in (R2) before planning, and cite the source. HOME-04 availability to Free follows D1 (see M3).
**Success Criteria** (what must be TRUE):
  1. "Needs you today" is one list ranked by urgency x Rs across licences, IGST deficiency, realisation deadlines, RoDTEP filing, failed checks and unlinked invoices; each row is one sentence with one button, and the home loads licence, IGST and BRC data.
  2. "Money waiting" shows RoDTEP, IGST and buyer receivables, each in its own currency with its source, above the compliance context.
  3. A pipeline table shows each shipment against each stage.
  4. A new user can import shipping bills and finish their first session seeing the account's unclaimed-RoDTEP total.
  5. Risk and alerts sit below the fold.

**Plans**: TBD
**UI hint**: yes

### Phase 6: H - CA layer

**Goal**: A CA/CHA signs up as such, sees their clients ranked by what needs attention, reviews and signs off a client's shipments, and enters data for a client only where the client has allowed it.
**Depends on**: Phase 5 (and Phases 3-4 for navigation and the shared shipment page)
**Requirements**: CA-01, CA-02, CA-03, CA-04, CA-05, CA-06, CA-07
**Gates**: D3. This phase begins with plan 06-01 (consent design) before any CA-visible or CA-write change; starting point is `docs/ca-consent-design.md` and the Run 3c model. Placement note: hiding exporter screens in a CA's own account (CA-03) is here, not in Phase 3, because it needs the CA sign-up role (ACCESS-MATRIX 3.3).
**Success Criteria** (what must be TRUE):
  1. A new user can choose CA/CHA at sign-up or onboarding step 1; a user with both roles can switch homes; a CA's own account no longer shows the exporter-only screens for the CA's own company.
  2. The CA home lists clients with attention filters (documents to sign off, failed checks, realisation deadlines within 30 days, overdue receivables, open EDPMS), and a click opens that client's shipment detail, which is the exporter's screen with a review strip.
  3. A CA can review, comment on and sign off a client's items, and the exporter sees them; firm viewers can comment but not sign off.
  4. A CA sees only what the client's consent and the D3 rule allow (extending to IGST, BRC, AA/EPCG, checklist and RoDTEP per client where D3 permits), and the client revoking the link removes it.
  5. A CA enters data for a client only under the separate permission the client granted; without it the database refuses the write.

**Plans**: TBD (first plan fixed)

Plans:
- [ ] 06-01: Consent design - settle D3 (plan-dependent visibility; client-granted write permission) and record the answer in HANDOFF.md

**UI hint**: yes

### Phase 7: P - Plans and access

**Goal**: Plans exist in the database and are enforced on the server, roles are enforced in the database, and the paywall is switched on last, after existing accounts are moved to a plan, so that paying changes what an account can do.
**Depends on**: Phase 6 (consent design and CA role), Phase 3 (feature-to-plan map), Phase 2 (locked / usage / read-only components)
**Requirements**: PLAN-01, PLAN-02, PLAN-03, PLAN-04, PLAN-05, PLAN-06, PLAN-07, PLAN-08, PLAN-09, PLAN-10, PLAN-11, PLAN-12, PLAN-13, PLAN-14, PLAN-15
**Gates**: D1 and D2 (and the related D2 items) are settled before this phase is planned. R2 check again. Lawyer wording for money-back terms and plan wording. PLAN-05 and PLAN-06 are competing; only the one the owner picks is built. The plan lock stays off until the last plan.
**Success Criteria** (what must be TRUE):
  1. Companies are on the chosen plans in the database, with a "sponsored by" link for CA-sponsored clients, and every existing account has been moved to a plan before the lock is switched on.
  2. A feature outside the account's plan appears as a Locked card (what it does, which plan has it, Upgrade); a Usage meter shows limits such as "1 of 1 active shipment"; reaching the active-shipment, seat or AI-call limit gives a clear message, and the server refuses the action (edge functions check the plan before calling Anthropic).
  3. A viewer sees write controls greyed with "View only - ask the owner" and the database refuses the write; an owner/admin can invite a team member and choose their role within the seat limit.
  4. On downgrade or lapse the account keeps all its data visible and exportable (CSV, PDF), nothing is deleted, extra seats become viewers; ending a CA sponsorship gives the client 30 days' in-app notice before they fall to Free.
  5. The Free plan gives exactly what the owner's chosen scope (PLAN-05 or PLAN-06) says, the landing promise "free for your first shipment" is true or has been changed, and landing, Upgrade and Razorpay agree on names and prices once the lock is on.

**Plans**: TBD (last plan fixed)

Plans:
- [ ] 07-xx (last plan): Move existing accounts to a plan, then switch `VITE_ENFORCE_PAYWALL=true`; owner approves and deploys

**UI hint**: yes

### Phase 8: F - Finish collect-once

**Goal**: Data the user enters once flows into every later stage, so the user types only what the system cannot know.
**Depends on**: Phase 4 (shipment page and picker); sequenced after Phase 7 by the plan's order
**Requirements**: COLL-01, COLL-02, COLL-03, COLL-04, COLL-05, COLL-06, COLL-07
**Success Criteria** (what must be TRUE):
  1. A shipment with a shipping bill gets its IGST row, RoDTEP row and realisation deadline automatically, and the user adds only the ARN, realisation date and BRC/FIRC number.
  2. A BRC record is linked to an invoice by choosing one, not by typing an invoice number.
  3. GSP/REX statements, Trade Deals, the RoDTEP calculator and Document / Contract / Label review open from a picked shipment with its HS, product, buyer and country; no screen starts blank or with a dummy Rs 10 L.
  4. Risk, checklist and alerts follow the shipments' HS codes and destinations rather than a global `steel` default, and a regulatory alert says "Review soon" only when it matches a shipment.
  5. Buyers typed on a shipment or invoice are offered into Masters, and AA/EPCG export obligations count from linked shipments.

**Plans**: TBD
**UI hint**: yes

### Phase 9: G - Missing stage data

**Goal**: The Customs, Shipped and Closure stages hold real data, so the pipeline strip and the home can show true progress to the end of a shipment.
**Depends on**: Phase 4 (the strip reads this data); sequenced last by the plan's order
**Requirements**: STAGE-01, STAGE-02, STAGE-03
**Gates**: Migrations (the owner runs `npx supabase db push --linked`, HR-4). Regulatory wording for LEO, EGM and EDPMS closure from primary sources (HR-9).
**Success Criteria** (what must be TRUE):
  1. A user can record a shipment's LEO date (end of Customs) and its EGM (Shipped), and the pipeline strip ticks those stages from that data.
  2. A user can mark an EDPMS entry closed; Closure means the entry is marked off, not "buyer paid".
  3. For shipping bills up to Rs 10 lakh, a user can close entries by exporter declaration, one at a time or in bulk (quarterly).

**Plans**: TBD
**UI hint**: yes

## Risks

Full text in PROJECT.md "Risks".

- **R1 (revenue timing)**: PROJECTIONS assumes revenue from Nov 2026; the paywall ships at the end of Phase 7. Owner decides: re-date the projection from the Phase 7 ship date, or pull a minimal paid tier forward. Do not quote PROJECTIONS figures as targets.
- **R2 (RoDTEP sunset)**: RoDTEP is extended only to 31 Dec 2026 (DGFT Notification 41/2026-27). Verify on dgft.gov.in, with citation, before Phase 5 and Phase 7 are built around RoDTEP totals.
- **R3 (AI account)**: the Anthropic account is out of credit; topping up is an owner action. FIX-14 only makes failures visible.
- **R4 (constant-backed figures)**: `hs_tariff_rates` provenance in production is unconfirmed; FIX-26 depends on it.

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> (mockup review, inside 4) -> 4 -> 5 -> 6 -> 7 -> 8 -> 9

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. A - Quick fixes | 1/17 | In Progress (A-1 awaits owner "go") | - |
| 2. B - Design system | 0/TBD | Not started | - |
| 3. C - Navigation and routing | 0/TBD | Not started | - |
| 4. D - Shipment page | 0/TBD | Not started | - |
| 5. E - Exporter home | 0/TBD | Not started | - |
| 6. H - CA layer | 0/TBD | Not started | - |
| 7. P - Plans and access | 0/TBD | Not started | - |
| 8. F - Finish collect-once | 0/TBD | Not started | - |
| 9. G - Missing stage data | 0/TBD | Not started | - |
