# ComplianceOS — session handoff

Read this before touching anything. Regenerate it at the end of a session
if the state below has moved.

## Context
Export-compliance app for Indian MSME exporters (React + TS + Supabase +
Vercel). Pivoting so the spine is (a) export DOCUMENTATION — proforma,
commercial invoice, packing list — and (b) RECOVERY of unclaimed benefits
— RoDTEP, IGST, BRC/FIRC, AA/EPCG. Reach it with MINIMAL changes,
extending what exists over building new.

## CRITICAL: release paths
Three independent release paths. Frontend ships when someone runs
`vercel --prod` from their working tree. Edge functions and migrations
ship by hand. Committed != live.
CORRECTION (28 Sept): the Vercel project IS connected to GitHub. Pushing
recover-untracked-edge-functions on 24 Sept created a PREVIEW deployment
(alias compilance-os-git-recover-unt-...). So pushing `main` (normally
Vercel's production branch) very likely DEPLOYS TO PRODUCTION. Treat a push
to main as a release: ask first, and check the production branch in the
Vercel dashboard (Settings -> Git) before relying on either assumption.
Run `node scripts/live-state.mjs` and read LIVE_STATE.md before
concluding anything is deployed.
MIGRATIONS RUN IN THE SQL EDITOR (6 Oct): follow each with
`npx supabase migration repair --status applied <version> --project-ref
gakmevnkyjldhzmfyyzq`, then `supabase migration list` must show local =
remote. 20260930000001 and 20261001000001 were repaired 6 Oct; 20261006000001
(Run 9 grants) repaired 6 Oct: all 12 in sync.
TEST LOGIN (owner, 6 Oct): hands-off. The owner signs in by hand; no script
or session reads C:\Users\chand\.complianceos_test_login. Run 9 deleted
scripts/rodtep_prod_check.mjs, the last script that read it.
`tsc --noEmit` is NOT a sufficient gate — the build runs `tsc -b` with
noUnusedLocals and catches more. Always `npm run build` before declaring
done.

## D3 settled (Phase 6 consent design, 7 Dec 2026)
- The CA's view does not depend on the client's plan in Phase 6 (D-01).
- Old links keep the old scope until the client approves; all or nothing (D-02, D-03).
- Data entry needs a separate client-granted "Can enter data" switch: recovery records only, no delete, every change logged (D-04 to D-07).
- Design: docs/ca-consent-design.md "Phase 6 design (D3)".
- Owner confirmed Q1-Q5 as written (7 Dec 2026).

## Release H-1 (CA layer, Phase 6) - LIVE 8 Dec 2026, HEAD 89d55e2, owner ok 8 Dec 2026
- Users: role question once, CA "Clients" home and client view, wider access and "Can enter data", review and sign-off, fix requests in Home; role can be changed in Settings.
- Migrations 20261207000001..3 pushed (owner "apply"): policies/grants/rows outside Phase 6 identical, 68 -> 87 policies. Way back: frontend first, then scripts/sql/rollback_phase6.sql.
- Hotfix 89d55e2 same day: the owner picked CA or CHA by mistake and no screen could change it; one production update set that company back to exporter (owner "fix both").
- Gates: 4454 tests, tsc, tokens, ratchet (base aef6775), build. Owner go twice.
- Verify: both hosts index-BGQym80p.css, index-D69kA1ol.js; byte compare 18/18; headers and deep link ok.
- Signed-in read-only check ok. Client view, sign-off and the write switch were proven only on the local stack.
- No edge function deployed, branch not pushed.

## Release E-1 (exporter home) - LIVE 7 Dec 2026, HEAD d6ff6e3
- Users now land on "Home": money waiting, what needs them today, shipments by stage, compliance context last.
- RoDTEP re-checked: notified to 31 Dec 2026 (Notification 41/2026-27), no extension found. Re-check before the next release.
- Gates: tsc, vitest 176 files / 4296 tests, check:tokens, eslint-ratchet 5f1f665, build: all passed.
- Verify block: both hosts serve index-BGQym80p.css and index-CcHoAzgi.js, 18 of 18 files identical, /?demo and /?demo=brc noindex, /cbam-check 200, /shipments deep link 200.
- Live (owner signed in, DevTools, read-only): 390, 930 and 1440 pass; six Needs-you-today buttons and a stage row open the right page; no writes, no console errors.
- Owner go and ok: 7 Dec 2026. Rollback if needed: compilance-90nvvf91b-chandans-projects-8e0b4ca0.vercel.app.
- Open: live-state.features.json still looks for the old RoDTEP marker, so it prints MISSING (false alarm). Cosmetics in BACKLOG. Nothing pushed.

## Release: Phases 03 + 04 (navigation, routing, shipment page) - LIVE 4 Dec 2026, HEAD 5f1f665
- Users now get a grouped sidebar (HOME, PIPELINE, CHECKS, RECOVERIES, UPDATES), real addresses (Back, refresh and pasted links work), a Not found page, locked-screen cards when the paywall is on (off in production), CA accounts recognised by their links, and the Shipment page with its stages.
- Gates: tsc clean, vitest 171 files / 4234 tests passed, check:tokens passed, eslint-ratchet f1d7a83 no regressions.
- Verify block: both hosts serve index-JMKR_y-T.css and index-N1g9dzoM.js, 18 of 18 files identical, /?demo and /?demo=brc noindex, /cbam-check 200, /shipments deep link 200.
- Live (owner's signed-in session, DevTools, read-only): sidebar groups right, no CA Dashboard, /risk refresh and Back fine, /shipments pasted link fine, Not found page fine. 390 px not reachable (Chrome min 500 px); 930 px screenshot not taken.
- Owner go: 4 Dec 2026. Owner ok: 4 Dec 2026.
- Open: shipment titles look clipped at about 500 px (BACKLOG). Owner items D-06 (/ca-dashboard by address), role step keeps Both, locks presentation only until Phase 7.

## State as of 28 Sept 2026 (after the housekeeping release — LIVE)
- Branch `recover-untracked-edge-functions`.
- Money display / RoDTEP agreement fix is LIVE (29 Sept, owner approved). See
  "Money shown in its own currency" below. Frontend f8f532b via `vercel --prod`
  from a CLEAN `git archive HEAD` export, dpl_NpnTmnYXHAwnyFHbJLGu9V66Uh4c,
  aliased to www and apex. Live index-DDCEQq1C.js is byte-identical to the local
  build and contains the new strings. LIVE_STATE: 0 files changed since.
- Housekeeping release is LIVE (28 Sept, owner approved):
  - Frontend 951d666 via `vercel --prod` from a CLEAN `git archive HEAD` export
    (untracked AUDIT_RESULTS.md / LEGAL_FACTS.md in the working tree were not
    uploaded), dpl_HK1xbsCknsHUpCBJ1nPyHJ2tinpD, aliased to www and apex.
    Live index-BfWRVthu.js and Settings-CSUQBW6A.js are byte-identical to the
    local build. The build log's TS2307 for api/cron/fetch-feeds (@vercel/node
    types) is pre-existing: the 24 Sept deploy has it too; the cron still builds.
  - Edge functions customs-filing v10, treds-financing v5, whatsapp-alert v5,
    sanctions-check v6 (the d3ac564 fixes + the empty-sanctions-table guard).
    Verified after: downloaded source matches the repo, verify_jwt still true,
    unauthenticated POST gets 401. Stamped. LIVE_STATE: 1 unknown
    (recovery-digest, never deployed), 0 stale, 0 files changed.
- Print-window escaping is LIVE (538a909 EU documents, 080a8c2 deal pack,
  bd07077 LC template + RoDTEP report). Frontend only, deployed with
  `vercel --prod` on the owner's approval (dpl_GTtW3h75CBmKzLRcbmg41E7xcusV),
  aliased to www.complianceos.co.in and complianceos.co.in; the live bundle
  index-DW3BLDjw.js is byte-identical to the local build of bd07077 and
  contains the escaping. LIVE_STATE: 0 files changed since the live build.
- 1032 tests / 44 files pass (`npm test`) after the money-display fix. `npm run build` passes. 28 DB
  tests pass on a local stack (`npm run test:integration`, see item 6).
- Item 4a (branches) is LIVE. The owner ran `supabase db push`
  (20260924000002 now local AND remote), recorded it in .live-state.json,
  then `vercel --prod` (aliased to www.complianceos.co.in). Verified after:
  a read-only schema dump of production has the new index with the GSTIN
  key, the invoices_number_blank_gstin_guard trigger, and invoices_guard()
  unchanged; the live bundle index-Bw-r7y2k.js is byte-identical to the
  local build and contains the GSTIN check.
- Item 6 (masters) is LIVE. The owner ran `supabase db push`
  (20260924000001 now local AND remote), then `vercel --prod`
  (aliased to www.complianceos.co.in). Verified after: a read-only schema
  dump of production has the 4 tables with RLS, 4 policies each, no anon
  grant, the 6 unique indexes, invoices.signatory_name/_designation, and
  invoices_guard() unchanged; the live bundle index--qQHUc2Q.js is
  byte-identical to the local build and contains the Masters code.
  Migration stamped in .live-state.json. Keep migration-first for any
  rollback too: this frontend writes invoices.signatory_* on every draft
  save, so an older schema breaks invoice saving.
- Item 4 (shipping bill import matches instead of duplicating) is LIVE.
  Frontend only, no migration. Deployed with `vercel --prod` on the
  owner's approval (dpl_th2T413sStFDJTz7EJHpao5qrwSw), aliased to
  www.complianceos.co.in; live bundle index-B1pgEXgR.js matches the local
  build and contains the new import code.
- Item 3 (per-line gate check + RoDTEP) is LIVE. The owner ran
  `supabase db push` (20260923000003 now local AND remote) and then
  `vercel --prod` (aliased to www.complianceos.co.in). Verified after: a
  read-only schema dump of production has freight_amount/insurance_amount
  with their checks and the new invoices_guard(); the live bundle
  (index-CWHQZ43u.js) contains the per-line code. Migration stamped in
  .live-state.json.
- Migration 20260923000002_invoice_documents is LIVE (owner ran
  `supabase db push`; `migration list --linked` shows all four local AND
  remote). Frontend with the Invoices view deployed by the owner with
  `vercel --prod`, aliased to www.complianceos.co.in; the live bundle was
  checked and contains the Invoices code. Both invoice migrations are
  stamped in .live-state.json.
- `--record migration` takes the bare filename. Passing the
  supabase/migrations/ path used to file the record under a key the report
  never reads (both invoice migrations showed UNKNOWN); the script now
  strips the directory.
- Live bundle built 23 Sept 11:26 am; LIVE_STATE reports 0 source files
  changed since.
- 20 edge functions in the repo, 20 live. `recovery-digest` was never
  deployed and was DELETED from the repo in Run 3 (29 Sept).

## What just shipped (read `git log` — messages are detailed)
Correctness/honesty pass (~10 commits), do not redo:
- One dated FX module (src/lib/fx.ts)
- RoDTEP on FOB not CIF + nothing claimable past 2026-09-30 (src/lib/rodtep.ts)
- BRC realisation 9 -> 15/18 months per invoice (src/lib/brc.ts)
- Alerts feed relevance filter (src/lib/feed-relevance.ts)
- GSTIN validation incl. checksum (src/lib/gstin.ts)
- Fake "CERTIFICATE OF ORIGIN" PDF removed -> application worksheet
- Label Checker no longer applies fabricated answers when the vision
  service is unconfigured

Then, 23 Sept, six commits:
- 7e9d023 schema is rebuildable from a clean checkout
- d6d0d0c underwriting-signal removed (it was NEVER deployed — the
  key_prefix auth bypass never served traffic)
- d6072bc live-state stopped reporting an already-withdrawn risk
- da48e58 build refuses to produce a bundle with no database client
- 1dd8a70 Meridian demo seed GSTIN now passes its own validator
- b127ed4 live-state regenerated

## PHASE 2 ITEM 0 IS DONE — do not redo it
The fresh-clone + fresh-Supabase rebuild test was run and the failure was
fixed. What was wrong: no tracked migration created the base tables. The
app reads 16 tables, supabase/migrations created 7, and all 7 were ALTERs
against tables a new project lacks. `supabase db reset` died immediately
with `relation "public.shipments" does not exist`. Seven companies
columns (city, state, pin, state_code, port_of_loading, gstin, address)
existed ONLY in production, in no file at all.

Now: `supabase/migrations/20260101000000_baseline_prod_schema.sql` is a
dump of the live public schema, plus the `on_auth_user_created` trigger
on auth.users re-added by hand (a --schema public dump cannot see it;
without it a new signup gets no company, profile or settings row). The
event trigger behind rls_auto_enable() is deliberately NOT recreated —
cluster-level, every table enables RLS explicitly, Supabase installs it.

Verified on a clean clone against a fresh local project: both migrations
apply, giving 27 tables matching production, all 7 drifted columns,
`pin` as integer (not text), the auth trigger, 43 policies, 5 functions.

supabase/migrations now holds exactly 2 files. The 7 superseded
migrations and the 14 hand-pasted supabase/*.sql files moved to
supabase/archive/ — read its README before assuming anything about
schema history. Seeds stayed in supabase/.

Remote migration history was repaired and is in sync: baseline recorded
applied, the 4 superseded versions reverted. `supabase migration list
--linked` now shows only 20260916000001 as local-only, which is correct.

supabase/config.toml previously had only [functions.*] entries — no
project_id, [db] or [api] — so `supabase start` failed before reaching
migrations. Filled in, with a note on the Windows reserved port range
that makes the 54321-54324 defaults unusable on this machine. Docker
Desktop must be running for any local Supabase work.

## The build now refuses an env-less production build
vite.config.ts fails the build when VITE_SUPABASE_URL or
VITE_SUPABASE_ANON_KEY are missing. This is deliberate: without them
src/lib/supabase.ts resolves to a null stub, Rollup tree-shakes all
197 kB of @supabase/supabase-js out, and the build still exits 0 —
shipping an app that cannot reach the database with nothing to show for
it (759 kB vs 957 kB, same commit, same 673 modules). A clean checkout
has no .env, so that was the DEFAULT outcome of building one.

If you genuinely want a database-less bundle:
`VITE_ALLOW_NO_SUPABASE=true npm run build`.
Both vars are set on Vercel for Production/Preview/Development, so the
deploy path is unaffected.

## Design decisions ALREADY MADE — do not relitigate
1. DGFT Certificate-of-Origin API integration is FROZEN. Only revisit if
   a CA partner asks by name.
2. Invoice line items live on the INVOICE, not on `shipments`. 27 files
   read `Shipment.hsCode`; adding line items there makes shipment_value
   and hs_code ambiguous and would silently produce wrong RoDTEP figures.
3. DO NOT mint invoice numbers. IGST refunds match the shipping bill to
   GSTR-1 by invoice number, and above Rs 5cr turnover an invoice needs a
   valid IRN. Accept number + date + IRN as input. Ask "do you generate
   e-invoices?" in onboarding — turnover alone won't tell you.
4. Issued invoices must be SNAPSHOTTED and immutable. Copy exporter,
   buyer, consignee, line descriptions, HS, Incoterm and FX rate onto the
   invoice row at issue; block updates with a trigger. Corrections go via
   credit/debit note or cancel-and-reissue.
5. Never generate a Bill of Lading. The shipping line issues it.

## PHASE 2 ITEM 2 IS DONE and LIVE (23 Sept 2026)
Multi-line Commercial Invoice, Proforma and Packing List.
- `supabase/migrations/20260923000002_invoice_documents.sql`: exporter bank
  snapshot (name, branch, account, IFSC, SWIFT, AD code), payment_terms,
  buyer_tax_id (EORI/VAT), origin_country on invoices; marks, package
  count/kind, net/gross kg on lines (gross >= net). invoices_guard() was
  NOT changed: it diffs to_jsonb(NEW) - mutable, so new columns are
  immutable after issue automatically. Verified on a local stack: 40
  behaviour checks as signed-in users (immutability of the new columns,
  constraints, RLS across companies, anon, rendered HTML from fetched rows).
- `src/lib/invoice-documents.ts`: pure HTML builders from the snapshot
  only (a test asserts it imports nothing but eu-documents). Every field
  HTML-escaped. Unnumbered drafts print "Not yet numbered".
- `src/lib/invoices.ts`: data layer; `src/components/views/Invoices.tsx`:
  sidebar view (paid-gated like its neighbours) to draft, issue, cancel,
  print. generateEUCommercialInvoice and EUInvoiceData are deleted; the EU
  Compliance view points to Invoices.
- The Invoices view was clicked through in Chrome against a local stack:
  draft, save, FX refusal, packing-list and invoice previews, issue,
  cancel. That pass fixed seven UI bugs (see the follow-up commit). Native
  date inputs don't take typed input from chrome-devtools `fill`; set
  them with the native value setter + an input event.
Known gaps, deliberately not built:
- No GST export endorsement ("supply meant for export under LUT without
  payment of IGST" / "on payment of IGST") and no IGST amount columns.
  CGST Rule 46 requires one on an export invoice, and it decides the IGST
  refund route. Needs its own migration + decision.
  PARKED (23 Sept 2026): the owner is checking with someone before we
  decide. Do not build it until they come back with an answer.
- No amount-in-words line; no signatory name (item 6 masters).
- FIXED and LIVE 24 Sept (see "GSP/REX/EUDR escaping"): the
  GSP / REX / EUDR generators interpolated user input unescaped.

## PHASE 2 ITEM 3 IS DONE and LIVE (23 Sept 2026)
Gate check and RoDTEP per invoice line. Decisions agreed with the owner:
- An invoice is linked to a shipment by a "Shipment" picker on each row
  of the Invoices view (`linkInvoiceToShipment`). Nothing set
  invoices.shipment_id before this. No migration was needed for the link.
- FOB per line: invoice-level `freight_amount` / `insurance_amount`
  (invoice currency) split across lines BY LINE VALUE, remainder on the
  last line. FOB/FCA/FAS = FOB; CFR/CPT less freight; CIF/CIP less both;
  EXW/DAP/DPU/DDP give NO figure (with a note), never a guess.
- Converted with the invoice's own fx_rate_inr, never src/lib/fx.ts.
  Entitlement rounded per line, then summed. 2026-09-30 cutoff unchanged.
- Only ISSUED COMMERCIAL invoices count. All of them on a shipment are
  combined. No such invoice = today's single-HS behaviour, untouched.
- Shipment.hsCode = highest-value line (compared in INR, tie -> lower
  line_no), set IN MEMORY on load; shipments.hs_code in the DB is not
  written. Shipment.lineHsCodes carries the distinct codes.
- Gate: one check per distinct HS, buyer screened ONCE, worst status wins,
  reasons from the worst-status checks only; FTA/CoO fields from the
  primary HS; per_hs on the result lists each code's status.
Code: src/lib/shipment-lines.ts (pure, tested), fetchShipmentLineFigures
in api.ts, wired into App (hsCode + dashboard total), RoDTEPCalculator
(entitlement, claim CSV one row per line; default-rate lines written as
not claimable), CADashboard. Freight/insurance are required at ISSUE by
invoices_guard() (trigger, not a CHECK, so older issued CIF invoices can
still be cancelled/relinked). Verified on a local stack: all 5
migrations apply clean; 10 trigger checks; the PostgREST embed query.

Released migration-first, then frontend (the frontend writes the new
columns on every draft save, so the other order breaks invoice saving).
Keep that order for any rollback too: never serve an older schema to this
frontend.

Clicked through in Chrome against a local stack (23 Sept): CIF issue
refused without insurance (friendly message), issued with it, linked to a
shipment, dashboard moved from the single-HS 21,000 to the per-line 7,348,
claim CSV one row per line (5,344 + 2,004), Shipments shows the primary
line HS, gate check ran per HS with the buyer screened once. That pass
found one bug, fixed in 0d8b904 and LIVE (owner ran `vercel --prod`; live
bundle index-CN3M0HlL.js matches the local build and has the fix): RoDTEP
Recovery judged per-line shipments by the shipment-level match type, so a
shipment whose single-HS lookup was 'default' showed 0 filing-ready and
DISABLED the claim-register download, even with every line an exact match.

Known gaps, deliberately not built:
- The gate result says "2 HS codes ... each checked" but does not list
  them or show per_hs; the data is there, the UI doesn't render it.
- Freight/insurance are not printed on the commercial invoice document.
- CBAM emissions estimate and FTA savings still use the whole
  shipment_value, per HS. shipment_value is not reconciled to invoices.
- CBAMReadiness reads shipments.hs_code directly (not per line).
- invoices.shipment_id FK doesn't check company. RLS means a foreign link
  changes no one's figures; closing it needs a composite FK migration.
- Shipment-level MatchBadge hidden for per-line rows; no per-line badge UI.

## PHASE 2 ITEM 4 IS DONE and LIVE (23 Sept 2026)
Shipping bill import updates the matching shipment instead of inserting a
duplicate. Rules agreed with the owner, in src/lib/sb-import.ts (pure,
tested); bulkImportShippingBills in api.ts only loads and applies:
- IEC on the row must equal companies.iec (trimmed, case-insensitive),
  else rejected. Row IEC but no company IEC -> rejected. No IEC column ->
  accepted, counted `iecUnchecked`.
- Match an ISSUED COMMERCIAL invoice on number (trimmed, case-insensitive)
  + date, and on exporter_gstin when the row has a GSTIN. Two matches with
  no GSTIN on the row -> rejected as ambiguous (branches). Number without a
  valid date -> no invoice match, counted `invoiceNotFound`.
- Invoice linked -> UPDATE that shipment. Unlinked -> update the shipment
  already carrying the SB and link it, or create one and link it.
- No invoice -> match shipping_bill_no -> update; else insert.
- Overwritten: shipping_bill_no, date, hs_code, shipment_value,
  value_currency, rodtep_rate, rodtep_match_type. country/buyer_name only
  when empty. NEVER: name, status, gate/risk/sanctions, any rodtep_claim_*.
- Rejected, never guessed: invoice's shipment has a different SB; SB already
  on another shipment (leftover duplicates of the old bug — merge by hand);
  SB on 2+ shipments; invoice linked to a shipment outside the company;
  second row for the same invoice with a different SB.
- CSV: optional iec / gstin / invoice_no / invoice_date columns. Header
  matching now prefers exact names and never reuses a column, so "Invoice
  Date" is not the SB date, "Invoice Value" not the FOB, "Importer Exporter
  Code" not the buyer.
Known limits: no transaction — a failed invoice link after a created
shipment is reported per row, the shipment stays. Shipments with an SB are
read in one query, so PostgREST's row cap (1000 by default) applies. One
row per SB: a multi-item SB file keeps only its first row per SB; invoice
lines already carry per-line HS.
Clicked through in Chrome against a local stack (23 Sept): 6-row CSV with
"Invoice Date" as the first column -> 3 new, 2 updated, 1 invoice linked,
wrong-IEC row rejected, 1 unchecked IEC, 1 invoice not found; the in-app
shipment kept its name, status and FILED claim; re-importing the same file
gave 0 new / 5 updated, 5 shipments for 5 SBs. No console errors. The
local stack needed ports 5532x (Windows reserves 54225-54324 here) and
[inbucket] enabled = false; those edits were reverted, not committed.
Nit: the banner's entitlement total includes bills already claimed.

## PHASE 2 ITEM 5 IS DONE and LIVE (23 Sept 2026)
Settings: State is a picker, Port of Loading is a searchable code field.
Frontend only, no migration. Deployed with `vercel --prod` on the owner's
approval (dpl_DmmKXmZGcEsKMF3hwjmNS61fBzoB), aliased to
www.complianceos.co.in; live bundle index-DvJOBd3E.js matches the local
build and contains the picker code.

The source is NOT the two PDFs the plan named. TN No.25 has no code
tables (field names only) and Notification 39's annexure is RoDTEP 4R
tariff changes. The tables are in docs/Certificate+of+Origin+Open+API+v1.0.pdf
section 7. scripts/extract_dgft_annexure.py (pdfplumber) generates
src/lib/dgft-annexure-data.ts from it; a test pins the PDF's sha256.
Rows: 38 states, 698 districts (692 distinct), 37 UOMs, 264 countries
(255 distinct), 1000 domestic ports (996 kept; OTHERS, DEEMED, INDAGENCY,
INCCQ left out of the picker).

What the PDF does NOT give, so the app does not either:
- No codes for states, districts or countries — names only. The old
  stub's GJ/MH, GJ-AHM and USA/UAE codes were not from any source; gone.
- No state for a district or a port. So there is NO state -> district ->
  port cascade and no district step: it could only be built by guessing.
  Changing the state never clears or filters the port.
- Port tables stop at exactly 1,000 rows; the international one visibly
  ends mid-Belgium. Treat the domestic list as an extract. Hence the port
  field still takes free text and only warns on an unlisted code.
Needs a better DGFT/ICEGATE source (full port master with state, district
master with state) before the cascade can be built.

Existing rows are never rewritten. A stored state matching a PDF name
ignoring case ("Maharashtra") shows as selected and is not written back
until the user picks; one not in the list shows as its own option with a
warning; an unlisted port ("JNPT") is kept as typed with a warning.
companies.district does not exist and was not added.

CoO validator/mapper (frozen, no UI imports them) moved to the new
lookups: port by code only, country by PDF name, district by name only.
Trade agreement and origin criterion tables were NOT checked against
the PDF (sections 7.2, 7.5) — verify before CoO is unfrozen.

Clicked through in Chrome on a local stack (5532x ports, inbucket off,
reverted): Maharashtra/JNPT loaded as MAHARASHTRA + unlisted-port warning
with no DB write; picked GUJARAT (port and state_code untouched), typed
inmun1 -> INMUN1 named Mundra SEZ; saved and reloaded; an unlisted state
showed as its own option and stayed in the DB. No new console errors.
Known gaps:
- GSTIN 26's name in gstin.ts ("Dadra and Nagar Haveli and Daman and
  Diu") is not a PDF state, so a company picking either PDF value sees a
  (non-blocking) GSTIN/state mismatch message.
- Settings' api_keys query returns 400 on the local stack AND in production
  (see Also outstanding).
- DONE 28 Sept: Settings is lazy-loaded, port list out of the main bundle.

## PHASE 2 ITEM 6 IS DONE and LIVE (23 Sept 2026)
Buyer / product / bank account / signatory masters. Decisions agreed with
the owner:
- Masters only PREFILL a draft. Picking one copies values into the form;
  the invoice stores values. There is NO foreign key from invoices to any
  master (ON DELETE SET NULL would UPDATE issued invoices, which the guard
  refuses, so a used master could never be deleted).
- company_registrations (branches) stays SEPARATE, with 4a. Not built.
- Default bank + default signatory fill NEW drafts only; an existing draft is
  never refilled. At most one default of each per company (partial unique
  index); marking a new default clears the old one first.
- Amount in words IS in: pure, print-only, no column. International system
  (million) for foreign currencies, lakh/crore for INR; an unknown currency
  keeps its code and prints the minor part as nn/100.
Migration `20260924000001_masters.sql`: 4 tables, per-company RLS
(select/insert/update/delete on get_user_company_id(), WITH CHECK on
writes), anon revoked, no CA read policy. Required: buyer name + country;
product description + 4-8 digit HS + unit; bank name + account; signatory
name. IFSC/SWIFT/currency/Incoterm checks match invoices. Duplicates refused
per company ignoring case/spaces: buyers (name, country), products
(description, HS), banks (bank name, account without spaces), signatories
(name). invoices gains signatory_name / signatory_designation (nullable,
no default); invoices_guard() unchanged and freezes them after issue.
Nothing existing is rewritten: verified on a local stack by fingerprinting
an issued and a draft invoice before and after applying the migration
(same md5 of every existing column, same updated_at, lines unchanged,
signatory NULL). Older invoices print exactly the old signature block.
Code: src/lib/masters.ts (pure prefill + validation, tested; DB calls),
src/components/views/Masters.tsx (sidebar "Masters", paid-gated),
Invoices.tsx pickers (buyer, consignee, bank, signatory, product per line)
and a signatory section. Picking a buyer whose default currency differs
CLEARS the typed FX rate and says so — a USD rate must never sit on a EUR
invoice.
Tests: src/lib/masters.test.ts (npm test). src/lib/masters.integration.test.ts
needs a local stack and runs only under `npm run test:integration` (the
default vitest config now excludes *.integration.test.*):
  LOCAL_SUPABASE_URL=http://127.0.0.1:55321 LOCAL_SUPABASE_ANON_KEY=<supabase status> npm run test:integration
It signs up throwaway users and REFUSES any non-localhost URL. It checks
refusals by SQLSTATE (23xxx / 42501), so a missing table can't pass them.
Clicked through in Chrome on a local stack (5532x, inbucket off, reverted):
blank buyer refused in words; duplicate buyer (case/space) refused in
words; bad IFSC refused; default bank moved and back; new draft arrived
with default SBI + signatory; USD rate typed, EUR buyer picked -> rate
cleared with a note; product filled a line; saved, DB row held the copies;
issued; printed with "Euros Four Thousand Nine Hundred Only" and the
signatory; then every master edited and deleted in the UI -> issued row and
line md5 + updated_at unchanged, reprint identical. Only console error:
the expected 409 from the duplicate test.
Known gaps:
- Masters are not seeded from past invoices (deliberate: no backfill).
- A buyer's default payment terms / Incoterm are copied only when set; a
  previously picked buyer's terms then remain in the form.
- Product unit price has no currency; it is copied as typed.
- Line product picker column appears only when products exist; below
  1440px lines are cards with the picker at the top.

## PHASE 2 ITEM 4a IS DONE and LIVE (23 Sept 2026)
Two GSTINs (branches) of one company may reuse an invoice number. Decisions
agreed with the owner:
- invoices_number_unique_per_fy keeps its NAME and gains the GSTIN,
  normalised in the index (upper, every space removed, NULL/''/blank all
  one "no GSTIN" key): the app upper-cases, a direct API write need not.
- A no-GSTIN invoice clashes with EVERY branch (it could be any of them):
  trigger invoices_number_blank_gstin_guard, advisory lock on (company,
  kind, number, FY), 23505 with "invoices_number_blank_gstin" in the text.
  Without it, clearing a draft's GSTIN took a branch's number (shown on a
  local stack with the index alone, rolled back). It returns early when
  number/date/GSTIN/kind are unchanged, so cancel/relink never trip it.
- Save refuses an exporter GSTIN that fails validateGstin (format, state
  code, checksum), and one whose PAN (chars 3-12) differs from the
  company's GSTIN when that is on file and valid (exporterGstinProblem).
  Blank stays allowed.
- Invoices list shows the GSTIN under the number.
- company_registrations master: DEFERRED by the owner. If built: extra
  branches only (companies row stays the default, no is_default), prefill
  exporter_gstin/state_code/address/port_of_loading, no FK.
- Import: unchanged, verified (loads exporter_gstin, matches it ignoring
  case/spaces); an integration test runs it over real branch invoices.
Proof nothing is rewritten: on a local stack with 20 invoices (draft,
issued, cancelled), 4 lines and a linked shipment, md5 of every column of
every row identical before and after the migration. Loosening only: the
new key is the old key plus a column. Production invoices was one 8 kB
page (`supabase inspect db table-stats --linked`, 23 Sept), so the index
rebuild's write lock is milliseconds.
Tests: src/lib/invoices-branches.integration.test.ts (12), plus unit tests
in invoices.test.ts. The sb-import fixture GSTIN 24AAECM4512R1Z6 failed its
own checksum; now 24AAECM4512R1Z8.
Clicked through in Chrome on a local stack (5532x, inbucket off,
reverted): BR/001 issued under 27..., same BR/001 saved and issued under
24..., list tells them apart; blank GSTIN, " 27aaecm4512r1z2 ", a
checksum typo and another PAN each refused in words with nothing written;
cancelled the 27... one and its number stayed reserved. Console: only the
three expected 409s.
Gotcha: right after `supabase db reset`/restart, integration signups can
fail with "JWT issued at future" (container clock); wait ~20s and rerun.
Release: migration first (`supabase db push`, then
`node scripts/live-state.mjs --record migration 20260924000002_invoice_number_per_gstin.sql`),
then `vercel --prod`. Either order is safe (no new columns), keep the habit.

## GSP/REX/EUDR escaping — DONE and LIVE (24 Sept 2026)
Frontend only. LIVE with the release noted under "State" above.
The three generators in src/lib/eu-documents.ts wrote every field raw
into a window.open('') page, which shares the app's origin: a buyer name
like `<img src=x onerror=...>` ran script with the user's session. Now
every value from `data` goes through esc() (= escapeHtml) where it is
interpolated, numbers included, plus the derived EUDR ddRef (built from
hsCode). Only BASE_CSS, PRINT_BUTTONS, ref and generatedOn stay raw —
module constants / clock values, no parameters. Rule is at the top of the
file: escape at the interpolation site, never pre-escape `data`.
Tests: src/lib/eu-documents.test.ts (92). A payload in EVERY field of each
interface (a full Record, so a new field that isn't listed fails the type
check; number fields too, via a cast): no <img/<script in the output, all
five entities, no script/img elements after parsing, payload shown
literally and escaped once. Six golden files in
src/lib/__snapshots__/eu-documents/ were captured from the code BEFORE the
fix; clean input is byte-identical after it. Shown failing first: 83
failed / 9 passed on the old code, 92 passed on the new.
Clicked through in Chrome on a local stack (5532x, inbucket off,
reverted): each document with the payload in every form field AND in
companies.name / iec: no alert, no script/img elements, text shown
literally, layout unchanged; then each with normal values ("Meridian
Tubes & Alloys" reads correctly). No console errors.
Findings, not fixed:
- The EUDR form is unreachable for every catalogue product. It shows only
  when isEUDRInScope(selectedProduct) matches, and it matches the product
  LABEL; none of the 9 labels in src/data/products.ts contains an EUDR
  commodity. The click-through set user_settings.selected_product =
  'leather' on the local stack to reach it.
- The EUDR form has no input for HS code, invoice number or operator
  address; they print blank. The GSP form labels value "(INR)" but
  prints the currency (USD default).
- Other same-origin windows that wrote user input unescaped:
  - deal-pack.ts: FIXED 24 Sept, see "Deal pack escaping" below.
  - LC template and rodtep-report.ts: FIXED 24 Sept, see "LC template and
    RoDTEP report escaping" below.
  - cbam-report.ts: rows escaped; only `quarter` goes raw into refNo
    (date-derived, low risk). The only window.open page left unfixed.
  The two Blob paths (CoO worksheet PDF, claim-register CSV) are downloads
  (a.download), not pages rendered on the app's origin.

## Deal pack escaping — DONE and LIVE (24 Sept 2026)
Frontend only. LIVE with the release noted under "State" above.
generateBankReadyDealPack (Shipments -> expand a shipment -> Download Deal
Pack) wrote everything raw into a same-origin window, including shipment
name / product / country / hsCode, which also arrive from imported SB
files. Now every string goes through esc() (escapeHtml imported from
eu-documents) where it is interpolated: shipment fields, refNo (built from
the id), company name and size, gate reasons, risk factor category /
severity / detail (detail can carry the country), FTA name / status /
notes / effective date, country name and flag, recommendations. Raw:
theme colours, numbers computed in the function, `today`, choices between
literal strings. Rule is in a comment above the template.
Tests: src/lib/deal-pack.test.ts (30). Payload in each field one at a time
and in every string field of Shipment and CompanyProfile at once; hostile
shipmentValue. 24 failed / 6 passed on the old code, 30 pass now.
Goldens in src/lib/__snapshots__/deal-pack/ were captured from the OLD
code (BLOCKED / CONDITIONAL / APPROVED, FTA preferential and MFN, CBAM in
and out, optional HS/value rows) and are compared as parsed DOM, not bytes:
the static recommendation "buyer's" is now written buyer&#39;s, identical
once parsed. A separate test pins that apostrophe as the ONLY byte change.
Clicked through in Chrome on a local stack (5532x, inbucket off,
reverted): a shipment with hostile name / product / country / HS and a
hostile company name -> no alert, no script/img, all shown literally,
layout intact; a normal EU steel shipment rendered as before. No console
errors. The local DB keeps two test shipments on the throwaway
xss-eu-docs@example.test account.

## LC template and RoDTEP report escaping — DONE and LIVE (24 Sept 2026)
Frontend only. LIVE with the release noted under "State" above.
- LC template (Shipments -> Finance This Order -> Download LC Template):
  the HTML was built inline in Shipments.tsx. Moved VERBATIM to
  src/lib/lc-template.ts buildLCTemplateHtml() (text diffed line by line
  against the old inline template: identical), goldens captured from that,
  THEN escaped: buyer name, invoice ref, amount, company name / IEC / GSTIN
  / port of loading. Only theme colours stay raw.
- RoDTEP report (RoDTEP Recovery -> Calculate -> Download Report): escaped
  companyName (title + meta), hsCode, matchedHs, rate and both amounts.
  MATCH_COPY, refNo and today stay raw. The calculator validates only that
  the HS has 4+ digits and passes the raw text on, so "7304<img ...>" did
  reach the report; it now prints literally.
Tests: src/lib/lc-template.test.ts (23), src/lib/rodtep-report.test.ts (15).
30 failed / 8 passed before escaping, 38 pass now. Goldens (lc-template:
filled, blank; rodtep-report: exact + Notification 60 flag, prefix at crore
scale, default with no row and blank name) are byte-identical after.
Clicked through in Chrome on a local stack (5532x, inbucket off,
reverted): hostile buyer / ref / company name / IEC / port on the LC
template and a hostile HS + company name on the report -> no alert, no
script/img, shown literally; normal values render as before. No console
errors. The local stack has no rate table, so every code reads "not in
schedule, 0.5%" there.
Findings, not fixed:
- The LC template's "LC Amount (USD / INR)" always prints ₹ (same class
  of bug as the audit's currency finding).
- The report's "How to Claim" says credit reaches the scrip ledger
  "within 30 days". Not checked against any source.

## Housekeeping — DONE and LIVE (24-28 Sept 2026)
- Edge functions verified against production: all 20 downloaded read-only
  (`supabase functions download <name> --use-api --workdir <scratch dir>`;
  the default workdir would OVERWRITE supabase/functions) and diffed. 11 identical;
  5 differed only in _shared/rate-limit.ts (the repo held a type-stripped copy
  of the same logic; production's typed original is restored, dd314ce); 4 have
  undeployed fixes (see Also outstanding). The 16 matching ones are stamped;
  the stamp date is the verification date, not the original deploy date.
- cbam-report.ts: refNo (built from the quarter) and the carbon price are now
  escaped. Test: src/lib/cbam-report.test.ts; golden captured before the
  change is byte-identical after.
- RoDTEP report "How to Claim" corrected against ICEGATE Advisory No. 01/2021
  (content.dgft.gov.in/Website/RoDTEP_Advisory.pdf): there is no "within 30
  days" and nothing is transferred automatically. After the EGM, Customs
  generates a scroll; the exporter creates a RoDTEP credit ledger on ICEGATE
  (DSC needed) and generates the e-scrip from it; scrips pay BCD or can be
  transferred to another IEC. Goldens updated for that list only.
- Settings is lazy-loaded (React.lazy in App.tsx, removed from the views
  barrel, which was keeping it in the main chunk). Main bundle 1,082 kB ->
  997 kB; the DGFT port list is in the Settings chunk. Checked on a production
  build served against a local stack: the chunk loads only when Settings is
  opened, the state picker renders, inmun1 resolves to INMUN1 Mundra SEZ.
- NOT done, needs the owner: merge to main (a push to main likely deploys,
  see release paths) and the API keys decision.
  The demo seed's CHANGE_ME email is deliberate (it refuses to run until set).
  The LC template printing ₹: FIXED, see "Money shown in its own currency".

## Money shown in its own currency; Dashboard and RoDTEP agree — DONE and LIVE (28-29 Sept 2026)
Frontend only, no migration. Decisions agreed with the owner:
- Amounts print in the currency they were recorded in (src/lib/money.ts
  formatMoney: `USD 48,500`, `₹5,00,000`, no currency -> "(currency not
  recorded)"). Totals are one per currency (totalsByCurrency); rows are never
  converted to add them up, and src/lib/fx.ts is not used to guess a rate.
- Shipments: value, landed-cost panel and gate "Potential Savings" use
  shipments.value_currency (App now maps it to Shipment.valueCurrency). Deal
  pack value and FTA saving likewise. Landed cost is RELABELLED only: the
  edge function is still sent currency 'INR' (api.ts calculateLandedCost).
- Add Shipment form ("Shipment Value (INR)") now sends value_currency 'INR'.
  Before, the column default 'USD' was stored, so a rupee entry read as
  dollars and its RoDTEP was overstated ~84x. EXISTING rows entered that way
  are still stored as USD and cannot be told apart automatically; they now
  show honestly as "USD ...". Not backfilled.
- LC template: "LC Amount" prints the typed number with no symbol plus a
  blank "LC Currency" line (the form has no currency field; none invented).
  Form label is now "Invoice Value". Goldens regenerated for that line only.
- BRC/FIRC: Total Invoiced is one line per currency. "Realized" groups by
  realized_currency and no longer falls back to the foreign invoice_amount
  when no realised amount is recorded (counted as "n with no amount
  recorded"). Table realised column uses realized_currency.
- RoDTEP (src/lib/rodtep-claims.ts, one rule for Dashboard, RoDTEP Recovery
  and CA Dashboard): open = unclaimed + rejected (headline, unchanged);
  filing-ready = unclaimed only, scheduled rate, export date <= 2026-09-30.
  Rejected rows no longer count in filing-ready, its ₹ total, the claim
  CSV or the download button count. Rows dated after 30 Sept are flagged
  "Not covered" and are not filing-ready; the entitlement calculation is
  unchanged and they stay in the headline total. CA Dashboard moved from its
  own rule (rodtep_claimed flag, no shipping-bill check) to the shared one.
- Deadline label: "file by ~<date> (est. from shipment date)" and "est. date
  passed (...)" instead of "Nd left"/OVERDUE; tooltip explains the scroll
  rule. Calculation unchanged (shipment date + 1 year). No scroll-date field.
Cause of the audit's Dashboard ₹81,396 vs RoDTEP "₹0 across 0": not a rule
difference. ₹81,396 is exactly the Meridian seed's unclaimed + rejected sum
(18,333 + 25,061 + 13,882 + 24,120) under both screens' rules. RoDTEP
Recovery looked the company up itself (auth.getUser() -> user_profiles) and
on any failure silently showed the "no shipping bills on file" empty state;
App gets the profile via getSession(). IGST's "Loading claims..." forever is
the same getUser() pattern (it never clears loading). Which call failed in
the auditor's session is NOT confirmed (no production access). Fix: App
passes company_id to RoDTEPCalculator; a load failure shows an error, never
the empty state; the 500-row limit is gone (both read the same rows).
Latent differences removed: FX on shipment date in both (identical today —
one fallback table). Still different: RoDTEP backfills missing rates before
loading, the Dashboard does not (a row with no cached rate counts on RoDTEP
first, on the Dashboard after the next load).
Tests (written first, shown failing, then passing): src/lib/money.test.ts,
src/lib/rodtep-claims.test.ts (Meridian rows: open ₹81,396, filing-ready
₹67,514 / 3), Shipments.test.tsx (USD prints USD), deal-pack.test.ts (goldens
unchanged for an INR shipment), lc-template.test.ts.
Clicked through in Chrome on a local stack (5532x, inbucket off, reverted;
VITE_SUPABASE_URL/ANON_KEY overridden, requests seen only to 127.0.0.1:55321)
with the Meridian seed + one shipping bill dated 2026-10-07 (USD 10,000):
Dashboard ₹85,176 = RoDTEP ₹85,176 across 5; filing-ready ₹67,514 (3); the
Oct row "Not covered"; claim CSV 3 rows, TOTAL 67514; Shipments USD 48,500 /
EUR 61,200 / GBP 39,800; a new ₹5,00,000 shipment stored value_currency INR;
BRC "EUR 33,900.00 / GBP 39,800.00 / USD 165,000.00", Realized ₹103.40 L,
and with a no-amount row set realised: "1 with no amount recorded" (old code
would have added USD 44,100 as rupees); LC template "48,500" + blank
currency. No console errors. NOT clicked: CA Dashboard (needs a CA link; the
shared function is unit-tested), landed cost and gate savings (need edge
functions). Local DB keeps the throwaway currency-check@example.test account.
Listed, NOT fixed (report only):
- TReDS sends currency 'INR' with the raw shipment value (Shipments.tsx).
- CBAM gate weight = shipmentValue / 150 "₹/kg" on the raw value (api.ts).
- dgft-coo-mapper fobValueUsd = shipmentValue in any currency (CoO frozen).
- EU Compliance GSP "Duty saving: INR ..." on a value in the form's currency;
  REX document value cell prints no currency (eu-documents.ts ~410).
- IGST, BRC, Licences, CBAM, CA Dashboard still resolve the company with
  getUser() and fail silently (IGST hangs on "Loading claims...").
- Claim CSV column is still named claim_deadline (shipment date + 1 year).

## Company lookup in five views — LIVE (29 Sept 2026), merged at 9ef2a82, NOT pushed
FRONTEND LIVE 29 Sept (owner approved): 9ef2a82 via `vercel --prod` from a
CLEAN `git archive HEAD` export (+ .env.local, .vercel), deployment
compilance-iwbq2q7y8-chandans-projects-8e0b4ca0.vercel.app. Export: npm ci,
build clean, full vitest 46 files / 1072 tests passing. www and apex both
serve index-pr6zKjlA.js, byte-identical to the export's build (was
index-CTeCXOf7.js, 2713b82). live-state.mjs run after; compliance-ai STALE
(release 4 below). Verified signed in on production 29 Sept (owner signed
in; assistant read the pages): RoDTEP open 48,239 + 50,123 + 36,666 +
27,764 = Rs 1,62,792 across 4 (shown "Rs 1.63 L"), filing-ready Rs 1,35,028
across 3, all at 0.9%. IGST (4 bills, Rs 33.81 L), BRC/FIRC (per-currency
totals, 5 invoices), AA and EPCG tabs, CBAM in Risk Score (5 EU
consignments in scope) all loaded; CA Dashboard "No clients linked yet"
(Meridian has no ca_relationships row). No role="alert", no spinner, no
console errors. Not pushed.
Frontend only. Closes the "IGST, BRC, Licences, CBAM, CA Dashboard still
resolve the company with getUser()" item listed under the money section.
Same pattern as RoDTEPCalculator: App passes auth.profile.company_id; the
views no longer call supabase.auth.getUser() -> user_profiles.
- IGSTTracker, BRCFIRCTracker: a failed load shows a role="alert" error in
  place of the stats and table (was: "Loading…" forever when the lookup
  failed; "No ... yet" and ₹0 stats when the query failed).
- LicenseTracker: one error per tab (AA, EPCG) instead of "No AA/EPCG
  licenses yet" and zero counts.
- CBAMReadiness: error instead of "No shipments with HS codes yet". Its only
  caller RiskAnalysis gained one prop, companyId, passed straight through.
- CADashboard: an error if ca_relationships, companies or client shipments
  fail (was "No clients linked yet", or "—" unclaimed RoDTEP for a client
  whose shipments could not be read). Add-client still looks the CLIENT up
  by email in user_profiles; that lookup is the feature, left as is.
- No company on the profile: each view says "Sign in and complete your
  company profile..." and makes no query (was a spinner or empty state).
Tests (written first, 14 of 16 shown failing, then passing):
src/components/views/company-lookup.test.tsx. npm run build clean; full
vitest 45 files / 1048 tests passing.
Clicked through in Chrome on a local stack (5532x, inbucket off, reverted;
VITE_SUPABASE_URL/ANON_KEY overridden, requests seen only to
127.0.0.1:55321 plus Google Fonts) as currency-check@example.test
(Meridian). The local DB volume was made by an older postgres image: the
current CLI image fails storage with a template1 collation mismatch, so the
stack was started with `-x storage-api,imgproxy` (none of these views use
storage). Happy path: IGST 4 bills ₹33.81 L, BRC per-currency totals, AA
and EPCG tables, CBAM 5 EU consignments in scope, CA Dashboard with one
temporarily inserted ca_relationships row showing the client. Failure path:
SELECT revoked from authenticated on igst_claims, brc_firc_records,
aa_licenses, epcg_licenses, ca_relationships, shipments -> every view (and
the EPCG tab) showed its error, no empty state, no spinner; then
ca_relationships re-granted with shipments still revoked -> CA error, no
summary bar. Grants restored and checked identical; the inserted row
deleted; views re-checked normal. The local account now has a local-only
password set via SQL (not recorded here). NOT clicked: the "no company"
state (unit-tested only).
Seen, NOT fixed (report only):
- CA "Add client" said "No ComplianceOS account found" for an existing
  local account (xss-eu-docs@example.test): the by-email user_profiles
  lookup likely cannot see another company's profile under RLS. Unchanged
  code; not investigated.
- Settings: /rest/v1/api_keys returns 400 and companies
  whatsapp_number/whatsapp_alerts returns 403 on the local stack.
- IGST/BRC/Licence save and delete still ignore write errors.

## Settings API keys removed; tracker writes report failures — LIVE (29 Sept 2026), merged at c723663, NOT pushed
FRONTEND LIVE 29 Sept (owner approved): c723663 via `vercel --prod` from a
CLEAN `git archive HEAD` export (+ .env.local, .vercel), deployment
compilance-64v9h7dvc-chandans-projects-8e0b4ca0.vercel.app. Export: npm ci,
build clean, full vitest 48 files / 1085 tests passing. www and apex both
serve index-DC1j0sot.js, byte-identical to the export's build (was
index-pr6zKjlA.js, 9ef2a82). live-state.mjs run after. Verified signed in
on production 29 Sept (owner signed in in an isolated Chrome context;
assistant read the pages): Settings shows two tabs (Profile & Markets,
Notifications), Notifications shows WhatsApp Alerts, NO api_keys request,
companies whatsapp_number/whatsapp_alerts 200. IGST 4 bills Rs 33.81 L,
BRC/FIRC 5 invoices, AA 2 licences, EPCG 1 licence all loaded. All 19
XHR/fetch requests 200, no console errors or warnings, no role="alert".
Failure paths NOT exercised on production (no writes made); unit-tested only.
Frontend only, branch fix/settings-apikeys-write-errors (2 commits):
- 2fd65fb Settings API keys section REMOVED (owner decision). Developer tab,
  fetchAPIKeys/createAPIKey/revokeAPIKey, sha256Hex, APIKeyInfo type gone.
  api_keys TABLE KEPT (no migration). Also fixed: the tab labels were out of
  order with the panels ("Notifications" opened the API keys panel).
  Tests: Settings.apikeys.test.tsx, 4 shown failing first.
- 3333987 IGSTTracker, BRCFIRCTracker, LicenseTracker (AA + EPCG): a failed
  save shows role="alert" in the form and keeps it open with its values; a
  failed delete shows role="alert" above the table and keeps the row.
  Tests: tracker-writes.test.tsx, 8 of 9 shown failing first (9th guards
  that a successful save still closes the form).
Limitation: only a returned error is caught. An update/delete that RLS
filters to zero rows returns no error from PostgREST and still looks like
success (no .select() row-count check). Not changed.

### recovery-digest — READ ONLY review, recommendation: DELETE (do not deploy)
What it does: for each company with whatsapp_number set AND
recovery_digest = true (column defaults TRUE; no UI toggle exists), totals
unclaimed/filing-ready RoDTEP from shipments, counts claims expiring in 90
days and rejected ones, and sends ONE WhatsApp text via Meta Graph API
v19.0 to companies.whatsapp_number. Dedup via whatsapp_alert_log
(alert_key recovery_digest:YYYY-MM). Emails nobody.
Triggers: nothing in the app calls it. Intended monthly pg_cron job
('0 4 1 * *', net.http_post with the service-role key from Vault) exists
only as a COMMENTED block in supabase/archive/20260906000001_...sql, never
scheduled. A signed-in user may also POST it for their own company (skips
dedup, no rate limit). config.toml verify_jwt = true.
Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY
(platform-provided); META_WHATSAPP_TOKEN + META_PHONE_NUMBER_ID (without
them it only console.logs "SANDBOX" but still writes the dedup row and
reports sent: true). Cron would also need pg_cron, pg_net and Vault secret
service_role_key.
Why not deploy: (1) ignores companies.whatsapp_alerts — a user who turned
WhatsApp off still gets it; opt-out flag defaults on with no switch;
"Reply STOP"/"HELP" have no handler. (2) Money disagrees with the app:
fixed FX table (USD 84, EUR 91, GBP 107, AED 23), shipment_value x stored
rodtep_rate, not the shared src/lib/rodtep.ts FOB/rate/notified-until
logic — it would send figures that differ from the Dashboard. (3) Meta
only allows business-initiated messages as approved TEMPLATES; a free-text
body will likely be rejected outside a 24h user-initiated window (not
tested). Fixing needs a consent toggle, a template, and the shared RoDTEP
calc — a feature, not a fix. Recommend deleting the function dir and its
config.toml block (git keeps history); owner to decide.

## Run 3c (29 Sept 2026): CA-link consent — LIVE (migration, razorpay-create-link v3, frontend)
Branch run3c-ca-consent (tests 431c4d8, migration d1e60b2, razorpay 3246c42,
UI 1ba8ffa), merged into recover-untracked-edge-functions at 5717f1e. NOT pushed.
Owner decisions: only client owner/admin accepts; 30-day cool-down after
reject/revoke; accepted CA sees all past data; in-app notice only (no email).
MIGRATION LIVE 29 Sept (owner approved): 20260929000002_ca_consent via
`supabase db push --linked` (the only pending one). ca_relationships is now
PRIVATE: no table grant for anon/authenticated, no policies. All access via
SECURITY DEFINER functions (search_path ''), EXECUTE to authenticated only:
request_ca_link, respond_ca_link, revoke_ca_link, remove_ca_link (returns
rows removed), list_ca_links, list_incoming_ca_links, ca_accepted_client_ids.
The 4 CA read policies (companies, shipments, invoices, invoice_line_items)
now use ca_accepted_client_ids() and are TO authenticated.
DEVIATION from docs/ca-consent-design.md (deliberate): the doc kept the
CA's direct SELECT and inserted a row only on an email match — an oracle
for "does this email have an account". Now every request stores a pending
row; one that reaches nobody (unknown email, own company, company already
requested, cool-down) has client_company_id NULL, grants nothing and looks
identical to the CA. The CA sees client_company_id only once accepted. A
declined/revoked link cannot be removed during its cool-down (removal
would erase the cool-down). Rate limit 20/day per CA company = sum of its
users' rate_limits rows (rate_limits.user_id FKs auth.users).
Verified read-only on production after push: 69 -> 68 policies (only
ca_can_manage_own_relationships dropped); md5 of the other 64 policies
identical (4625db0e...); md5 of grants on every other table identical
(6987b8b0...); ca_relationships grants NONE, 0 policies, 0 rows; 7
functions definer + search_path="" + authenticated yes / anon no;
`migration list --linked` all in sync; stamped in .live-state.json.
Local first: scripts/sql/check_ca_consent.sql (replaces
check_ca_relationships_contained.sql, deleted) failed before, ALL CHECKS
PASSED after; local policy/grant diff = exactly the intended changes.
Full two-company flow on the LOCAL stack in the browser (throwaway users
ca-flow-ca / ca-flow-client @example.test, local only): request by the
real email and by an unknown email -> identical "Awaiting approval" rows
and the same answer; client badge "1" on Settings, Accountant access
lists only the real request; Accept -> CA sees the client Active incl. a
200-day-old shipment; Revoke -> CA sees "Revoked, can remove after 29 Oct
2026" and REST reads of the client's shipments/companies/invoices return
[], direct ca_relationships -> 42501. No console errors.
FUNCTION LIVE 29 Sept (owner approved): razorpay-create-link v2 -> v3
(3246c42). Live v2 downloaded first (--use-api) = repo at c79cc69 exactly
(no drift). Change: default callback_url https://www.complianceos.co.in/
?payment=success (was app.complianceos.in, not our domain); any supplied
callback_url must be https on www/apex complianceos.co.in, no port, no
credentials, else 400 "Invalid callback_url" (supabase/functions/_shared/
callback-url.ts, tested in src/lib/razorpay-callback-url.test.ts). Deployed
with --use-api; verify_jwt still true; live-state.mjs --record function;
re-downloaded index.ts and _shared/callback-url.ts byte-identical to repo
(CRLF-normalised). NOT exercised live (needs a signed-in JWT). Vercel
previews and localhost now get 400 from checkout. company_id still in
notes (see docs/ca-consent-design.md; payment_attempts proposal not done).
Between the migration and the frontend release the old frontend's CA
Dashboard showed "Could not load your clients" (it read the table
directly; 0 links, no data at stake). Closed by the frontend release.
FRONTEND LIVE 29 Sept (owner approved): 16ac453 via `vercel --prod` from a
CLEAN `git archive HEAD` export (+ .env.local, .vercel), deployment
compilance-60yj9c2ti-chandans-projects-8e0b4ca0.vercel.app. Export: npm ci,
build clean, full vitest 52 files / 1144 tests passing; bundle has the
production project ref, no localhost. www and apex both serve
index-Dkmr2F61.js, sha256 ba9eea59... identical to the export's build (was
index-DQ1F3ftD.js). live-state.mjs run after.
Signed in on production as Meridian (owner signed in; isolated Chrome
context run3c-verify, READ ONLY, no request sent): CA Dashboard shows the
Request access form (no paused notice), "No clients linked yet", no
alert; Settings has the Accountant access tab ("No accountant has
access..."), no badge; list_ca_links and list_incoming_ca_links 200; no
console errors. The two-company accept/revoke flow was tested on the
LOCAL stack only (above) — not in production.
Not done / open: CA-side viewers still see Request access and Remove but
the functions refuse them (they get the alert); a request to an email
that reaches nobody stays "Awaiting approval" until the CA removes it;
payment_attempts (no company_id in Razorpay notes) not built;
TRUNCATE/REFERENCES/TRIGGER grants on other tables unchanged.

## SECURITY: CA linking — CONTAINED (Run 3b, 29 Sept 2026), consent flow NOT built
MIGRATION LIVE 29 Sept (owner approved): 20260929000001_ca_relationships_contain
via `supabase db push` (the only pending migration). SQL, in full:
  REVOKE INSERT, UPDATE ON TABLE public.ca_relationships FROM authenticated, anon;
Verified read-only after: anon and authenticated now hold DELETE,
REFERENCES, SELECT, TRIGGER, TRUNCATE (was also INSERT, UPDATE); md5 of
all 69 public policies identical before/after (dfe4c125...); `migration
list --linked` shows it local AND remote; stamped in .live-state.json.
Local stack first: scripts/sql/check_ca_relationships_contained.sql
failed before (authenticated can INSERT) and passed after (insert and
update refused as the signed-in user, 42501; CA still sees, reads
through and deletes its own link); local policy diff empty, grant diff =
the 4 revokes. Re-run it after any change to ca_relationships.
FRONTEND LIVE 29 Sept (owner approved): 79f3f31 via `vercel --prod` from a
CLEAN `git archive HEAD` export (+ .env.local, .vercel), deployment
compilance-li84tp0wo-chandans-projects-8e0b4ca0.vercel.app. Export: npm ci,
build clean, full vitest 49 files / 1104 tests passing. www and apex both
serve index-DQ1F3ftD.js, byte-identical to the export's build (was
index-oGE1Ux2z.js). live-state.mjs run after. CA Dashboard: the Add
client form is replaced by "Adding clients is paused" (a client will
approve each link); linked clients still listed with Remove (now
aria-label "Remove client"). Verified signed in on production as
Meridian (isolated Chrome context, read only): paused message shown, no
email field, no Add client button, no alert, no console errors.
Audit SQL for the OWNER (not run by the assistant with any key):
scripts/sql/audit_ca_relationships.sql lists every link with both
company names and added_at (the table has no created_at). Result:
owner ran it 29 Sept in the production SQL editor (project main,
PRODUCTION; runs as postgres, so RLS does not hide rows): 0 rows. No CA
link has ever existed in production; the hole was never used.
Still open: TRUNCATE/REFERENCES/TRIGGER remain granted to anon and
authenticated on every table (Supabase default; PostgREST cannot issue
them). The remove (✕) handler ignores errors and 0-row deletes. Consent
design proposed in chat (Run 3b), awaiting owner approval.

### Original finding (Run 3, 29 Sept 2026)
NOT FIXED. No policy changed. Read-only findings:
- Policy "ca_can_manage_own_relationships" on ca_relationships is FOR ALL
  with USING (ca_company_id = own company) and NO separate WITH CHECK, so
  a company can INSERT (or UPDATE) a row with ANY client_company_id. The
  client never consents and cannot see or delete the row.
- That row grants read access: companies ("ca_can_read_client_companies",
  on id), shipments ("ca_can_read_client_shipments", roles {public}),
  invoices ("invoices_ca_read"), invoice_line_items ("invoice_lines_ca_read").
- Today the only barrier is that company_ids are unguessable UUIDs.
  Security by obscurity.
Where a company_id IS exposed to someone other than the company (grep of
src and supabase/functions plus pg_policies on the local stack, 29 Sept):
- Every user of a company can read their own user_profiles.company_id
  (the app loads it as auth.profile.company_id). A FORMER team member
  (or a viewer) keeps that id and can sign up a new company and link it
  as "CA", which gives read access to the old employer's shipments and
  invoices. This is the realistic attack.
- A linked CA sees each client's company_id (ca_relationships,
  companies). Removing the CA does not help: the CA knows the id and can
  re-insert the link unilaterally.
- razorpay-create-link puts company_id in the payment-link notes (seen by
  Razorpay; whether a payer-facing page shows notes is NOT verified).
- razorpay-webhook logs company ids (Supabase logs only).
NOT exposed (checked): no URL/route/query-string carries it (no router
paths with ids), no storage paths (no storage calls in src or
functions), no export/print/CSV output prints it, no edge function
returns it, every public table has RLS enabled, and no other SELECT
policy reads across companies.
Consequence for CA "Add client": it fails ("No ComplianceOS account
found") because RLS hides other companies' user_profiles. Reproduced on
the local stack 29 Sept (as currency-check, the client's profile row
returns 0 rows; own row 1). Owner decided NOT to add the by-email
SECURITY DEFINER lookup: it would hand any user a company_id for an
email and turn this into a one-step read of any exporter's data. Next:
a consent flow (pending link the client must accept before any read
policy applies; client can revoke), and a WITH CHECK on ca_relationships
that allows only pending inserts. Add-client stays broken (fails safe)
until then.

## Run 3 (29 Sept 2026): shipment link, 0-row writes, recovery-digest deleted — LIVE
Branch run3-shipment-link-ca-lookup, merged into
recover-untracked-edge-functions. Frontend only; no migration.
FRONTEND LIVE 29 Sept (owner approved): 79fcf5f via `vercel --prod` from a
CLEAN `git archive HEAD` export (+ .env.local, .vercel), deployment
compilance-586i4k2gh-chandans-projects-8e0b4ca0.vercel.app. Export: npm ci,
build clean, full vitest 49 files / 1102 tests passing. www and apex both
serve index-oGE1Ux2z.js, byte-identical to the export's build (was
index-DC1j0sot.js, c723663). live-state.mjs run after: 0 files changed,
functions 0 unknown / 0 stale. Verified signed in on production (owner
signed in, isolated Chrome context; assistant only read): IGST 4 claims,
BRC/FIRC 5 records, AA & EPCG loaded; both pickers list Meridian's 8
shipments; editing an IGST claim preselects its linked shipment (closed
with Cancel, nothing saved). No role="alert", no console errors. The
0-row paths were NOT exercised on production (unit-tested only). Not
pushed.
- ee090a6 IGST, BRC/FIRC, AA and EPCG update/delete chain .select('id')
  and treat 0 rows (RLS-filtered) as a failure with the existing
  role="alert" message. Inserts unchanged. 6 tests written first.
- f3d9f6b recovery-digest deleted (dir + config.toml block). Confirmed
  first with `supabase functions list` on production: 20 functions, no
  recovery-digest. The companies.recovery_digest column is left.
  LEGAL_FACTS.md (untracked, owner's file) still cites the function.
- d706686 IGST and BRC/FIRC forms: "Linked shipment" picker saves
  shipment_id; picking fills only EMPTY fields (IGST bill no, HS code,
  invoice value only from an INR shipment; BRC amount + currency
  together). 10 tests written first. Orphans, read-only on production:
  IGST 0 of 4 unlinked, BRC/FIRC 1 of 5. Owner: no backfill.
Branch gate: npm run build clean (index-oGE1Ux2z.js), full vitest
49 files / 1102 tests passing.
Local stack started 29 Sept with `-x storage-api,imgproxy` on 5432x
(Docker Desktop had to be started first).

## RoDTEP legal facts checked 28 Sept 2026 — UNCONFIRMED unless marked primary
- Scheme end: no extension past 30 Sept 2026 found. Notification 74/2025-26
  (31 Mar 2026) extended to 30 Sept 2026 "at rates and value caps as
  applicable on 31 March 2026" (secondary: taxguru.in/dgft/dgft-extends-
  existing-rodtep-rates-exports-sept-30-2026.html, citiindia.org Cir(030)/2026).
  Reports (Sept 2026) say Commerce is seeking a 5-year extension, under
  discussion with Expenditure (whalesbook.com). RODTEP_NOTIFIED_UNTIL unchanged.
  Re-check on/after 30 Sept.
- Scroll date: the e-scrip is created within 1 year of SCROLL generation; if
  not, Customs auto-creates one e-scrip per customs station, and credit
  reportedly does not lapse (secondary: business-standard.com chatroom
  "RoDTEP credit doesn't lapse after 1 year from scroll generation";
  taxguru.in RoDTEP manner-of-issue article). Primary ICEGATE advisory
  (old.icegate.gov.in/Download/Advisory_for_escrip_to_avail_Export_Incentive_
  schemes_RoDTEP_RoSCTL.pdf) did not resolve — not read.
- RATE TABLE (not changed, owner to decide): rodtep_rates (10,501 rows from
  scripts/data/rodtep_rates_extracted.json, 18 Mar 2026; no extraction script
  or source hash in the repo) is tagged "Notification No. 32 dated 30.09.2024
  (Appendix 4R, wef 10.10.2024); rates ch25+ halved per Notification No. 60
  dated 23.02.2026". PRIMARY (DGFT scan read 28 Sept:
  content.dgft.gov.in/.../Notification%2066%20English_0001-merged.pdf):
  Notification 66/2025-26 (23 Mar 2026) SUPERSEDES Notification 60 and its
  corrigendum, withdrawing the 50% restriction; its corrigendum (same date)
  restores the 22 Feb 2026 rates from 23 Mar to 31 Mar 2026. With 74/2025-26
  continuing 31 Mar rates, the halved Ch25+ table probably UNDERSTATES
  entitlement for exports outside 23 Feb-22 Mar 2026 (Meridian's Ch73 0.45%
  may be half the notified rate). Notification 60's own text (which chapters)
  was not read. The repo also disagrees with itself on 60's effective date
  (seed_regulatory_alerts "from 1 Apr 2026" vs rodtep-report "Feb 2026").

## RoDTEP rate table unhalved — DONE and LIVE (29 Sept 2026)
Supersedes "RATE TABLE (not changed, owner to decide)" above.
FRONTEND LIVE 29 Sept (owner ran it): 2713b82 via `vercel --prod` from a CLEAN
`git archive HEAD` export, aliased to www and apex. Live index-CTeCXOf7.js is
byte-identical to the local build of 2713b82 and has the new Notification 60
wording. Before it, live was index-DDCEQq1C.js (f8f532b); the only frontend
diff f8f532b..2713b82 is this fix. Not pushed; main not touched.
SHIPMENTS UPDATED 29 Sept (owner ran it in the SQL editor): Meridian's 6
shipments with a rate, 0.45 -> 0.9, guarded on hs 73043111 / exact / 0.45 /
outside the window. Verified read-only after: all 6 at 0.9; open Rs 1,62,792,
filing-ready Rs 1,35,028 across 3 (same rule as the app). No other company
had a cached rate (owner's SQL editor count). Do not repeat.
PRODUCTION WRITE DONE 29 Sept (owner approved, owner ran it in the SQL editor):
rodtep_rates upserted from scripts/data/rodtep_rates_extracted.json (same rows
as seed_rodtep.mjs --apply; never deletes). Verified read-only after with the
test login: 10,517 rows (was 10,501), every rate equal to the file. Do not
repeat. Shipments still hold their old cached 0.45 (step 2 below).
PRIMARY (DGFT scans read 29 Sept; PDFs of 60, its corrigendum and 4R are in docs/):
- 60/2025-26 (23 Feb 2026): "with immediate effect" every Appendix 4R AND 4RE
  rate limited to 50%, and 50% of value caps. Corrigendum 24 Feb: not for
  Ch 01-24. 66/2025-26 (23 Mar) supersedes both; its same-day corrigendum
  restores the 22 Feb rates from 23 MARCH (body said 23 Feb) to 31 Mar.
  74/2025-26 continues the 31 Mar rates to 30 Sept 2026.
- So the half rate applies to Ch 25+ let-export dates 23 Feb - 22 Mar 2026.
  These claims are still live (about 1 year to file).
- JUDGEMENT CALL, not a legal fact: Ch 01-24 treated as never halved,
  23 Feb included (the corrigendum is dated 24 Feb; read as correcting 60
  from the start).
- No extension past 30 Sept 2026 in DGFT's notification list (newest:
  36/2026-27, 15 Sept). RODTEP_NOTIFIED_UNTIL unchanged. Re-check 1 Oct.
  DONE 1 Oct (Run 1 below): 41/2026-27 continues it to 31 Dec 2026.
- 39/2024-25, 10/2025-26 and 15/2026-27 change NO rate of a line already in
  the 10.10.2024 appendix (checked line by line); they only add and omit lines.
Table: rebuilt from docs/Appendix+4R+wef+10th+October+2024.pdf (sha256
fc9c27c9..., byte-identical to DGFT's download on 29 Sept) by
scripts/extract_rodtep_4r.py -> scripts/data/rodtep_rates_extracted.json,
10,517 rows (entries 1..10,642; 27 NIL and 98 rupees-per-unit lines left out,
as before, listed in scripts/data/rodtep_rates_source.json). Checked against
the old table (kept as scripts/data/rodtep_rates_halved_20260318.json): Ch 25+
exactly x2, Ch 01-24 equal, except 4 rows the old extraction had x10 wrong
(73051919, 73142090, 74071090, 74151000); 16 codes it dropped are added.
Meridian's 73043111: 0.45% -> 0.9%.
Code: applicableRodtepRate (src/lib/rodtep.ts) dates a scheduled rate. Used
where a rate meets a date: fetchRodtepRateDetailed(hs, date) (add-shipment
insert, backfill), the shipping bill import planner, rodtepForLines. The 0.5%
placeholder is never halved. Calculator, FTA view and report quote the
scheduled rate plus NOTIF60_NOTE. Let-export date = shipments.date (NOT NULL;
from the import's sb_date/shipping bill date/date/leo date column, or the
add-shipment form's date). Missing or unreadable date -> scheduled rate,
never the half rate. Copy fixed: report, calculator, FTA note, claim CSV
header, api.ts fallback alert, seed_regulatory_alerts.mjs (was "from 1 Apr
2026"), compliance-ai prompt, seed_demo_meridian.sql (0.9).
Tests written first, shown failing (19), then passing: rodtep.test.ts,
rodtep-rates-data.test.ts (provenance, x2 cross-check, Meridian open
Rs 1,62,792 / filing-ready Rs 1,35,028 across 3), shipment-lines, sb-import
(fixture moved to 15 Apr, outside the window), report wording + 3 goldens
(only the Notification 60 lines changed). 1056 tests / 45 files, build pass.
Production, read-only with the test login (29 Sept): rodtep_rates 10,501 rows,
equal to the old JSON. Upsert would change 8,910, add 16, remove 0. Meridian:
8 shipments, 6 with a rate, all 0.45 exact = old table, dated 28 Apr - 9 Sep
2026, none in the window; all 6 -> 0.9. Other companies not visible (RLS).
Nothing records whether shipments.rodtep_rate was typed by hand
(rodtep_match_type is exact/prefix/default; no app path writes a typed rate).
RELEASE ORDER: rates first, then frontend. The frontend against the halved
table would halve window rows twice and call halved rates unhalved.
Releases (owner approved all 29 Sept; 5 still to run):
1. DONE 29 Sept (see top of this section).
2. DONE 29 Sept (see top of this section).
3. DONE 29 Sept (see top of this section).
4. DONE 29 Sept (owner approved): compliance-ai deployed from the repo at
   1fd2c20 (live v4 -> v5, verify_jwt still true). Before, the live source
   differed from the repo by the one RoDTEP prompt line only; downloaded
   after, byte-identical to the repo. Ledger stamped. The prompt still says
   "continued to 30.09.2026" -- revisit with the 1 Oct DGFT re-check.
   DONE 1 Oct (Run 1 below): v6 cites 41/2026-27.
5. CLOSED, NOT RUN (owner decision, 6 Oct): checked read-only 29 Sept with
   a signed-in session -- none of the script's 15 external_ids exist in
   production regulatory_changes (506 rows, all scraper rows keyed by source
   URL); no row says "from 1 Apr 2026" or cites Notification 60. The claim
   above was wrong: there is nothing to correct. Re-running the script would
   INSERT 15 rows of March 2026 curated content, most of it stale (CBAM Q1
   2026 report, "India-UK FTA final round"...). Do not run it without
   reviewing every row. It also takes the service-role key as an argv.
Follow-ups, not done: lines added by 39/2024-25 (38), 10/2025-26 (167) and
15/2026-27 (142, from 1 May 2026) are not in the table (prefix/default);
lines they omit are still in it. Value caps not modelled (1,578 capped lines;
needs a column). NIL lines can pick up a sibling's rate by 6-digit prefix
(e.g. 21069020). Appendix 4RE (AA/EOU/SEZ) not in the table.

## Run 6 (30 Sept 2026): RoDTEP added/omitted lines + NIL lines — LIVE (migration, rates, frontend)
Merged: 5d8efdc fast-forwarded onto recover-untracked-edge-functions (not pushed).
Owner's read-only prod check (30 Sept, before 3a): 10,517 rows equal to
rodtep_rates_extracted.json; to match the file: add 382 (27 NIL, 355 dated),
valid_until 124, rate 0, 0 rows not in the file. scripts/sql/
run6_shipments_touched.sql (all companies, read-only): 0 rows = no shipment
anywhere has a cached rate on a touched code or sub-heading.
3a MIGRATION LIVE 30 Sept (owner ran it in the SQL editor):
20260930000001_rodtep_rates_validity. Verified read-only after: 2 validity
columns, 2 constraints, 10,517 rows. Do not repeat.
3b RATES LIVE 30 Sept (owner ran scripts/sql/run6_rodtep_rates.sql in the SQL
editor; its own count check passed and it committed). Verified read-only
after: 10,899 rows, 125 valid_until, 355 valid_from, 27 at 0; 21069020 = 0;
21069050 valid_until 2026-04-30; 73043111 = 0.9 open-ended. Do not repeat.
3c FRONTEND LIVE 30 Sept (owner approved): 13f417d via `vercel --prod` from a
CLEAN `git archive HEAD` export (+ .env.local, .vercel; npm ci, build, 1173
tests pass), deployment dpl_EyhQs2HRGj6SZZj97wcTS5osggbN. www and apex serve
index-CErE49ab.js, sha256 f7c63455...a67a810, byte-identical to the export
(was index-Dkmr2F61.js). live-state.mjs: 0 files changed since build, 0
unknown/stale functions. Signed in (owner, isolated context) as Meridian:
RoDTEP open Rs 1,62,792 (48,239 + 50,123 + 36,666 + 27,764; 73043111 0.9%
exact), filing-ready Rs 1.35 L (3), unchanged; calculator on 21069020 shows
NIL, row 21069020, "printed NIL in Appendix 4R", Rs 0 (was a 0.9% sibling by
prefix). Not pushed; main not touched.
Open: the calculator badge still reads "Exact match" (green) beside a NIL / Rs 0
result; the text is right, the badge colour could mislead. Not changed.
Branch run6-rodtep-additions-nil (off recover-untracked-edge-functions). Not
pushed. (Build session: the read-only check was blocked by the auto-mode
classifier; the owner ran it, see above.)
PRIMARY SOURCES (DGFT, downloaded 30 Sept; sha256 in scripts/data/rodtep_amendments.json):
- 39/2024-25 notice (docs/DGFT_Notification_39_2024-25.pdf, scan): 39 lines
  added, 13 deleted, 2 descriptions changed, w.e.f. 01.10.2024; its annexure
  (docs/Annexure to Notification No. 39.pdf, byte-identical to DGFT's today)
  dates the 4R changes that matter here w.e.f. 10.10.2024 (Annexure A).
- 10/2025-26 notice (scan, w.e.f. 01.05.2025) + annexure "updated list as on
  30.05.2025" (docs/DGFT_Annexure_10_2025-26.pdf). States no counts.
- 15/2026-27 notice (docs/DGFT_Notification_15_2026-27.pdf, 30.04.2026, w.e.f.
  01.05.2026): 142 added, 50 deleted; standalone annexure
  docs/DGFT_Annexure_15_2026-27.pdf is token-identical to its pages 2-15.
- 06/2026-27 (docs/DGFT_Notification_06_2026-27.pdf): description of 73181500
  corrected w.e.f. 15.12.2022. No rate change.
- DGFT list read 30 Sept: newest notification 36/2026-27 (15 Sept, RCMC). NO
  RoDTEP extension past 30 Sept 2026 yet.
EXTRACTION: scripts/extract_rodtep_amendments.py -> rodtep_amendments.json and
rodtep_rates_rows.json (the seed set). New lines: 38 / 175 / 142. CORRECTION:
HANDOFF said 167 for 10/2025-26; 8 gold/platinum lines (7108/7110) on its
page 8 sit above a bottom-of-page "Annexure-B" label that PyMuPDF streams
first. Omitted: 13 / 62 / 50 (29333210 added by 10, omitted by 15). No
existing line's rate changes (checked by the script and a test).
OWNER DECISION (30 Sept): date-aware rows. rodtep_rates gains valid_from /
valid_until (migration 20260930000001). Omitted line: valid_until = day before
the omission. Added line: valid_from = effective date. Dated lookup outside
the window -> rate 0 -> not claimable. Undated (calculator, FTA, dashboard
estimate) -> window checked as of today, never halved.
NIL: the 27 NIL lines are stored at rate 0 and resolve exact (21069020 no
longer takes 21069011's 0.9 by prefix). Prefix fallback now skips rate-0 rows,
prefers current rows, and is ordered (it was `.limit(1)` with no order).
Code: resolveScheduledRate / datedRodtepRate / noRodtepRateReason in
src/lib/rodtep.ts; api.ts fetches the whole 6-digit sub-heading once and
throws on a query error (was: silent 0.5 default); batch callers use
fetchScheduledRodtepRate + datedRodtepRate; calculator shows NIL / the reason.
Tests first, shown failing (14 + 1 + 4, data file absent), then 1173 / 52 files passing; build pass.
ROWS THAT WOULD CHANGE (computed from files against the table as recorded on
29 Sept: 10,517 rows equal to rodtep_rates_extracted.json; NOT re-read today):
add 382 (27 NIL at 0, 355 with valid_from, 1 with both ends), set valid_until
on 124 existing (13 -> 2024-10-09, 62 -> 2025-04-30, 49 -> 2026-04-30), rate
changes 0. After: 10,899 rows. Meridian's 73043111 / 72071990: untouched.
RELEASES (as planned in the build session; all three done 30 Sept, see top):
1. RATES: owner runs `node scripts/rodtep_prod_check.mjs` (read-only) to confirm
   the counts above, then scripts/sql/run6_rodtep_rates.sql in the SQL editor
   (migration + 382 inserts + 124 guarded updates, one transaction, COMMIT
   only if the final counts match). Live frontend is unaffected by the new
   columns and already gets NIL right (exact 0). Transient: until step 2, the
   old prefix fallback could pick a NIL row (0%) for an unknown code in the
   sub-headings holding NIL lines (2106.90, 4101-4103, 4301, 8908.00).
2. FRONTEND: needs step 1 first (it selects valid_from; before the migration
   every lookup throws). git archive export + .env.local + .vercel, npm ci,
   build, vitest, `vercel --prod` from the export; verify hashes; live-state.mjs.
3. Shipments: none updated. Cached shipments.rodtep_rate on an omitted/added
   line are not re-dated by this change (backfill only fills NULLs).

## Run 1 (1 Oct 2026): RoDTEP continued to 31 Dec 2026 (Notification 41/2026-27) — LIVE (frontend, compliance-ai)
PRIMARY: DGFT notification list (dgft.gov.in/CP/?opt=notification), read raw
30 Sept night: row "41/2026-27 | Continuation of RoDTEP Scheme till December
31st 2026 | 30/09/2026" (uploaded 30/09/2026 20:28:04). PDF saved as
docs/DGFT_Notification_41_2026-27.pdf, sha256 55a55cdf2f29e8aae7bbd09571aede5b
23e626aa6298491fbe60e4376194065f. It is a scan: its OCR text layer garbles the
number and date, so both were read from the rendered page image (handwritten
"41" and "30th" in the typed template). Para 1: scheme "shall continue up to
31st December 2026" for DTA units, AA holders, SEZ units and EOUs. Para 2:
"The existing RoDTEP rates and value caps, as notified in Appendix 4R and
Appendix 4RE, as applicable on September 30, 2026, shall continue unchanged".
No new appendix, no rate change -> no rates job.
Same list, also 30/09/2026: 37/2026-27 (RELIEF timelines), 39 and 40/2026-27
(Minimum Import Price) -- checked, not RoDTEP. 38/2026-27 not found in the list.
NEXT DGFT RE-CHECK: 31 Dec 2026, EVENING (74/2025-26 and 41/2026-27 both
landed on the expiry day; 41 was uploaded 20:28).
Code c0783c1 (branch run1-rodtep-extension-41, fast-forwarded onto
recover-untracked-edge-functions; not pushed, main not touched):
RODTEP_NOTIFIED_UNTIL 2026-12-31; report Source line and NOTIF60_NOTE cite
41/2026-27; compliance-ai prompt "continued to 31.12.2026 by Notification No.
41/2026-27 (30.09.2026), rates and value caps as on 30.09.2026"; claim CSV
header "Rows past that date have no notified rate yet; DGFT may extend the
scheme, sometimes on or after the expiry date." (was "carry no claimable
entitlement" -- kept even though extended; the same wording problem returns
on 31 Dec). Tests first (8 failing), then 1177 pass / 52 files, build pass.
Copy sweep: no other "not claimable"/"no entitlement" tied to the expiry.
"Not covered: RoDTEP is notified only to ..." (NOT_COVERED_NOTE,
rodtep-claims.ts) left as is -- owner put it in Run 7. AA/SEZ/EOU: no copy
says those exports get 4R rates; the app has no 4RE rates and none were added.
FRONTEND LIVE 1 Oct (owner approved): c0783c1 via `vercel --prod` from a CLEAN
`git archive HEAD` export (+ .env.local, .vercel; npm ci, build, 1177 tests).
www and apex serve index-ChjJXM1R.js, sha256 3b349b13c619dc51c10fa474db2394de
8a84e8555612e664f375a9bdba97aec8, byte-identical (cmp) to the export build
(was index-CErE49ab.js). live-state.mjs: 0 changed since build.
DOUBLE DEPLOY (assistant error): `vercel --prod` ran twice from the same
c0783c1 export -- compilance-m10bkvhpx-... first, then compilance-ms0jxi6ix-...
about a minute later; ms0jxi6ix serves. The first run's captured output was
only the CLI's JSON next-step hints, and it was retried without checking.
RULE: run `vercel ls` before retrying any deploy.
@vercel/node TS2307 in the Vercel build log (api/cron/fetch-feeds.ts(4,52)):
pre-existing since 8bd61e7 (package not in package.json; `import type` is
erased, the cron runs -- regulatory_changes is scraped daily at 02:1x UTC).
Not fixed in this run.
COMPLIANCE-AI LIVE 1 Oct (owner approved): live v5 downloaded (--use-api;
needs --project-ref gakmevnkyjldhzmfyyzq, the workdir is not linked) differed
from the repo by the one RoDTEP prompt line only; deployed from the repo,
v5 -> v6, verify_jwt true; `live-state.mjs --record function compliance-ai`;
re-downloaded: identical to the repo. live-state: 0 unknown, 0 stale.
SIGNED IN 1 Oct (owner, isolated context) as Meridian: RoDTEP open Rs 1.63 L
across 4 (48,239 + 50,123 + 36,666 + 27,764 = 1,62,792), filing-ready
Rs 1.35 L (3), unchanged. Claim CSV header reads "# RoDTEP notified to
2026-12-31. Rows past that date have no notified rate yet; DGFT may extend the
scheme, sometimes on or after the expiry date."; TOTAL 1,35,028.
NOT DONE: read-only check for shipments created 1 Oct (or dated after
30 Sept) with rodtep_rate NULL -- the signed-in REST read was blocked by the
auto-mode classifier; owner to run the SQL in the editor (in the Run 1 report).
  DONE 1 Oct (owner ran it, all companies): 0 shipments created 1 Oct with a
  NULL rate. 1 row dated after 30 Sept: company a1512fd3-..., shipment
  4c37da04-..., date 2026-10-06, created 2026-09-15, hs 73043111, no shipping
  bill no -> NULL is by design (backfillRodtepRates skips rows without an SB
  no). Once an SB no is entered, the backfill should date it inside the window
  (before c0783c1 it was outside). Inferred from the code, not run.
Run 1b (1 Oct): claim CSV header commas. Opened in WPS (owner), the Rates
line and the new "notified to" line each split into two cells: header # lines
are written unquoted, so a comma starts a new cell (the Rates line has split
since earlier releases; the notified-to line since c0783c1). Owner's call:
reword, not quote. 5a64bcc: "w.e.f. 10.10.2024; Ch 25+" and "DGFT may extend
the scheme (sometimes on or after the expiry date)." Test first (parseCSV:
each of the 5 header # lines is one cell with no comma; the # TOTAL footer
stays two cells on purpose), shown failing, then 1178 pass, build pass.
FRONTEND LIVE 1 Oct (owner approved): 5a64bcc via ONE `vercel --prod` from a
CLEAN export (+ .env.local, .vercel; npm ci, build, 1178 tests); vercel ls
shows one new deployment, compilance-pckn2dxol-... (serves). www and apex
serve index-DUnpCyG6.js, sha256 941dc144aa9670eb4a820f4f7cfa47409b1bdcd216d8af
748d45a49a823735f0, byte-identical (cmp) to the export (was index-ChjJXM1R.js).
live-state.mjs: 0 changed since build, 0 unknown, 0 stale. compliance-ai not
touched (v6). Signed in (owner, isolated context) as Meridian: open Rs 1.63 L
across 4 (1,62,792), filing-ready Rs 1.35 L (3); claim CSV captured, the 5
header lines are one cell each, TOTAL 1,35,028.
FINDING -> Run 7: the "# Exporter:" line embeds profile name/IEC/GSTIN/port;
a value with a comma (e.g. "Acme Exports, Pvt Ltd") would split it. Fix: quote
that line only when a value contains a comma. Not this run.

## Run 7 (1 Oct 2026): per-unit lines, NIL badge, wording, exporter CSV line, rodtep_rates grants — LIVE (migration 1 Oct, frontend 6 Oct)
Branch run7-rodtep-fixes, fast-forwarded onto recover-untracked-edge-functions
at d24315d (78576b0, 14785e4, d24315d). Not pushed; main not touched.
- 78576b0: the 98 rupees-per-unit lines (specificRate in
  scripts/data/rodtep_rates_source.json; RODTEP_PER_UNIT_CODES in rodtep.ts,
  a test keeps them equal) resolve exact, rate 0, perUnit, reason "rate not in
  table (per-unit)". Before: 85044030/85171300/85171400/85177910 took 0.7% from
  a sibling; the 94 wood lines (4401-4407) took the 0.5% placeholder.
  matchType unchanged (shipments_rodtep_match_type_check allows only
  exact|prefix|default). Calculator: rodtepResultView -> NIL "NIL (not
  eligible)", per-unit "Per-unit rate (not in table)", out-of-window "No rate on
  this date", all muted grey, no "x rate%" line. NOT_COVERED_NOTE and the
  rodtepEntitlement note: "no notified rate after <date> (DGFT may extend the
  scheme)". "# Exporter:" CSV line via esc(): quoted only if a value has a
  comma/quote/newline. Tests first: 14 failing, then 1192 pass / 53 files; build pass.
- 14785e4: @vercel/node 16.0.2 devDependency (exact; 17.0.0 was <1 day old),
  TS2307 gone; cron comment now "daily at 02:00 UTC". Adds a dev-only audit
  finding (@vercel/static-config -> ajv ReDoS).
- d24315d: migration 20261001000001_rodtep_rates_read_only (REVOKE INSERT,
  UPDATE, DELETE, TRUNCATE FROM anon, authenticated). Only writer is
  seed_rodtep.mjs (service_role). Local stack: TRUNCATE as authenticated
  succeeded before, all four writes denied after; authenticated SELECT and
  REST GET 200; anon GET [] (no policy, unchanged); service_role upsert 200.
  Check: scripts/sql/check_rodtep_rates_grants.sql.
MIGRATION LIVE 1 Oct (owner ran the REVOKE alone in the SQL editor, main
PRODUCTION; "Success. No rows returned"). A first attempt ran only the check:
grants were still ALL, no PUBLIC grantee. Verified read-only after:
relacl {postgres=arwdDxtm,anon=rxtm,authenticated=rxtm,service_role=arwdDxtm}
(all /postgres). MAINTAIN, REFERENCES, TRIGGER left granted (not reachable via
PostgREST; revoke only if the owner asks). Run via the editor, so prod's
supabase_migrations has no row for 20261001000001 (as with 20260930000001):
`db push` would try to re-apply both. Do not repeat.
FRONTEND LIVE 6 Oct (owner approved 1 Oct; HEAD and prod re-checked first,
unchanged): 3812163 via ONE `vercel --prod` from a CLEAN `git archive HEAD`
export (+ .env.local, .vercel; npm ci, build, 1192 tests). vercel ls: one new
deployment, compilance-di3724xi6-... (dpl_6oAHewzzhcXbUYngAu62o8cNAJyv). www and
apex serve index-B1IBigQT.js, sha256 c6cded64f64b95f44fcb298ad7a2ea72c5878f7c2b
4777f188a5ebb5c6fb956c, byte-identical (cmp) to the export (was
index-DUnpCyG6.js). No TS2307 in the Vercel build log. live-state.mjs: 0 changed
since build, 0 unknown, 0 stale. compliance-ai not touched (v6).
SIGNED IN 6 Oct (owner, isolated context) as Meridian: open Rs 1.63 L across 4
(48,239 + 50,123 + 36,666 + 27,764 = 1,62,792), filing-ready Rs 1.35 L (3),
unchanged. Calculator 21069020: badge "NIL (not eligible)" grey
rgb(226,232,240) (green is rgb(220,252,231)), rate NIL, Rs 0, no "x %" line.
85044030: "Per-unit rate (not in table)", rate "Per-unit", Rs 0, no % rate
(was 0.7% by prefix). Claim CSV (blob captured): the 5 header # lines are one
cell each incl. "# Exporter:"; TOTAL footer two cells by design.
DEFECTS FOUND (-> Run 7b): the NIL/per-unit badge tooltip (title) still says
"8-digit HS code found in Appendix 4R. Filing-ready." (MatchBadge takes the
hint from MATCH_META); the result card background stays green; the
Notification 60 note ("50% of this rate") shows for a no-rate line.
Part B (GSP) and Part C (caps/4RE scope): see the Run 7 report; no code.

## Run 7b (6 Oct 2026): GSP flags (EU/US/UK) + RoDTEP no-rate fixes — LIVE (data and frontend, 6 Oct)
Branch run7b-gsp-flags fast-forwarded onto recover-untracked-edge-functions
(855a73d, 9437ba2). Not pushed; main not touched. Owner approved the GSP
proposal with conditions (6 Oct).
PRIMARY SOURCES (read 6 Oct; legal text, not summaries):
- Reg (EU) 2025/1909 of 24.9.2025, OJ L 2025/1909 (25.9.2025), read from
  EUR-Lex HTML via Firecrawl (EUR-Lex blocks curl/WebFetch). Annex, India:
  S-5, S-6a, S-7a, S-7b, S-11a, S-13, S-14, S-15a, S-15b, S-16, S-17a, S-17b.
  Art 2: "from 1 January 2026 until 31 December 2028, or, if Regulation (EU)
  No 978/2012 expires before 31 December 2028, until the date of expiry".
  Access2Markets (1 Dec 2025) lists the same 12. NOTE: the owner's condition
  said to cite Access2Markets because the OJ annex was unread; it has now been
  read, so the code cites the regulation itself.
- Reg 978/2012 Annex V (EUR-Lex consolidated 28.11.2023): section chapters.
  S-15a = 7202 + Ch 73 only; other Ch 72 goods are not GSP products.
- New EU GSP regulation (OJ 22 June 2026) applies from 1 Jan 2027: India's
  status under it UNCONFIRMED (app says so).
- US: Proclamation 9902 of 31.5.2019, 84 FR 26323 (5.6.2019), "effective June
  5, 2019"; CBP GSP page (modified 6 Aug 2026): expired 31 Dec 2020, pending renewal.
- UK: GOV.UK DCTS India graduation (4 Sept 2026): "The UK-India FTA entered
  into force on 15 July 2026", DCTS exit 15 July 2028; DCTS goods graduation
  notice (30 Sept 2025) chapters 11, 15, 28, 29, 42, 50-58, 62, 63, 68, 71, 73
  (not modelled in code).
- EU-India FTA: concluded 27 Jan 2026; proposed to Council 11 Sept 2026; not in force.
CODE: src/lib/gsp.ts euGspStatusForIndia; EU Compliance shows EU shipments'
GSP status (7304 -> "Suspended (S-15a)"), flags the GSP/REX forms, drops the
7.5% saving and disables generation for suspended/not-covered codes. fta.ts
US/UK/EU notes. UK preferentialTariff kept FALSE on purpose (api.ts would
apply a generic "MFN - 3.5" estimate, not a CETA rate). RoDTEP: report takes
noRate (prints NIL / Per-unit + reason, no %, no Notification 60 flag);
badge tooltip = reason; card not green; Notification 60 note hidden when no
rate. Tests first (9 + 2 files failing), then 1212 pass / 56 files; build pass.
Deal-pack goldens: EU/US note text only.
DATA LIVE 6 Oct (owner ran STEP 2 in the SQL editor; committed). Before
(read-only, owner): US "GSP restored partially..."; EU "Negotiations
ongoing...", Round 7+; UK "India-UK FTA", Active, effective 2025-07-24 (the
SIGNING date), Round 14+, preferential_tariff TRUE (so prod showed the
generic MFN - 3.5 "saving" for UK), updated 2026-09-16. Owner chose to set
it false (no invented UK savings). After (read-only): US/UK/EU new notes,
updated_at 2026-10-06 05:07:48.335455+00; UK "India-UK CETA", 2026-07-15,
round NULL, preferential_tariff false; EU round "Concluded, not in force";
Australia/Japan/UAE unchanged (2026-02-11; all still preferential_tariff
true -> MFN - 3.5 estimate, finding). Do not repeat.
FRONTEND LIVE 6 Oct (owner approved): 4e3b948 via ONE `vercel --prod` from a
CLEAN `git archive HEAD` export (+ .env.local, .vercel; npm ci, build, 1212
tests). vercel ls: one new deployment, compilance-nzwxsmjyt-...
(dpl_FDiU2jca8qaw3dq51TKXnGLUjUfy). www and apex serve index-CuOh-8u5.js,
sha256 fd9748f6de25ec9286456281ffda8135c02e472db801770745a3c4b9fc1f51c8,
byte-identical (cmp) to the export (was index-B1IBigQT.js). live-state.mjs:
0 changed, 0 unknown, 0 stale. compliance-ai not touched (v6).
SIGNED IN 6 Oct (owner, isolated context) as Meridian: EU Compliance lists 5 EU
shipments (MTA/EU/2603, 2607, 2611, 2620, 2624; HS 73043111), each
"Suspended (S-15a)"; GSP form with 7304.41: no "7.5% MFN" text, badge "GSP
suspended for this HS", S-15a alert, Generate disabled. Calculator 21069020:
badge "NIL (not eligible)" grey, tooltip = the NIL reason, card text slate
rgb(30,41,59); Download Report (window.open captured): rate "NIL", "NO RODTEP
RATE — NOTHING TO FILE", no "%" anywhere.
Cosmetic: the GSP saving line reads "No GSP saving: ... no GSP saving."
RELEASE PLAN as built: (1) DATA: fta_agreements rows override fta.ts at runtime;
scripts/sql/run7b_fta_agreements.sql (STEP 1 read-only SELECT, STEP 2 guarded
3-row update, tested locally incl. rollback). (2) FRONTEND.
FINDINGS: fta_agreements is also GRANT ALL to anon/authenticated (same as
rodtep_rates was); the "MFN - 3.5" preferential estimate in api.ts is not a
real rate for any FTA; the GSP form's 7.5% MFN saving is still a fixed
guess for non-suspended codes.

## Run 8 (6 Oct 2026): no invented savings, UK DCTS goods graduation, REX source — FRONTEND LIVE; DATA PENDING (owner)
Branch run8-no-invented-savings (6130638) fast-forwarded onto
recover-untracked-edge-functions. Not pushed; main not touched.
PRIMARY SOURCES (read 6 Oct 2026):
- GOV.UK "Developing Countries Trading Scheme (DCTS): goods graduation from
  1 January 2026 to 31 December 2028" (first published 30 Sept 2025): "The
  Standard Preferences tariff rate will be suspended on these Standard
  Preferences imports from 12.01am on 1 January 2026 until 11.59pm on
  31 December 2028." S3.1 India: Ch 11, 15, 28, 29, 42, 50-58, 62, 63, 68, 71,
  73 (19). Basis: reg 18(1) + Sch 3, SI 2023/561. (A search-engine excerpt
  of the page drops 15, 28, 71: read the page itself.)
- REX EUR 6,000: Commission Implementing Reg (EU) 2015/2447, OJ L 343,
  29.12.2015, Art 78(1): "The GSP scheme shall apply ... (a) ... exported by
  a registered exporter; (b) in cases of any consignment ... exported by any
  exporter, where the total value of the originating products consigned does
  not exceed EUR 6 000." (Art 92 is the general statement-on-origin article,
  not the threshold.) Read from the OJ text as published; the EUR-Lex
  consolidated version of 1.7.2026 would not render (curl or Firecrawl), so
  later amendments to Art 78 are UNCONFIRMED. Also UNCONFIRMED: the rule
  under the new GSP regulation from 1 Jan 2027.
- Official tariff tools (URLs checked 6 Oct): Access2Markets, UK Trade
  Tariff, USITC HTS, UAE Ministry of Economy CEPA dashboard
  (moet.gov.ae/en/cepa_india), Japan Customs tariff, ABF current tariff;
  fallback ICEGATE.
CODE: src/lib/fta-savings.ts dutySaving(): a saving is computed only from a
loaded hs_tariff_rates row; otherwise savings/preferential_rate are null
and check_note = "Saving depends on the HS line — check <tool>: <url>".
Removed: "MFN - 3.5" in api.ts fetchFTASavings, fetchBatchFTASavings and the
gate check, and in deal-pack.ts; the fixed 7.5% saving in the EU GSP form
and the GSP statement document (mfnRate/gspRate now null -> no rate, no
saving box). gsp.ts ukDctsStatusForIndia + schemeNoteFor: gate check
(fta_eligibility.scheme_note) and Trade Deals rows flag EU GSP / UK DCTS per
HS code, CETA named alongside. UK_TRADE_NOTE names the graduation. GSP
saving line: "No GSP saving: MFN duty applies to this HS code (see below)."
Tests first (2 new files failing: 1 import error + 4 UI; later a UK-note
test failing), then 1235 pass / 58 files; build pass. Deal-pack golden
uae-textiles-checked.html edited by hand (it printed 1.5% and Rs 43,750 from
MFN - 3.5); GSP statement goldens unchanged byte-for-byte.
DATA LIVE 6 Oct (owner ran scripts/sql/run8_fta_agreements.sql in the SQL
editor): STEP 3 re-SELECT shows only the UK row changed (updated_at
2026-10-06 09:49:31 UTC, notes now name the 19 DCTS-graduated chapters);
US/EU keep their Run 7b 05:07:48 stamp, Australia/Japan/UAE unchanged since
11 Feb. Do not repeat. No migration. Verified in the app after (owner's
session, signed in as Meridian, index-CdSRgown.js): Trade Deals UK card shows
"...except in 19 chapters graduated...".
FRONTEND LIVE 6 Oct: 6130638 via ONE `vercel --prod` from a CLEAN
`git archive HEAD` export (+ .env.local, .vercel; npm ci, build, 1235 tests).
vercel ls before: newest nzwxsmjyt (Run 7b); after: one new,
compilance-lvnb3qrdd-... (dpl_BbDHHikgfvTmLxU4MMCW7iCp23hL). www and apex
serve index-CdSRgown.js, sha256
a8c502ee4416cc073319d72250f206abaf6cc755b552328b12104007266e2699,
byte-identical (cmp) to the export (was index-CuOh-8u5.js). live-state.mjs:
0 changed, 0 unknown, 0 stale (1 untracked: supabase/.branches/, pre-existing).
SIGNED IN 6 Oct (headless Chromium, script read the login file itself;
read-only, nothing generated or saved) as Meridian (markets EU, UK, US):
Trade Deals rows EU/UK/US each show "Saving depends on the HS line — check
<tool>: <url>", no "saved per shipment", no "Preferential n%". EU
Compliance GSP form: 6109.10 -> the Access2Markets line, no "7.5%", no
"Duty saving: INR"; 7304.41 -> "No GSP saving: MFN duty applies to this HS
code (see below)."; REX text cites Art 78(1). Not covered: UAE/Japan/
Australia rows (not Meridian markets; changing markets is a write).
FINDINGS — % or Rs still computed from a constant, not data:
1. INDICATIVE_MFN_RATES (fta-savings.ts; EU 7.5, UK 6, US/UAE/Aus 5, Japan 4,
   default 5) -> mfn_duty -> Trade Deals "Net duty after FTA + RoDTEP"
   (live: Rs 1,80,000 on Rs 10L for EU+UK+US). A duty figure, not a saving.
2. RoDTEP 0.5% default (rodtep.ts RODTEP_DEFAULT_RATE; FTASchemes.tsx sets
   0.5 when no HS or on error) -> "RoDTEP rebate (0.5% of FOB) Rs 5,000"
   shown live with no HS code selected.
3. App.tsx TURNOVER_MIDPOINTS (turnover band midpoint) x RoDTEP rate ->
   Dashboard "RoDTEP refund est." Rs.
4. fta_compliance_details.ts mfnRate constants: exported, no consumer.
5. hs_tariff_rates in production: row count and provenance UNCONFIRMED;
   any loaded row now produces a shown saving.

## Run 9 (6 Oct 2026): grants audit, EU 'No FTA', jspdf/dompurify, login-file script removed — LIVE
GRANTS (migration 20261006000001_revoke_truncate_and_unused_writes, run by
the owner in the SQL editor 6 Oct, then `migration repair --status applied`;
migration list 12 = 12; recorded in .live-state.json). Before: anon and
authenticated held ALL (incl. TRUNCATE, which ignores RLS) on almost every
public table. After (owner's production audit, scripts/sql/run9_grants_audit.sql):
no TRUNCATE for either role; anon writes only INSERT on cbam_leads (public
CBAM checker); authenticated writes only where a policy permits the command.
Revoked from authenticated: all writes on the 10 reference tables
(certifications, countries, export_schemes, fta_agreements, hs_codes,
hs_tariff_rates, product_categories, regulatory_changes, sanctions_*), on
cbam_leads and user_profiles; INSERT/DELETE on companies; UPDATE/DELETE on
audit_log; DELETE on user_settings. companies UPDATE deliberately untouched:
production grants it PER COLUMN (22 columns); a table-level REVOKE UPDATE
would drop those and break profile save (owner confirmed after the
migration: information_schema.column_privileges = 22). api_keys keeps writes (it has an ALL
policy; no code uses it). Verified locally first: new
src/lib/grants.integration.test.ts (every app write path + "permission
denied" for revoked writes; its 3 privilege tests fail on the old grants),
39/39 integration tests, and a local click-through (signup, onboarding,
shipment create, IGST/BRC/AA/EPCG create+edit+delete, Masters buyer) all 2xx.
Edge functions write with the service role key: unaffected.
EU (data + code): owner ran scripts/sql/run9_fta_agreements_eu.sql 6 Oct;
STEP 3 shows only EU changed (status 'No FTA', round still 'Concluded, not
in force', updated_at 2026-10-06 10:38:03 UTC). Do not repeat. src/data/fta.ts
EU status 'No FTA' (+ fta.run9.test.ts). Consequence: no "under negotiation"
alert or risk factor for EU (EU risk -5); EU deal-pack golden edited by hand
(gray "No FTA" pill, Trade Agreement risk row gone, score 86 -> 81).
DEPS: jspdf 4.2.1 (dompurify 3.4.16, fflate 0.8.3), ws 8.22.0;
`npm audit --omit=dev` 0 vulnerabilities. Our jspdf use (text/rect,
output('blob'), save()) never reached the advisories' paths (.html() ->
DOMPurify, FreeText annotations, *newwindow outputs). Both PDFs compared
before/after: byte-identical except /Producer (jsPDF 4.2.x). Dev-only
advisories needing --force left alone.
scripts/rodtep_prod_check.mjs DELETED (read the hands-off login file; Run 6
one-off). Its mention in the Run 6 RELEASES list is history.
FRONTEND LIVE 6 Oct: f173ece via ONE `vercel --prod` from a CLEAN
`git archive HEAD` export (+ .env.local, .vercel; npm ci, build, 1238 tests).
vercel ls before: newest lvnb3qrdd (Run 8); after: one new,
compilance-f2xh23qvp-... (dpl_H9YshscLPpiRTzuDVJ22LzPTb9FY). www and apex
serve index-CnDx8JkC.js, sha256
c0a155f8d02ba7f294dc381321bc339bec255cb6f38755266eb191915cd47dab,
byte-identical (cmp) to the export (was index-CdSRgown.js). live-state.mjs:
0 changed, 0 unknown, 0 stale (1 untracked: supabase/.branches/, pre-existing).
SIGNED IN 6 Oct (owner signed in by hand in an isolated chrome-devtools
context; no file read): Trade Deals EU card shows "India-EU FTA | No FTA" with
the unchanged notes; My Checklist -> Generate Doc Pack produced a 2-page,
41 KB PDF (%PDF-1.3 ... %%EOF, Producer jsPDF 4.2.1).

## Run 10 (8-9 Oct 2026): realisation deadline per FEMA 2026 as amended; BRC overdue computed only; problem selector after onboarding only — LIVE
Spec for all UI/UX work from here: UX-SPEC.md (pipeline, roles, owner rules).
WHY: src/lib/brc.ts gave exports from 1 Oct 2026 15 months (18 INR), the
pre-amendment text. FEMA 23(R)/(1)/2026-RB (22 Sept, gazetted 24 Sept, in
force 1 Oct) substitutes 9 months (12 if invoiced/settled in INR), from
shipment date for goods. Verified on rbi.org.in (Id=13277 footnotes 2-4).
RULES TABLE (brc.ts REALISATION_RULES, citation per row):
  <=13 Nov 2025 9m | 14 Nov 2025-4 Jun 2026 15m UNSETTLED (alt 9m) |
  5 Jun-30 Sep 2026 9m | >=1 Oct 2026 9m / INR 12m. No INR period before 1 Oct.
UNSETTLED WINDOW: FEMA 23(R)/(7)/2025-RB (9->15, gazetted 14 Nov 2025) and
FEMA 23(R)/(8)/2026-RB (15->9, 5 Jun 2026) have NO saving clause; RBI text is
silent. Owner's lawyer decides. Until then: both dates shown, "Confirm with
your AD bank", never "overdue" (even past both dates; first such 14 Feb 2027),
until ad_confirmed_due_date is set.
OWNER RULES: count from linked shipment date; label "from shipping bill" /
"from your entered ship date" / "estimated from invoice date". AD-confirmed
date overrides computed and extended. Reg 13: "overdue" first, advance/LC
warning only beyond one year past the (extended) due date.
MIGRATION 20261009000001 (owner ran `supabase db push`): shipments.date_source
('entered' default | 'shipping_bill', backfilled where shipping_bill_no is set,
sb-import writes it); brc_firc_records.ad_extended_due_date,
ad_confirmed_due_date. Any future screen that edits shipments.date by hand
must set date_source = 'entered'.
FRONTEND 6f4b41d LIVE 9 Oct (owner ran migration first, then ONE
`vercel --prod` from a clean export): index-dkT03cuD.js, byte-identical.
SIGNED IN 9 Oct: Realise-by column correct on all 5 Meridian records; found
25-26/088 still "Overdue" in the stored Status column -> fixed below.
FRONTEND 82c197d LIVE 9 Oct: BRC Status drops "Overdue" (rows saved as
'overdue' show/count/re-save as pending; DB values untouched until edited);
ProblemSelector no longer shown to returning users (was once per browser via
localStorage), only right after onboarding. First attempt ran from the wrong
folder and Vercel's build failed (not promoted); retry served
index-RgY7hSRS.js, byte-identical. SIGNED IN 9 Oct in a fresh isolated
context: dashboard with no problem screen; 088 shows Pending, Pending/Partial 3.
NOT MODELLED: services exports (labelled "estimated" though invoice date is
correct for services); overseas-warehouse date of sale. ProblemSelector change
has no automated test (App harness has no signed-in, onboarded user).
Also confirmed 8 Oct (DGFT PDF): RoDTEP continues to 31 Dec 2026, Notification
41/2026-27.

## Release A-1 (28 Oct 2026): header titles, dead top-bar controls, CBAM link - LIVE (28 Oct 2026)
Phase 1 plan 01-01 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims).
No migration, no edge function: frontend only.
FRONTEND LIVE 28 Oct (owner approved): HEAD ff02fd0 via `vercel --prod` from a
CLEAN `git archive HEAD` export (+ .env.local, .vercel), deployment
compilance-4wd14e5ek-chandans-projects-8e0b4ca0.vercel.app. Export: npm ci,
full vitest 62 files / 1315 tests passing, build clean. www and apex both serve
index-BAnIHJZW.js (1,022,568 bytes), byte-identical (cmp) to the export's build
(was index-RgY7hSRS.js). Not pushed. live-state.mjs not run yet (owner runs
`node scripts/live-state.mjs` to refresh LIVE_STATE.md).
FIX-05: TopBar TITLES is Record<ViewType, string>; the 7 missing titles added
  (EU Compliance, RoDTEP Recovery, IGST Refunds, BRC / FIRC, AA & EPCG,
  Contract Review, Plans). One h1 per page: the BRC, IGST and AA & EPCG
  trackers now render their own heading as h2 (visible duplicates wait for the
  Phase 2 PageHeader).
FIX-06: top bar loses the search box and the Add new, Filters and Notifications
  buttons (they did nothing). The avatar is now a button opening a menu with the
  signed-in email and Sign out (auth.signOut()); Escape or an outside click
  closes it; a second click while sign-out is pending is ignored.
FIX-09: Dashboard "Set up CBAM compliance" opens Risk Score (view risk), where
  CBAMReadiness lives, instead of Settings. Banner precedence unchanged.
COMMITS: 9eb8724 (TopBar, App, Dashboard + tests), 3d7e5e4 (tracker h2 + test).
TESTS (written first, shown failing, then green): src/components/TopBar.test.tsx
  (new, 39), src/components/views/Dashboard.test.tsx (4 CBAM cases added),
  src/components/views/tracker-writes.test.tsx (6 heading cases added).
GATES: npx tsc -b clean; npx vitest run 61 files / 1309 tests pass;
  VITE_ALLOW_NO_SUPABASE=true npm run build OK (same index-BAnIHJZW.js the clean
  export built and the live site serves); eslint on the 9 changed files: App.tsx 16,
  BRCFIRCTracker 1, IGSTTracker 1, LicenseTracker 1, all others 0 (= baseline).
VERIFIED signed in on production 28 Oct (owner signed in by hand; assistant read
  the pages via Chrome DevTools): all 18 sidebar views show exactly one h1 with a
  human title (Dashboard "Compliance Dashboard", My Checklist "My Compliance
  Checklist", Risk Score "Compliance Risk Analysis", Trade Deals "Trade Deals &
  Savings", Masters "Buyers, Products, Banks & Signatories", and so on); BRC,
  IGST and AA & EPCG tracker headings render as h2. The only control outside
  sidebar and main is the "Account menu" button; no search box, Add new,
  Filters or Notifications. Avatar menu shows the email and one Sign out item;
  Escape closes it. Sign out NOT clicked. No console errors or warnings.
NOT VERIFIED LIVE: FIX-09 CBAM CTA. Meridian's Dashboard shows the
  higher-precedence "ACTION NEEDED" alert banner, so "Set up CBAM compliance"
  does not render for that account; covered by the 4 CBAM cases in
  Dashboard.test.tsx only. The Plans view (not in the sidebar) was not visited.

## Release A-2 (28 Oct 2026): shared Banner, Settings save state, Checklist open items - LIVE (28 Oct 2026)
Phase 1 plan 01-02 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims).
No migration, no edge function: frontend only.
FRONTEND LIVE 28 Oct (owner approved): code HEAD ce4f281 (815f4a6 is a docs-only
commit on top) via `vercel --prod` from a CLEAN `git archive HEAD` export at
%TEMP%\cos-a2 (+ .env.local, .vercel), aliased to www.complianceos.co.in. The
deployment URL and the export's test count were not reported back, so they are
not recorded here. www and apex both serve index-C0ObwTRe.js, byte-identical
(cmp) to the export's build (was index-BAnIHJZW.js, Release A-1). Not pushed.
live-state.mjs not run yet (owner runs `node scripts/live-state.mjs` to refresh
LIVE_STATE.md).
FIX-13 (Settings says whether it saved):
  src/components/Banner.tsx (new) is the Invoices Banner moved out unchanged in
  look (role alert for errors, status for ok) plus an optional Retry button;
  exports Banner, BannerMessage and SaveState. Invoices imports it; its local
  copy is gone.
  App.tsx: persistProfile and persistSettings now return Promise<boolean>, true
  only when the write returns a changed row (error, or zero rows from an RLS
  no-op, is a failure). profileSaveState / settingsSaveState each carry a request
  sequence number taken at edit time and at Retry, so a slow older result can
  never overwrite a newer one. retryProfileSave / retrySettingsSave re-send the
  latest values. The 600 ms profile debounce is unchanged.
  Settings: company profile shows "Saving...", "Saved", or "Couldn't save your
  company details." with Retry; product and target markets show the same with
  "Couldn't save your product and markets."; notification save and Send Test
  results are on screen (the old toast hook never rendered a toast and is gone):
  "Notification preferences saved", "Couldn't save notification preferences.",
  "Test message sent to your WhatsApp.", "Test not sent." and, in sandbox,
  "Not sent: WhatsApp sending is not switched on yet." (nothing was delivered,
  so it is shown as a failure). Provider and database detail goes to
  console.error only; no env var or secret name is rendered.
FIX-01 (Checklist): opens on Open items (unticked) grouped by phase in
  ChecklistPhase order (immediate, one-time, pre-production, pre-shipment,
  per-shipment, annual, quarterly; any other phase under "Other", so no item is
  dropped), category subheadings inside each phase, items in generator order.
  "N open of M"; when all are ticked "All M items are done."; Open items / All
  items toggle. Mark All / Reset All act on that phase group's items of the
  category. The "immediate actions" text and the immediate-only filter are gone.
  PDF, copy and AI explain are untouched.
COMMITS: 32add55 (Banner, Invoices, App profile state, Settings profile state +
  tests), ce4f281 (settings state, notification results, Checklist + tests).
TESTS (written first, shown failing, then green): Settings.test.tsx (+12),
  Checklist.test.tsx (+8; "shows checked state" now selects All items first
  because ticked items are hidden in the default view), App.save-state.test.tsx
  (new, 8: saved only after a changed row, RLS no-op, DB error, Retry re-sends
  the same payload, stale result ignored, for both profile and product/markets).
  Failing-first: 7 failed of 26 before task 1, 15 failed of 51 before task 2.
GATES: npx tsc -b clean; npx vitest run 63 files / 1343 tests pass (was 62 /
  1315); VITE_ALLOW_NO_SUPABASE=true npm run build OK; eslint on the 8 changed
  files: App.tsx 16 (= baseline), Settings.tsx 0 (baseline 2, the two
  explicit-any catches are gone), all others 0.
KNOWN GAPS (not in this release): updateNotificationSettings (api.ts) does not
  check for a zero-row update, so an RLS no-op there would still say saved;
  tick persistence on the Checklist is FIX-24 (plans 01-03 done, 01-04 next);
  the "Saved" banner stays until the next edit; in the Open view a ticked item
  leaves the list at once (All items shows it).
VERIFIED signed in on production 28 Oct (owner signed in by hand; assistant read
  the pages via Chrome DevTools). My Checklist: h1 "My Compliance Checklist",
  "31 open of 35", phase headings (One-time, Pre-production, Pre-shipment,
  Per-shipment, Annual, Quarterly) under each market (18 phase groups across EU,
  US, UK), Open items / All items toggle; All items shows 105 checkbox rows,
  Open items back to 93; no "immediate actions" text. Settings > Profile &
  Markets: clicking the already-selected company size "Medium" (no change)
  showed "Saved"; turning United Arab Emirates on and then off each showed
  "Saved" under Product/markets, and the selection ended back at EU, US, UK.
  Notifications tab: Save Notification Settings with unchanged values showed
  "Notification preferences saved". No role=alert on screen, no secret or env
  name on screen, no console errors or warnings.
PRODUCTION DATA TOUCHED by the check: the Meridian company row was written 3
  times with net-zero change (size re-save, UAE on, UAE off) and the user's
  notification settings once with unchanged values.
NOT VERIFIED LIVE: Send Test (skipped, it could send a real WhatsApp message);
  the "Couldn't save" + Retry path (needs a failing write; unit-tested only);
  the Invoices banner roles (unit-tested only).
OWNER NEXT: `node scripts/live-state.mjs` to refresh LIVE_STATE.md. Then 01-04
  (FIX-24 tick persistence in the Checklist) is the next plan.

## Release A-4 (28 Oct 2026): checklist ticks saved and kept (FIX-24) - LIVE (28 Oct 2026)
Phase 1 plan 01-04 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), the
frontend half of FIX-24. Frontend only: no migration and no edge function in this release.
FRONTEND LIVE 28 Oct (owner ran the deploy): code HEAD 546c233 (162fa35 is a docs-only
commit on top) via `vercel --prod` from the NEW kind of export: a clean `git archive HEAD`
of 162fa35 at %TEMP%\cos-a4 plus .vercel ONLY, NO .env.local. A secret-read hook blocked
copying .env.local into the export; Vercel builds remotely with its own Production env
vars (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are present there), so the deploy
does not need the local file. Use this method from now on (A-1 and A-2 exports did
include .env.local). Export checks: npm ci, vitest 67 files / 1383 tests passed. The
auto-mode classifier denied the assistant's `vercel --prod`, so the owner ran it.
Deployment https://compilance-fkb135jni-chandans-projects-8e0b4ca0.vercel.app, aliased
to https://www.complianceos.co.in. www and apex both serve assets/index-jrA841Wc.js
(1,027.71 kB), byte-identical (cmp) to a reference build made in the repo with src clean
against HEAD (was index-C0ObwTRe.js, Release A-2). Not pushed. LIVE_STATE.md refreshed
28 Oct 7:03 pm with `node scripts/live-state.mjs`: frontend built 28 Oct 6:59 pm, 0
source files changed since; edge functions 0 unknown, 6 stale (compliance-ai,
contract-review, document-ocr, document-review, hs-checklist, hs-mismatch-check: the
pre-existing uncommitted supabase/functions edits, not this release).
The database half was LIVE before this: migration
20261027000001_checklist_progress_nulls_not_distinct.sql (plan 01-03) was pushed by the
owner on 28 Oct 2026 (recorded in .live-state.json at 03:08Z). Production figures from
01-03: PostgreSQL 17.6; before the push 1 row and 0 duplicate groups, constraint
UNIQUE (company_id, shipment_id, country_code); after it the same-named constraint
checklist_progress_company_id_shipment_id_country_code_key is UNIQUE NULLS NOT DISTINCT
and 20261027000001 is in supabase_migrations.schema_migrations. Dedupe rule chosen by the
owner: merge-then-delete (the newest row of a duplicate group keeps the union of the
ticks, newest value of a key wins, then older rows are deleted); on production both
statements were no-ops. The frontend needs that constraint: with it, the unchanged
onConflict 'company_id,shipment_id,country_code' now updates one row per company and
country instead of inserting a new row on every save (a NULL shipment_id never conflicted
before). Migration first, frontend second (HR-4); the migration is already in place.
WHY TICKS WERE NEVER SAVED: handleToggleChecklistItem built the upsert inside a setState
updater and never awaited it; supabase-js sends a request only when awaited, so nothing
reached the database.
WHAT CHANGED:
  src/hooks/useChecklistProgress.ts (new). Loads select('checked_items, product,
  country_code, updated_at') for the company ordered by updated_at ascending (sorted
  again client-side) and merges oldest first, so the newest value of a key wins; an old
  positional key is translated with the row's own product and country_code. toggle()
  computes the next map from a ref (never inside a state updater), updates the screen at
  once and schedules one save 400 ms later. The save is ONE awaited
  upsert({ company_id, shipment_id: null, country_code, product, checked_items }, {
  onConflict: 'company_id,shipment_id,country_code' }).select('id'); saved only when no
  error and a row came back (an RLS no-op is a failure; detail goes to console.error).
  Only one save is in flight: a tick made meanwhile is sent once more after it settles,
  carrying the latest whole map, so an older save never overwrites a newer one; only the
  last request's result sets the state. "Mark all" in a category is several synchronous
  toggles and therefore one save. retrySave() re-sends the latest map now. If the saved
  ticks could not be read, nothing is saved (it would replace ticks the user already
  has); ticks made then are held and saved after a successful reload.
  App.tsx: the checkedItems state, the inline checklist_progress load and
  handleToggleChecklistItem are gone; the hook feeds Checklist and Shipments. Above the
  Checklist: Banner error "Couldn't save your last change." with Retry, and Banner error
  "Couldn't load your saved ticks." with Retry (reload). Same Banner/SaveState as A-2.
  src/lib/checklist-keys.ts (new): checklistItemKey(category, item) = lower-case slug of
  each, joined by ':' (runs of non-letters/digits become '-', ends trimmed), for example
  'documentation:commercial-invoice-with-all-required-fields'; assignStableIds (repeats
  get '-2', '-3'); translateLegacyKeys (an all-digit key N becomes the key of item N of
  generateChecklist(row product, row country); '9001' becomes
  'indian-compliance:duty-drawback'; other keys, and positions the list no longer has,
  are kept so no saved tick is dropped).
  checklist-generator.ts: ids are no longer a positional counter; every item gets its
  stable key, order unchanged, so changing product, first country or HS code can no longer
  move a tick to another item. api.ts fetchChecklist: AI items from hs-checklist are
  re-keyed from category and text; the duty drawback item has the fixed id
  'indian-compliance:duty-drawback' (its text contains a rate that can change). The gate
  (gateCheckForHs), deal pack and checklist PDF still read checkedItems[String(c.id)] and
  now read the same stable keys.
EXISTING TICKS: the seeded Meridian row (EU, steel, keys 1, 2, 4, 7) is translated on
  load to the keys of the first, second, fourth and seventh EU items; the stored row
  keeps the old keys until the next tick is saved, which then writes the translated map.
SIDE EFFECT TO KNOW: ticks now persist, so gate completion % changes with them and with
  it the gate verdict ("Checklist only X% complete - below 40%" blocks). The gate
  compares against the same stable keys.
COMMITS: c699c41 (hook, App wiring, banners, legacy translation, hook + app tests),
  546c233 (stable keys, generator, fetchChecklist re-keying, tests).
TESTS (written first, shown failing, then green): useChecklistProgress.test.tsx (new,
  16): one upsert with null shipment, country, product, onConflict and .select('id');
  three ticks in the window = one upsert; tick during a save = one more upsert after it
  with the latest map; older failure does not hide a newer success; error, no row and a
  thrown request = failed, Retry re-sends; unticking sends false; no save when disabled
  or after unmount; load order and newest wins; legacy key translated; failed load and
  reload; no save over unreadable ticks. App.checklist-save.test.tsx (new, 3): tick sent
  once through the real App; failed save shows the alert with Retry and Retry re-sends;
  failed load shows its alert and Retry applies the saved tick. checklist-keys.test.ts
  (new, 13), fetch-checklist.test.ts (new, 5), checklist-generator.test.ts (+3, and two
  assertions that assumed numbers/positions updated to the string-key contract).
  Failing-first: hook 15 failed of 16, app-level 3 of 3 (against the pre-change App.tsx),
  keys + generator 11 failed of 120, fetchChecklist 5 of 5.
GATES: npx tsc -b clean; npx vitest run 67 files / 1383 tests pass (was 63 / 1343);
  VITE_ALLOW_NO_SUPABASE=true npm run build OK; eslint on the 10 changed files: App.tsx
  16 (= baseline), api.ts 10 (= baseline), all others 0.
KNOWN GAPS: a tick made in the last 400 ms before the tab is closed is not saved (the
  hook lives in App and flushes on the timer only). The save writes the whole map into the
  row of the first selected country (as before); loading merges every row of the company
  into one map, so the same tick shows under every market tab.
PRE-DEPLOY DB CHECK (read-only SQL): schema_migrations has 20261027000001; constraint
  UNIQUE NULLS NOT DISTINCT (company_id, shipment_id, country_code); 1 row (EU,
  shipment_id null, steel, updated 2026-09-15) with checked_items {"1":true,"2":true,
  "4":true,"7":true}.
VERIFIED signed in on production 28 Oct (owner's session in the Chrome DevTools browser;
  assistant read the pages and the database read-only). My Checklist: h1 "My Compliance
  Checklist", "31 open of 35" before any tick (the legacy keys were translated correctly);
  All items: 105 rows, 12 checked = 4 items x 3 markets (Commercial Invoice with all
  required fields, Packing List, Proforma Invoice (preliminary quote for buyer/customs),
  Letter of Credit / Payment Terms Documentation). Ticked "Insurance Certificate": the DB
  row became stable keys with 5 true including documentation:insurance-certificate, still
  1 row in total, updated_at 2026-10-28 13:32:11 UTC. Reload: "30 open of 35" and
  Insurance Certificate still ticked. Unticked it; reload: "31 open of 35". No "Couldn't"
  banners, no console errors or warnings.
PRODUCTION DATA TOUCHED by the check: the one checklist_progress row (Meridian, EU) was
  rewritten twice. It was migrated from positional keys (1, 2, 4, 7) to stable keys, as
  intended, so it is NOT byte-revertible. Final row: 1 row, EU, shipment_id null, keys
  documentation:packing-list, documentation:commercial-invoice-with-all-required-fields,
  documentation:letter-of-credit-payment-terms-documentation and
  documentation:proforma-invoice-preliminary-quote-for-buyer-customs = true,
  documentation:insurance-certificate = false; updated_at 2026-10-28 13:32:39 UTC. The
  same 4 ticks as before.
NOT VERIFIED LIVE: the failure path (Couldn't save + Retry; unit-tested only); Mark all /
  Reset all (unit-tested only).
OWNER NEXT: nothing for this release. Plan 01-05 is next.

## Release A-4b (28 Oct 2026): trackers honest while loading, phone layout, BRC 930px, AA Discharged - LIVE (28 Oct 2026), second deploy for FIX-12
Phase 1 plans 01-05 and 01-06 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims).
Named A-4b because "Release A-4" above is already the checklist-ticks release (01-04, live);
the plan text called this one A-4. Frontend only: no migration, no edge function.
CODE COMMITTED (not pushed, not deployed):
  01-05 IGST tracker: eb7550f (tests, failing first), 006c8a5 (fix)
  01-05 BRC / FIRC tracker: abccdf0 (tests, failing first), 0596478 (fix)
  01-06 AA & EPCG: 2563143 (tests, 10 of 12 failing first), 79c0edc (fix)
WHAT CHANGED:
  IGST, BRC / FIRC, AA and EPCG stat cards read a dash until their load succeeds (never
  Rs 0, 0 or "none overdue"); a failed load shows the Banner with Retry that re-runs the
  loader (the "Reload the page" texts are gone). BRC "overdue" also waits for the
  company's shipments. Stat rows use .stats-4 (4 across, 2x2 at 640px and below); Edit /
  Delete use .tap-44 (44px at 640px and below). BRC table is 9 columns (Bank and AD code
  share a cell, realised date sits under realised amount) so "Realise by" fits at 930px.
  AA & EPCG "Days Left" cell follows the status (licenceValidityLabel): fulfilled reads
  "Discharged" (success colour), surrendered "Surrendered" (grey), EPCG defaulted
  "Defaulted" (red); red "Expired" only for status expired, or active (EPCG: active or
  extended) with a past validity date. The AA Expired stat card uses the same helper, so
  card and cells agree (before, an active licence past its date showed red "Expired" in
  the table but was not counted in the card). Unknown status with a past date shows a
  grey dash.
GATES (assistant, 28 Oct): tsc -b clean; full vitest 68 files / 1410 tests passed;
  VITE_ALLOW_NO_SUPABASE=true npm run build clean. ESLint: LicenseTracker.tsx 1 (baseline
  1), LicenseTracker.test.tsx 0, IGSTTracker.tsx 1, BRCFIRCTracker.tsx 1,
  ShipmentPicker.tsx 1, tracker-writes.test.tsx 0 (all at baseline).
Also changed: company-lookup.test.tsx (two matchers follow the new "Couldn't load" wording).
NOT VERIFIED: 390px / 930px layout, signed in. jsdom cannot measure layout. Stale-response
  guard in IGST / BRC loaders has no dedicated test.
DEPLOYED 28 Oct (owner ran `vercel --prod` from %TEMP%\cos-a4b: a clean `git archive` of
HEAD 7f93821 plus .vercel, no .env.local; export had npm ci, vitest 68 files / 1410 passed,
tsc clean). Deployment https://compilance-26klgvn8q-chandans-projects-8e0b4ca0.vercel.app,
aliased to https://www.complianceos.co.in. www and apex both serve assets/index-B5ZP2Oxj.js
(1,028.69 kB), byte-identical (cmp) to the reference build in the repo. `node
scripts/live-state.mjs` run after the deploy (LIVE_STATE.md refreshed, 0 files changed since
build). Not pushed.
SIGNED IN CHECKS (DevTools browser, Meridian, 28 Oct):
  PASS 390px (mobile emulation): IGST, BRC and AA & EPCG (both tabs) have .stats-4 at 163px +
  163px in 2 rows, maxRight 366, no clipped text, no document or main horizontal overflow;
  Edit / Delete are 44x44 on all three.
  PASS FIX-02: AA/0310/2024/00219 (Fulfilled) reads "Discharged" in Days Left; the active
  one reads "2d"; the Expired card shows 0.
  PASS FIX-04 on Slow 3G: each tracker's stats showed only "-" and then the real values;
  BRC "Past realisation deadline" stayed "-" until shipments loaded, then "0 none overdue
  · 2 to confirm with your AD bank". Rs 0 never appeared as fact.
  FAIL FIX-12 at 929, 930 and 931px: the BRC table wrapper was x 281 to 875-877 (594px; the
  sidebar is 228px; the plan had assumed a 698px main area). Table 1008px wide, wrapper
  scrolls by 412px. "Realise by" ran 686-899, about 22px past the visible edge; two-date
  cells ("18 Feb 2027 or 18 Aug 2027") were cut off at the right edge. At a 960px viewport
  it fits (wrapRight 906 >= 899).
FIX-12 FIX COMMITTED (not deployed): 58a4ce9 (test f86064a first, 2 of 3 new tests failed).
  The Realise by cell min width 170px -> 110px; a two-date cell ("A or B") may wrap at "or"
  with each date kept whole (non-breaking spaces; the text content is otherwise unchanged);
  a single date stays on one line. Column order and every figure unchanged. Expected effect:
  the column renders about 134px wide instead of 213px, so it ends about 539px into a
  594px wrapper (about 55px spare). A static-page check in headless Chrome with the same
  markup and wrapper width gave the column 198px -> 134px and "fits" in both. jsdom cannot
  measure layout; the new tests pin min width <= 110px, wrap at "or", whole dates.
  Gates after the fix: tsc -b clean; vitest 68 files / 1413 tests; build clean; ESLint
  BRCFIRCTracker.tsx 1 (baseline), brc-deadline.test.tsx 0.
  The columns after "Realise by" (Bank / AD code ...) still scroll sideways at 930px; that
  is expected, only "Realise by" and the columns before it must be whole.
REDEPLOYED 28 Oct (owner ran `vercel --prod` from %TEMP%\cos-a4c: a clean `git archive` of
HEAD 31628a5 plus .vercel, no .env.local; export had npm ci, vitest 68 files / 1413 passed,
tsc clean). Deployment https://compilance-7vlfge7q3-chandans-projects-8e0b4ca0.vercel.app,
aliased to https://www.complianceos.co.in. www and apex both serve assets/index-D87d2N4n.js
(1,028.74 kB), byte-identical (cmp) to the reference build in the repo (was
index-B5ZP2Oxj.js). `node scripts/live-state.mjs` re-run after the redeploy: frontend
built 28 Oct 9:08 pm, 0 source files changed since. Not pushed.
SIGNED IN RE-MEASURE (DevTools browser, Meridian, live bundle):
  PASS FIX-12 at 929, 930 and 931px: wrapper x 281 to 875 / 876 / 877; "Realise by" header
  686 to 796; all 5 cells end at 796 with text ending at 784 (allInside true); no cell in
  the columns up to Realise by overflows its box. Two-date rows wrap as "18 Feb 2027 / or /
  18 Aug 2027" and "29 Aug 2026 / or / 28 Feb 2027", each date whole (screenshot at 930px).
  The columns after Realise by scroll sideways (about 310px) as expected; "Bank / AD code"
  is partly visible as a scroll cue. 960px: same positions, all inside.
  PASS 390px regression: BRC stats 163px + 163px in 2 rows, maxRight 366, no document
  overflow, Edit / Delete 44x44.
  The first-deploy passes still stand (390px on all trackers, FIX-02 "Discharged", FIX-04
  on Slow 3G).
NOT VERIFIED: the failure path of AA / EPCG Retry live (unit-tested only); the stale-response
  guard in the IGST / BRC loaders (no dedicated test).
OWNER NEXT: nothing for this release. Phase 1 plan 01-07 is next.

## Release A-5 (28 Oct 2026): Dashboard honest while loading; RoDTEP estimate labelled - LIVE (28 Oct 2026)
Phase 1 plan 01-07 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), FIX-04 (Dashboard
part) and FIX-27. Frontend only: no migration, no edge function.
CODE COMMITTED (not pushed, not deployed):
  Task 1 (shipments + settings): 66d01d1 (tests, 3 failing first), f1e1419 (implementation)
  Task 2 (risk, alerts, estimate): f0f1d2e (tests, 8 failing first), ebf195c (implementation)
WHAT CHANGED:
  Shipments: App keeps shipmentsStatus (loading / ready / failed). While loading, the
  Active shipments tile and the RoDTEP headline read a dash, never "No shipments yet" or
  Rs 0. A failed load shows "Couldn't load your shipments." with Retry that re-runs the
  load (the database message goes to the console only). "No shipments yet" now means a
  load that succeeded with no rows.
  Settings: until user_settings has been read (settingsLoaded), the Dashboard shows a dash
  instead of the default product (steel) and markets (EU, UAE), and does not raise the
  CBAM banner, FTA count, risk level or alerts computed from those defaults.
  Risk and alerts: each has a status derived from whether the answer matches the request
  now in flight. Loading shows a dash (risk) or a dash under "Recent regulatory updates";
  failed shows "Couldn't load risk scores." / "Couldn't load regulatory updates." with
  Retry (re-runs both fetches). The checklist fetch is unchanged (01-04 owns its screen).
  RoDTEP tile: the headline is the unclaimed amount on shipping bills ("Unclaimed on your
  shipping bills"), or the text "Import shipping bills to see what you are owed" with no
  rupee figure. The turnover-band guess is a small grey line below it: "Indicative: Rs X
  if your whole turnover band midpoint (Rs M) were exports at Y% RoDTEP for HS Z", plus
  "(HS from your product category)" when the HS came from the category. If the HS code is
  not in the RoDTEP schedule (matchType 'default', the 0.5% fallback) no estimate is
  made; the line says "No RoDTEP rate on file for HS Z." No turnover band: no line.
GATES: npx tsc -b clean; full vitest 68 files / 1430 tests passed; VITE_ALLOW_NO_SUPABASE=true
  npm run build clean. ESLint: App.tsx 16 (baseline 16), Dashboard.tsx 0, Dashboard.test.tsx 0,
  App.test.tsx 3 (baseline 3).
TEST NOTE: App.test.tsx now has a profile-aware auth mock (authState) so the three
  Data Integration tests that read the Dashboard's product, markets and risk run with
  user_settings loaded; one new test pins that the default product is not shown before.
NOT VERIFIED: a real failed shipments / risk / alerts fetch on the live site (unit-tested
  only); the App-level shipments error path (no dedicated App test, Dashboard side is tested).
DEVIATION BEFORE DEPLOY: a6f66b7 (test only). The three new App.test.tsx tests had passed
  only because the repo has .env.local; in the clean export (no .env.local) they failed 3 of
  1430. App.test.tsx now stubs VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY itself (vi.hoisted +
  vi.stubEnv). Export after the fix: vitest 68 files / 1430 passed; App.test.tsx ESLint 3
  (baseline 3). No source file changed.
DEPLOYED 28 Oct (owner ran `vercel --prod` from %TEMP%\cos-a5: a clean `git archive` of
HEAD a6f66b7 plus .vercel, no .env.local; export had npm ci, vitest 68 files / 1430 passed).
www.complianceos.co.in and complianceos.co.in both serve assets/index-HuTpzQ-m.js
(1,031.34 kB), byte-identical (cmp) to the reference build in the repo (was
index-D87d2N4n.js). `node scripts/live-state.mjs` run after the deploy (LIVE_STATE.md
refreshed). It reports functions "6 stale" and 8 uncommitted source files: those are the
owner's earlier uncommitted edge-function edits, not part of this release. Not pushed.
SIGNED IN CHECK (DevTools browser, Meridian session, network throttled to Slow 4G, hard
reload, a MutationObserver recorded every text that appeared from page start):
  PASS FIX-04 (Dashboard) and FIX-27: "No shipments yet", "Rs 0", "2 markets" (the in-code
  EU + UAE default) and "Rough estimate" never appeared during load. "Steel & Iron Products
  · 3 markets" first appeared at about 4.9 s, from the saved settings (3 markets, not the
  2-market default). RoDTEP tile: headline "Rs 1.6 L" captioned "Unclaimed on your shipping
  bills"; below it a small grey line (rgb(100,116,139), 11.52px): "Indicative: Rs 56.3 L if
  your whole turnover band midpoint (Rs 62.5 Cr) were exports at 0.9% RoDTEP for HS
  73043111". No role=alert banner (every load succeeded).
NOT VERIFIED: the failed-load paths (shipments, risk, alerts, Retry) on the live site;
  unit-tested only. The App-level shipments error path has no dedicated App test.
NOTE FOR LATER (not fixed here): the Trade Deals tile reads "?" / "AVAILABLE" / "No FTAs for
  current markets" for Meridian. Plans 01-13 / 01-14 touch Trade Deals.
OWNER NEXT: nothing for this release. Phase 1 plan 01-08 is next.

## Release A-6 (28 Oct 2026): gate before Customs only, gate result stored, needs-action first, phone cards - LIVE
Phase 1 plan 01-08 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), FIX-07,
FIX-08, FIX-11 (Shipments part) and FIX-23. Frontend only: no migration, no edge function.
gate_status is written through the existing company_shipments_update RLS policy.
CODE COMMITTED (not pushed, not deployed):
  Task 1 (gate + messages): c5f333b (tests, 6 failing first), ae0f9bd (implementation)
  Task 2 (order + phone cards): 18c6ff3 (tests, 19 failing first), 4e31665 (implementation)
WHAT CHANGED:
  Before Customs = status pending, preparing or in_progress AND no shipping bill number
  (isBeforeCustoms in src/lib/shipment-stage.ts; App now maps shipments.shipping_bill_no to
  Shipment.shippingBillNo). Only then does the expanded shipment offer "Run Compliance Check".
  After Customs (in_transit, delivered, or a shipping bill exists) it shows "Gate status on
  file: Approved / Blocked / Pending (not cleared before Customs)" and "Past Customs: the gate
  check is not run again." The stored value is never re-run or overwritten once past Customs.
  Stored result: every gate run before Customs calls App.handleGateResult, which does
  supabase.from('shipments').update({ gate_status }).eq('id', id).select('id'). No row back
  (RLS drops a no-match update silently) or an error = false. The list badge updates from state
  on success. A failed save shows an alert "Couldn't save the gate result." with Retry, which
  saves the same result again (it does not re-run the gate). Shipments that never reached the
  database (local-/ship- ids: offline fallback or demo mode) are updated on screen only.
  Visible messages: the Shipments screen called useToast() but never rendered a toast, so
  every success/failure there was invisible. All of them now show in a sticky Banner at the top
  of the screen. Raw error text (err.message) is no longer printed; it goes to console.error and
  the Banner shows a fixed neutral sentence (for example "HS check failed. Please try again.").
  Order (needsActionRank / sortShipmentsForList): rank 0 = gate blocked or sanctions flag/block;
  rank 1 = gate pending and not delivered; rank 2 = the rest. Newest date first inside a rank,
  a missing date after dated ones, equal rank and date keep App's created_at-desc order (stable).
  Phone cards (under 640px, useMobile(640)): the row and its meta line wrap, the risk score sits
  under the shipment name, long identifiers wrap (overflow-wrap: anywhere), same fields in the
  same order; the gate / landed cost / HS check / CoO worksheet buttons get tap-44. Desktop
  layout is unchanged.
GATES: npx tsc -b clean; full vitest 69 files / 1464 tests passed; VITE_ALLOW_NO_SUPABASE=true
  npm run build clean. ESLint: App.tsx 16 (baseline 16), Shipments.tsx 11 (baseline 11),
  types/index.ts 0, shipment-stage.ts 0, shipment-stage.test.ts 0, Shipments.test.tsx 0.
NOT VERIFIED: no App-level test of handleGateResult (the Shipments side is tested with a mocked
  onGateResult); layout at 390px is owner-checked only (jsdom has no layout); the RLS update
  against the real database.
FLAGGED ASSUMPTIONS (from the plan): "before Customs" has no LEO data until Phase 9, so a shipping
  bill is the Customs signal; a shipment whose status moves back to pending after a shipping bill
  exists stays past Customs. The 640px breakpoint is shared with the tracker stats (01-05/01-06).
DEPLOYED 28 Oct (owner ran `vercel --prod` from %TEMP%cos-a6: a clean `git archive` of
HEAD 1cf8f0a plus .vercel, no .env.local; export had npm ci, vitest 69 files / 1464 passed).
www.complianceos.co.in and complianceos.co.in both serve assets/index-B5K-LL41.js
(1,034.25 kB), byte-identical (cmp) to the reference build in the repo (was
index-HuTpzQ-m.js). `node scripts/live-state.mjs` run after the deploy (LIVE_STATE.md
refreshed); "6 stale" functions and 8 uncommitted source files are the owner's earlier
edge-function edits, not part of this release. Not pushed.
SIGNED IN CHECK (DevTools browser, Meridian session, hard reload on the new bundle):
  PASS FIX-07: list order is MTA/UK/2625 (pending, gate blocked, SANCTIONS FLAG) first, then
    MTA/EU/2624 (preparing, gate pending), then the rest newest date first (2620 in transit,
    2611, 2607, 2604, 2603, 2602 delivered).
  PASS FIX-08 past Customs: MTA/EU/2611 (delivered, shipping bill 7720931) expanded shows "Gate
    status on file: Approved" and "Past Customs: the gate check is not run again."; no Run button.
  PASS FIX-08 before Customs + stored: MTA/UK/2625 (pending, no shipping bill) offers "Run
    Compliance Check"; run gave BLOCKED (12 critical checklist items open, 12% complete); no
    save-failure alert. SQL after the run: 2625 gate_status 'blocked', updated_at moved to
    2026-10-28 17:13:41 UTC (the write landed through company_shipments_update). Net-zero on
    data: the stored value was already 'blocked' before the run; only updated_at changed. After
    reload the badge still reads blocked.
  PASS FIX-11 / FIX-23: emulated 390x844 mobile viewport, Shipments: each shipment is a card,
    risk score directly under the name, document scrollWidth 390 = viewport (no sideways
    scroll), no element in main extends past the right edge.
  NOT CHECKED LIVE: the failed-save alert with Retry (would need a forced write failure on
    production); covered by Shipments.test.tsx only.

## Release A-7 (28 Oct 2026): Label Checker neutral and honest save; Updates and Risk table at 390px - LIVE (28 Oct 2026) as index-BGF8ZDps.js after A-7b
Phase 1 plan 01-09 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), FIX-03, FIX-29
(owner-added) and FIX-23 (last three tabs). Frontend only: no migration, no edge function, no
backend call changed. Decision D-09.
CODE COMMITTED (not pushed, not deployed):
  Task 1 (Label Checker): 8ccdc37 (tests, 6 failing first), 77f8a54 (implementation)
  Task 2 (Updates + Risk table): 3d4f2ff (tests, 5 failing first), a2b3e95 (implementation)
WHAT CHANGED:
  Label Checker (src/components/views/LabelValidator.tsx). It opens neutral: a grey card "Upload
  a label image or answer the rules below to see a score." replaces the score panel, the four
  stat cards and the progress bar. No percentage and no "Non-Compliant" until the user answers
  at least one rule or an uploaded image has been read by the scanner. The decision is the count
  of answered keys in the answers map plus an imageChecked flag (isNeutral), never any text
  length. Answering a rule "no" (key present, value false) counts as answered. Reset All, a
  country change and a product change return to neutral. validateLabel is unchanged (it still
  scores unanswered rules as failures); the view just does not show that score before a check.
  Save (FIX-29): the button reads "Save score in this browser" and the confirmation reads
  "Score saved in this browser only. It is not stored on the shipment record." The old text
  "saved to shipment record" is gone. The localStorage key is unchanged
  (label_validation_<shipment id>), so a score saved before this release is still found. The
  button is disabled, with the hint "Choose a shipment first", when no shipment is picked, and
  also disabled with "Answer a rule or check an image first" while the screen is neutral (a
  0% verdict is never saved for a label nobody has checked). Nothing is written to the database.
  Phone width: the save row, shipment picker, action row and rule text wrap (flexWrap, minWidth
  0, overflow-wrap anywhere); the save, Mark All Compliant, Reset All, country and expand
  buttons carry tap-44.
  Regulatory Updates (Alerts.tsx): each alert card, its country/badge header row and its content
  column have minWidth 0 and wrap; message and impact text wrap (overflow-wrap: anywhere); the
  counts row and filter bar wrap; Mark all read, filters, Dismiss, Send to WhatsApp, Load more
  and the dismissed-list toggles carry tap-44.
  Risk Score CBAM (CBAMReadiness.tsx, RiskAnalysis.tsx): the CBAM shipments table now sits in a
  table-wrap element (was an inline overflow-x div) whose parent section has minWidth 0; the
  section cards, the header rows and the quarter/Generate row wrap; Generate declaration,
  Preview Request and Estimate emissions carry tap-44. Layout properties only; no text or logic
  change. The main content area already clips sideways overflow (overflow-x hidden), so these
  changes stop content being cut off rather than widening the page.
  New file beyond the plan list: src/components/views/CBAMReadiness.test.tsx (the table-wrap and
  tap-44 checks needed a test home; CBAMReadiness had none).
GATES: npx tsc -b clean; full vitest 71 files / 1478 tests passed; VITE_ALLOW_NO_SUPABASE=true
  npm run build clean. ESLint: RiskAnalysis.tsx 1 (baseline 1), CBAMReadiness.tsx 2 (baseline 2),
  LabelValidator.tsx 0, LabelValidator.test.tsx 0, Alerts.tsx 0, Alerts.test.tsx 0,
  CBAMReadiness.test.tsx 0.
NOT VERIFIED: layout at 390px (jsdom has no layout; owner-checked only). A tab with no rows at
  390px showing its empty state without clipping, and long unbroken strings (SB numbers, IEC, HS
  codes, CN codes) wrapping inside cards, are owner-verified in a browser. The Label Checker
  "Verify with AI Vision" path (alert() calls unchanged by this plan) was not exercised.
FIX-23 SEVEN TABS, which release fixed each at 390px:
  1. Shipments ............... Release A-6 (01-08): wrapping cards under 640px. Checked live.
  2. BRC / FIRC .............. Release A-4b (01-05/01-06): stats 2x2, Realise by column narrowed;
                               later columns scroll sideways at 930px by design. Checked live.
  3. IGST Refunds ............ Release A-4b (01-05/01-06): stats 2x2, tap-44. Checked live.
  4. AA & EPCG ............... Release A-4b (01-05/01-06): both tabs, stats 2x2, tap-44. Checked live.
  5. Regulatory Updates ...... Release A-7 (this release, Alerts.tsx).
  6. Label Checker ........... Release A-7 (this release, LabelValidator.tsx).
  7. Risk Score (CBAM table) . Release A-7 (this release, CBAMReadiness.tsx / RiskAnalysis.tsx).
OWNER STEPS (Task 3): review and approve; clean `git archive HEAD` export plus .env.local and
  .vercel; `npx vercel --prod`; curl the live index-*.js and cmp it with the export's
  dist/assets file; signed in at 390px open all seven tabs (nothing cut off at the right edge,
  buttons easy to tap, one page title in the top bar; a second visible page heading on phone may
  remain until Phase 2); Label Checker fresh screen shows the neutral prompt and no
  "Non-Compliant", saving says "in this browser only"; then `node scripts/live-state.mjs`.

### Release A-7b (28 Oct 2026): tap-44 wins over the Button component's inline min-height - LIVE (28 Oct 2026)
Found by the owner's live check of A-7 (below). Frontend only.
CODE COMMITTED (not pushed, not deployed): 029ae35.
LIVE A-7 RESULT (owner deploy from %TEMP%\cos-a7, HEAD ddf98c5): www.complianceos.co.in and
  complianceos.co.in both serve assets/index--ald6h3t.js, cmp identical to the repo reference
  build. Signed in, 390x844 (DevTools mobile emulation), all seven tabs (Shipments, BRC / FIRC,
  IGST Refunds, AA & EPCG, Regulatory Updates, Label Checker, Risk Score):
  PASS no sideways overflow: documentElement.scrollWidth = main.scrollWidth = 390 on every tab;
    zero elements past the right edge except inside the intended table-wrap scrollers; one h1
    per page.
  PASS Label Checker fresh screen: neutral prompt shown, no "Non-Compliant", no "0%", the text
    "in this browser" present, no "shipment record" text.
  FAIL FIX-23 tap targets: every tap-44 on the shared Button component rendered 36px tall.
    Measured live: Regulatory Updates "Mark all read", All, Urgent, Review soon, FYI, Load more
    = 36px; Label Checker "Save score in this browser", "Mark All Compliant", "Reset All" =
    36px; Risk Score "Estimate emissions" = 36px. Plain <button className="tap-44"> (tracker
    Edit / Delete) was fine at 44px. AA & EPCG "+ Add AA License" was 36px with no tap-44.
CAUSE: Button.tsx sets an inline style min-height (36px for size sm, 44px md, 52px lg). An
  inline style beats the class rule `.tap-44 { min-height: 44px }` inside @media (max-width:
  640px) in src/index.css, so the class never took effect on Button. The same bug affects the
  tap-44 added to Buttons in earlier releases (A-4b trackers use plain buttons; A-6 Shipments
  uses Button for some actions); every tap-44 on a Button is fixed by this one rule.
FIX: in src/index.css the phone .tap-44 rule is now `min-height: 44px !important; min-width:
  44px !important` (smallest change; Button is untouched, so desktop sizes and other Button
  uses without tap-44 are unchanged). The two "+ Add AA License" / "+ Add EPCG License" buttons
  in LicenseTracker.tsx also get tap-44 (same FIX-23 tab; they were plain buttons with no class).
TEST: src/index.css.test.ts reads index.css and asserts the .tap-44 rule inside the 640px media
  query has min-height and min-width 44px !important (jsdom cannot evaluate a media-query
  cascade, so this is a CSS-text test). Confirmed the old CSS fails the same pattern. Order note:
  the test and the CSS change are in one commit, and the failing-first check was run against the
  old CSS text rather than as a separate RED commit. LicenseTracker.test.tsx asserts the two Add
  buttons carry tap-44.
GATES: npx tsc -b clean; full vitest 72 files / 1480 tests passed; VITE_ALLOW_NO_SUPABASE=true
  npm run build clean. ESLint: LicenseTracker.tsx 1 (baseline 1), LicenseTracker.test.tsx 0,
  index.css.test.ts 0.
NOT VERIFIED: 44px on the live site after A-7b (needs the redeploy; jsdom has no layout).
OWNER STEPS (redeploy): clean `git archive HEAD` export (HEAD must include 029ae35 and the
  HANDOFF commit after it), .env.local and .vercel; `npx vercel --prod`; curl the live
  index-*.js and cmp it with the export's dist/assets file. Signed in at 390px, measure the
  buttons that failed (Regulatory Updates Mark all read / All / Urgent / Review soon / FYI / Load
  more; Label Checker Save score in this browser / Mark All Compliant / Reset All; Risk Score
  Estimate emissions; AA & EPCG + Add AA License / + Add EPCG License): each at least 44px high.
  Then `node scripts/live-state.mjs`.

DEPLOYED (A-7b) 28 Oct: owner ran `vercel --prod` from %TEMP%\cos-a7b (clean `git archive` of
  HEAD 5295b07 plus .vercel, no .env.local; export had npm ci, vitest 72 files / 1480 passed).
  www.complianceos.co.in and complianceos.co.in both serve assets/index-BGF8ZDps.js (1,036.07
  kB), byte-identical (cmp) to the repo reference build (was index--ald6h3t.js from A-7).
  `node scripts/live-state.mjs` run after the deploy (LIVE_STATE.md refreshed); "6 stale"
  functions and 8 uncommitted source files are the owner's earlier edge-function edits, not
  part of this release. Not pushed.
SIGNED IN CHECK (DevTools browser, Meridian session, hard reload, emulated 390x844):
  PASS FIX-23 on all seven tabs (Shipments, BRC / FIRC, IGST Refunds, AA & EPCG, Regulatory
    Updates, Label Checker, Risk Score): documentElement.scrollWidth = main.scrollWidth = 390;
    zero visible buttons in main under 44x44 on any tab. The buttons that failed on A-7 (Mark
    all read, filter chips, Load more, Save score in this browser, Mark All Compliant, Reset
    All, Estimate emissions, + Add AA License) are now at least 44px.
  PASS FIX-03 / FIX-29 Label Checker (net-zero): fresh screen shows the neutral prompt; Save is
    disabled with "Choose a shipment first". Mark All Compliant, linked MTA/EU/2607, Save shows
    "Score saved in this browser only. It is not stored on the shipment record." (score 100%);
    localStorage key label_validation_a0b5e311-... was created, then removed and Reset All
    clicked; no label_validation_ keys remain. No database write.

## Release A-8 (29 Oct 2026): landed cost and HS mismatch visible with Retry; ICEGATE draft from shipment facts, Sample label; TReDS hidden on drafts - LIVE (29 Oct 2026) as index-TDcgTTIv.js
Phase 1 plans 01-10 and 01-11 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), FIX-14,
FIX-15, FIX-21 (TReDS part). One edge function changes (customs-filing); the rest is frontend. No
migration. hs-mismatch-check was deliberately NOT changed (the frontend now sends it a real
product description; the function itself, with its uncommitted edits, is not part of this release).
CODE COMMITTED (not pushed; deployed from a clean export of HEAD b88801f, see LIVE below):
  01-10 landed cost:    30fd37d (tests, failing first), 990dd6f (implementation)
  01-10 HS mismatch:    6fb6df9 (tests, failing first), 3d916c5 (implementation, shared loader)
  01-11 builder:        fefe466 (tests + stub, 16 of 18 failing first), bc6eb3c (builder, customs-filing, api, UI)
  01-11 UI draft tests: a2cd80b (4 failing first; implemented in bc6eb3c)
  01-11 TReDS hidden:   bf094bd (1 failing first), 08fb49c (implementation)
WHAT CHANGED:
  Landed cost (01-10): requested in the shipment's own currency (value_currency) and shown in the
  currency the function returns. A shipment with no currency on file makes no call and says
  "Set the shipment's currency to calculate landed cost." A failure shows "Landed cost is
  unavailable right now." with Retry on that shipment; detail goes to the console only.
  HS mismatch (01-10): sends the invoice line description for that HS code (else the first line,
  else the HS product name), never the category id; invoiceValue only for USD; disabled with
  "Add a product description on the shipment's invoice to run this check." when nothing describes
  the product; a failure shows "This check is unavailable right now." with Retry. Provider detail
  (for example the Anthropic credit message) never reaches the screen.
  Shared loader (01-10): src/lib/shipment-facts.ts loadShipmentFacts(shipmentId), used by the HS
  check and the ICEGATE draft, and next by emissions weight (01-12).
  ICEGATE draft (01-11, FIX-15): supabase/functions/_shared/icegate-payload.ts
  buildIcegatePayload(facts, {jobNumber, now, signature}) is pure and shared by Deno and vitest.
  Currency and FX rate are copied from the issued invoice exactly as stored (no rounding, no
  default rate); invoice number, buyer, ports, destination country, incoterm, payment terms (LC
  and N days only when the stored terms say so), freight, insurance and weights (summed from the
  invoice lines) come from stored data. Every fact the app does not hold is null in the payload and
  named in `missing`. Removed: USD at 83, "Overseas Importer", CONT0000001, TEST_SIGNATURE, NLRTM
  for Hamburg, "PENDING", "XXXXXXXXXX", 5% freight and 1% insurance estimates, the invented
  invoice number and BL number, the made-up exporter address.
  sample is true whenever `missing` has an entry or there is no real DSC signature. The app has
  no DSC, so every draft is a sample today. customs-filing never calls ICEGATE for a sample, even
  when ICEGATE_CLIENT_ID and ICEGATE_CLIENT_SECRET are set (status stays 'payload_ready'). The
  response gains `sample` and `missing` (additive; the old frontend keeps working). IEC, name and
  GSTIN are read from the caller's profile on the server; CHA licence from the CHA_LICENSE secret
  or null. Client-supplied shipment and invoice facts are type-checked (coerceIcegateFacts) and
  only shape a draft returned to the same user.
  Draft screen: "Sample - not for filing" and "Missing: ..." above the payload; a failure shows
  "The customs draft could not be prepared right now." with Retry.
  TReDS (01-11, FIX-21): the "Prepare TReDS Financing Request" panel renders only when the filing
  status is 'submitted'. A 'payload_ready' draft never shows it. The "Export Invoice Financing"
  card is unchanged.
GATES: npx tsc -b clean; full vitest 75 files / 1525 tests passed; VITE_ALLOW_NO_SUPABASE=true
  npm run build clean. ESLint: api.ts 10 (baseline 10), Shipments.tsx 11 (baseline 11),
  Shipments.test.tsx 0, icegate-payload.test.ts 0.
KNOWN LIMITS (follow-ups, not blockers): the facts loader does not yet carry invoice date, line
  quantity, unit of measure, unit price or buyer address, so those always appear under Missing
  until the loader is extended. Exporter address, exporter type and class, scheme code, nature of
  cargo, IGST status, container and bill of lading numbers have no source in the app today.
LIVE (29 Oct 2026, owner approved the deploys; both from a clean `git archive HEAD` export at b88801f,
  so none of the working-tree edits shipped):
  Edge function: customs-filing deployed at about 29 Oct 2026 (02:27 UTC per the record) together with
  _shared/icegate-payload.ts. `node scripts/live-state.mjs --record function customs-filing` run
  ("recorded function customs-filing as deployed"). Only customs-filing was uploaded. None of the six
  edited edge functions (compliance-ai, contract-review, document-ocr, document-review, hs-checklist,
  hs-mismatch-check) was deployed.
  Frontend: `vercel --prod` from the same export, deployment dpl_Fxi1BNR2qy8BKGAEWvCSRiJzVGE6
  (compilance-j9eugu7vy-chandans-projects-8e0b4ca0.vercel.app). www.complianceos.co.in and
  complianceos.co.in both serve index-TDcgTTIv.js; its SHA-256 is byte-identical to the export's
  dist/assets/index-TDcgTTIv.js.
  Signed-in check (owner signed in, isolated browser context; the assistant drove the pages):
  PASS Meridian had no invoices at all. On MTA/EU/2624 and MTA/EU/2607 without invoices the draft
    showed "Sample - not for filing", "DRAFT - NOT SUBMITTED", a Missing list including the invoice
    fields, container number and DSC signature; the real buyer from the shipment (Rhodanie Industrie
    SAS / Nordhafen Rohrtechnik GmbH); the real IEC 0913045672 and GSTIN from the profile; no
    stand-ins; no TReDS panel. The HS check button was disabled with "Add a product description on
    the shipment's invoice to run this check."
  PASS With the owner's permission a TEST invoice was created and issued: TEST-A8-001, commercial, EUR
    at 104.35 INR (rate date 2026-10-29), FOB, buyer "Nordhafen Rohrtechnik GmbH (TEST)", one line
    73043111 "Seamless steel pipes, cold-drawn (TEST)" 20 MT x 2200 = EUR 44,000, 10 bundles, net
    20,000 kg, gross 20,400 kg, linked to MTA/EU/2607. The draft then showed: Sample - not for
    filing; EUR with rate 104.35 and effectiveDate 20261029; actualInvoiceNo TEST-A8-001; the real
    buyer; ports INNSA1 / DEHAM; weights 20400 / 20000; 10 packages; item value 44000;
    periodOfPayment 30D. Missing: CHA licence, Exporter address, Invoice date, Buyer address, Nature
    of payment, Freight amount, Insurance amount, Exporter type, Exporter class, Exporter state code,
    Nature of cargo, Scheme code, IGST payment status, Country of manufacture, Container number,
    Container size, Bill of lading number, Item quantity and unit price, DSC signature. No TReDS panel.
  PASS Landed cost showed "Landed cost is unavailable right now." with Retry (never blank). Cause:
    zonos-landed-cost returns 500 / "Zonos API failed: 400" -- pre-existing, outside this release.
  PASS HS mismatch (with the test invoice) showed "This check is unavailable right now." with Retry
    (R3: Anthropic credit).
  PENDING the final `node scripts/live-state.mjs` run by the owner; LIVE_STATE.md was not hand-edited
    (it is generated) and still shows the earlier customs-filing deploy until that run. .live-state.json
    carries the recorded customs-filing deploy.
FOLLOW-UPS found in the signed-in check (none blocks A-8):
  1. countryOfFinalDestination and countryOfDischarge came out as "HAMBURG". The invoice form's
     "Final destination" field (stored as destination_country) holds a city, and the builder copies it
     into the country fields. Needs a country-code field on the invoice, or a label fix.
  2. "Invoice date" is listed as Missing although the invoice has one: the known loadShipmentFacts
     limit above (also line quantity, unit of measure, unit price, buyer address).
  3. Landed cost fails with Zonos 400 (zonos-landed-cost returns 500). Pre-existing; needs its own look.
  4. TEST-A8-001 remains issued and linked to MTA/EU/2607 in production. Owner to decide whether to
     cancel it.

## Release A-9 (29 Oct 2026): one emissions weight, CBAM levy basis, GSP/REX blocked, No FTA in force, one destination risk - LIVE (29 Oct 2026) as index-BtHhTkcR.js
Phase 1 plans 01-12 and 01-13 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), FIX-17,
FIX-31, FIX-19 (01-12) and FIX-18, FIX-16 (01-13). FRONTEND ONLY: no edge function, no migration.
CODE COMMITTED (not pushed; deployed from a clean `git archive HEAD` export of 27621f7, see LIVE below):
  01-12 Gate + estimator weights, levy:  33422a8 (tests, failing first), a3af344 (Gate, cbam-price.ts),
                                         9a9981e (lint refactor)
  01-12 estimator + declaration:         618a523 (tests, failing first), 46c8364 (implementation)
  01-12 GSP/REX block, Use this shipment: 320abf0 (tests, failing first), edb9e0d (implementation),
                                         02ba885 (exact-label refactor)
  01-13 No FTA in force:                 68adea8 (tests, failing first), 67e3e93 (implementation)
  01-13 one destination risk:            22fe07b (tests + hand-edited goldens, failing first),
                                         3e9ccff (implementation)
WHAT CHANGED (01-12):
  Emissions weight: the Gate and the CBAM declaration estimator take the weight from the shipment's
  issued invoice (sum of line net weights). No invoice, a line without a net weight (a partial set
  counts as not on file) or a failed read means no estimate; the Gate says "enter net weights on the
  shipment's issued invoice" (or "could not be read"). Nothing is derived from value any more (the
  old value / 150 is gone). The estimator's Generate declaration button is disabled, with the reason,
  until every consignment in the quarter has a weight.
  Levy basis: src/data/cbam-price.ts CBAM_LEVY_BASIS = the Commission's published CBAM certificate
  price for Q3 2026, EUR 82.32 per tCO2e (replaces the unsourced EUR 65; levy figures are about 27%
  higher). The Gate and the declaration print the basis beside the figure (no free-allocation or India
  carbon-price deduction; not a bill).
  GSP statement and REX declaration: blocked for a blank, suspended or not-covered HS code, with the
  reason beside the button; "unconfirmed" needs an "I have read this note" tick; each EU shipment row
  has "Use this shipment" to prefill HS, buyer, product, value and currency. The GSP form's value now
  has a currency select (it labelled INR but printed USD).
WHAT CHANGED (01-13):
  FTA status (FIX-18): src/data/fta.ts gives every destination a `source` (official page, date read,
  quoted line). The Gate result gains fta_eligibility.in_force. Where no FTA is in force (EU concluded
  but not in force; US none) the Gate shows "No FTA in force" with no agreement name and no MFN -> Pref
  line, whatever tariff row is loaded. UK CETA is in force with no rates loaded: it says so and that the
  preferential rate depends on the HS line, with the official tool named; no rate is invented. An
  in-force agreement with a loaded tariff row (UAE, Japan, Australia) keeps its MFN -> Pref line and is
  marked "(indicative: the preferential rate is not yet from a published schedule)" (RESEARCH R4).
  A fta_agreements database row that changes a status drops the built-in citation (it no longer backs it).
  Japan corrected: the name and note said "+ RCEP"; India is not an RCEP party. Now "India-Japan CEPA".
  Destination risk (FIX-16, CONTEXT D-06): the list row, the expanded row, the Gate reasons and the deal
  pack all show calculateRiskScore(product, country, profile), labelled "Destination risk" (expanded row:
  "N/100"; tooltip: not a rating of your own compliance). The UI no longer reads shipments.risk_score
  (grep shipment.riskScore in Shipments.tsx prints 0); the database column is untouched. This supersedes
  the literal "(36)" in the roadmap: 36 was seed data nothing writes. Gate reason wording is now "Destination
  risk is high (N/100)" and "Moderate destination risk (N/100)". The deal pack section is titled
  "Destination Risk Assessment" with one caption line saying it is the risk of the product and market,
  not a rating of the exporting company.
PRIMARY SOURCES (all official government or EU pages, read 29 Oct 2026; no news or consultancy):
  CBAM price: https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism/price-cbam-certificates_en
    "Q3 2026, published 5 October 2026, EUR 82.32"; legal basis Regulation (EU) 2023/956 Article 21 as
    amended by Regulation (EU) 2025/2083 (OJ 17.10.2025), https://eur-lex.europa.eu/eli/reg/2025/2083/oj
  EU (not in force): https://policy.trade.ec.europa.eu/eu-trade-relationships-country-and-region/countries-and-regions/india_en
    "On 27 January 2026, the EU and India concluded negotiations for a Free Trade Agreement." and the
    11 September 2026 press release "the European Commission has put forward its proposals to the Council
    for the signature and conclusion of Free Trade Agreement (FTA) between the European Union and India".
  US (none): https://ustr.gov/trade-agreements/free-trade-agreements
    "The United States has comprehensive free trade agreements in force with 20 countries." India is not
    in the list.
  UK (in force 15 Jul 2026): https://www.gov.uk/government/collections/uk-india-trade-deal
    "Page updated to reflect that the agreement entered in to force on 15 July 2026."
    Also https://www.gov.uk/guidance/uk-trade-agreements-in-effect lists India, "Full ratification".
  UAE (in force 1 May 2022): https://www.moet.gov.ae/en/cepa_india
    "The UAE-India CEPA entered into force on May 1, 2022."
  Japan (in force): https://www.customs.go.jp/english/epa/index.htm
    lists "Japan-India EPA" under "In force".
  Australia (in force 29 Dec 2022): https://www.austrade.gov.au/en/how-we-can-help-you/australian-exporters/free-trade-agreements/india
    "The Australia-India Economic Cooperation and Trade Agreement (ECTA) benefits, including tariff
    reductions, started 29 December 2022."
  India not in RCEP: https://www.austrade.gov.au/en/how-we-can-help-you/australian-exporters/free-trade-agreements/regional-comprehensive-economic-partnership-agreement-rcep
    RCEP "entered into force on 1 January 2022 for: Australia, Brunei Darussalam, Cambodia, China, Japan,
    Laos, New Zealand, Singapore, Thailand, Vietnam" (later Korea, Malaysia, Indonesia, Philippines).
  Nothing contradicted a status in fta.ts; the only correction was Japan's RCEP wording.
GOLDEN HAND EDITS (src/lib/__snapshots__/deal-pack/*.html; edited by hand, vitest never run with -u):
  all three files, same three edits: line 104 reason text ("Risk score is high" -> "Destination risk is
  high", "Risk score within acceptable range" -> "Destination risk within acceptable range", "Moderate risk
  score" -> "Moderate destination risk"; the numbers 81 / 0 / 51 are unchanged); line 123 section title
  "Compliance Risk Assessment" -> "Destination Risk Assessment"; line 130 "<level> risk" ->
  "<level> destination risk" plus one new caption line after it. Score and level are unchanged. The
  byte-level test (the only byte-level change is the apostrophe entity) still passes. Separately, 01-12
  regenerated src/lib/__snapshots__/cbam-report/q3-2026.html (a different snapshot): its diff is exactly
  the price 65 -> 82.32, the two levy totals 5,249 -> 6,647 and one added footer line.
GATES (after 3e9ccff): npx tsc -b clean; full vitest 76 files / 1580 tests passed;
  VITE_ALLOW_NO_SUPABASE=true npm run build clean. ESLint: api.ts 10 (baseline 10), Shipments.tsx 11
  (baseline 11), CBAMReadiness.tsx 2 (baseline 2), types/index.ts, fta.ts, deal-pack.ts and every test
  file 0.
OPEN ITEMS (state at release; see LIVE below for what the production check found):
  1. Japan's effective date 2011-08-01 in fta.ts was NOT re-read from a primary page. The Japanese
     government pages that state it (mofa.go.jp, emb-japan.go.jp) refuse automated requests and no
     workaround was attempted. The Japan Customs page backs the status (in force), not the date. The
     date shows on the deal pack ("Effective: 2011-08-01"). Owner: confirm in a browser at
     https://www.mofa.go.jp/region/asia-paci/india/epa201102/index.html and tell the executor if it differs.
     STILL OPEN after release.
  2. The production fta_agreements rows override fta.ts at runtime. Checked 29 Oct (below): only the
     Japan name still said "+ RCEP"; renamed by the owner 29 Oct (see LIVE).
     src/data/regulatory-db.ts still mentions RCEP for Japan (lines 344, 349, 390): outside this plan,
     logged for a later pass.
  3. The deal pack still prints the EU FTA name with a gray "No FTA" pill (existing, golden-pinned).
  4. The levy price needs a manual refresh: Q4 2026 is due 4 January 2027, then weekly prices from 2027.
  5. Shipments without invoice net weights now read "Weight needed" and their quarter's declaration
     cannot be generated until net weights are entered (intended). A multi-HS shipment gives the first
     CBAM-scope HS the whole invoice weight (overstates when mixed with non-CBAM lines).
  6. List risk numbers change: the list previously showed the stored column (seed 36 and similar), now the
     computed destination risk, so the numbers will differ from before.
LIVE (29 Oct 2026, owner approved: "deploy, fix Japan row"):
  Frontend only. `vercel --prod` from a CLEAN `git archive HEAD` export of 27621f7 (plus .env.local and
  .vercel), `npm ci`, build clean. Deployment dpl_GRaTUeVw9PxTAfdJ9TEfaeSFU7zo
  (compilance-24hi2n7yl-chandans-projects-8e0b4ca0.vercel.app). www.complianceos.co.in and
  complianceos.co.in both serve index-BtHhTkcR.js; its SHA-256 is byte-identical to the export's
  dist/assets/index-BtHhTkcR.js. No edge function and no migration; none of the six edited edge
  functions was deployed. `node scripts/live-state.mjs` run after the deploy: changed since 0 files;
  functions 0 unknown, 6 stale (the owner's six edited, undeployed functions); uncommitted 8 source
  files (the owner's). LIVE_STATE.md is the generated output of that run, not hand-edited.
  Production fta_agreements (read-only query, 29 Oct): Australia Active 2022-12-29 pref=true; EU No FTA
  (no date); Japan "India-Japan CEPA + RCEP" Active 2011-08-01 pref=true; UAE Active 2022-05-01
  pref=true; UK Active 2026-07-15 pref=false; US No FTA (no date). Every status and date matches the
  primary-source check above. The only mismatch is the Japan NAME still saying "+ RCEP".
  DONE (29 Oct 2026): the owner renamed the Japan row in the Supabase SQL editor (the assistant's
  Supabase connection is read-only):
    update public.fta_agreements set name = 'India-Japan CEPA'
    where country_code = 'Japan' and name = 'India-Japan CEPA + RCEP';
  Re-read after: Japan "India-Japan CEPA" Active 2011-08-01. The effective date is still unconfirmed
  from a primary page (tracked in .planning/todos/pending/japan-fta-row-rename.md).
  PENDING (owner): confirm Japan's effective date 2011-08-01 in a browser (open item 1 above).
  Signed-in check (owner signed in, isolated browser context; the assistant drove the pages):
  PASS Destination risk: the Shipments list shows "DESTINATION RISK" on every row (UK 51, EU 71, US 41).
    The expanded row of MTA/EU/2624 shows "DESTINATION RISK 71/100". The Gate's blocking reason reads
    "Destination risk is high (71/100) - lender approval unlikely". The Risk Score page shows EU 71,
    UK 51, US 41. All consistent.
  PASS No FTA in force: the Gate on MTA/EU/2624 (BLOCKED) shows FTA Eligibility "No FTA in force - No FTA
    in force with this destination; the importing country's standard (MFN) duty applies." plus the EU
    GSP S-15a suspension line. No agreement name and no Pref rate.
  PASS Risk Score CBAM table: HS 73043111 Iron and steel, 5 EU consignments, "Weight needed: enter net
    weights on the shipment's invoice (4 of 5)" (MTA/EU/2607 has the TEST-A8-001 invoice weights).
    "Generate Q3 2026 declaration - 4 consignments" is disabled with "Generate is off until every
    consignment in Q3 2026 has net weights on its issued invoice."
  PASS EU Compliance: a blank HS leaves "Generate GSP Statement" and "Generate REX Declaration" disabled
    with "Enter a valid HS code first." "Use this shipment" on MTA/EU/2607 prefilled buyer Nordhafen
    Rohrtechnik GmbH, HS 73043111, value 48500 USD, product "steel"; both generate buttons are blocked
    with "GSP is suspended for India in section S-15a, so this cannot be generated for this HS code."
    and the Reg (EU) 2025/1909 alert.
  FINDINGS (none blocks A-9; each has a todo in .planning/todos/pending/):
  1. The Gate does not show the CBAM emissions line when the shipment is BLOCKED. The emissions and
     levy text is built as a conditional reason, and a blocked Gate shows only Blocking Reasons, so
     "weights needed" or the levy with its basis label is not visible there (it is visible on Risk
     Score). gate-cbam-emissions-hidden-when-blocked.md.
  2. "Use this shipment" copies the product category word ("steel"), not a product description. Known
     follow-up.
  3. Dashboard RoDTEP unclaimed estimate moved from 1.6 L to 1.7 L, likely from the TEST-A8-001 invoice
     (test-invoice-a8-in-production.md).
  4. Still outstanding from the open items: regulatory-db.ts RCEP mentions for Japan, the deal pack's EU
     FTA name with a gray "No FTA" pill, and the CBAM levy refresh (Q4 2026 due 4 January 2027).

## Release A-10 (29 Oct 2026): Trade Deals - no default RoDTEP rate, no net duty from constants, MEIS replaced (cited) - LIVE (29 Oct 2026) as index-Bkb7AE5n.js
Phase 1 plan 01-14 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), FIX-25, FIX-26, FIX-10.
FRONTEND ONLY: no edge function, no migration, nothing written to the database.
CODE COMMITTED (not pushed):
  Task 1 (tracer) rebate card:  c32179e (tests, failing first), 0a62cd8 (implementation)
  Task 2 MEIS / RoSCTL:         de116de (tests, failing first), 0bc386e (implementation)
WHAT CHANGED:
  FIX-25 RoDTEP: the 0.5% default is no longer shown as a rate. With no HS code chosen, an HS not in the
  rodtep_rates schedule (matchType 'default'), or a failed lookup, Trade Deals shows no percentage and no
  rupee rebate: "Choose a product (HS code) to see the RoDTEP rate" or "No RoDTEP rate on file for HS <code>".
  A scheduled HS shows "RoDTEP rebate (x% of FOB)" = FOB x rate / 100, with "DGFT Appendix 4R, continued to
  31 Dec 2026 by Notification 41/2026-27". A NIL, per-unit or out-of-window line shows its reason and no
  rupees; a nearest-tariff-item (prefix) match is labelled estimated. RoDTEP is its own line.
  FIX-26 duty: "Net duty after FTA + RoDTEP" is removed (it was MFN duty from constants minus an FTA saving
  minus an export rebate, which is not a valid calculation). A destination's import duty shows only when a
  loaded hs_tariff_rates row has a non-empty source, printed beside it ("Import duty (MFN) 5% from WTO ADB
  2023: Rs 50,000"). Otherwise the destination says "Needs your HS code: check <official tool>" (or "No
  tariff rate on file for HS <code>" when a code is chosen) and links OFFICIAL_TARIFF_TOOLS. Nothing comes
  from INDICATIVE_MFN_RATES. fetchFTASavings / fetchBatchFTASavings now select hs_tariff_rates.source; each
  savings row carries mfnSource (null for an empty source or the indicative constant).
  FTA saving on Trade Deals follows the 01-13 rule: counted only where the cited status is Active and the
  agreement has preferential tariffs; a destination with no FTA in force says so. The preferential line is
  marked indicative (derived column, RESEARCH R4). Total Savings sums only those rows.
  FIX-10 MEIS: the combined "MEIS/RoSCTL" entry is split. MEIS: status "Replaced by RoDTEP", replacedBy
  RoDTEP, replacedOn 2021-01-01, two DGFT citations. RoSCTL: its own entry directly after MEIS, status text
  unchanged ("Check current rates"); its current status is NOT established and is not stated. Scheme list is
  9 entries, order unchanged apart from RoSCTL after MEIS; getActiveSchemes excludes MEIS. The rebate card
  shows "MEIS: replaced by RoDTEP from 1 Jan 2021" with source links and a separate RoSCTL row (DGFT link);
  the schemes badge is grey for "Replaced by RoDTEP".
PRIMARY SOURCES (DGFT content server, PDFs fetched and read 29 Oct 2026; no taxguru, ipleaders or blogs):
  RoDTEP effective date: DGFT Notification No. 19/2015-2020, 17 Aug 2021, Scheme Guidelines for RoDTEP
    https://content.dgft.gov.in/Website/dgftprod/ee052ba4-d026-4e3b-a100-20fdd0daeba2/Notification%20No.%2019%20English.pdf
    para 4.54(x): "The Scheme will take effect for exports from 1st January 2021."
    (scanned PDF with no text layer; read from page images)
  MEIS end and replacement: DGFT Trade Notice No. 03/2020-21, 15 Apr 2020
    https://content.dgft.gov.in/Website/Trade%20Notice%2003%2015%20April%202020.pdf
    "With approval of the RoDTEP scheme by Cabinet on 13th March 2020, to replace the ongoing MEIS scheme as
    publicized vide PIB Press Note dated 13th March 2020" and "Benefits under MEIS for any item/tariff line
    /HS Code currently listed in Appendix 3B, Table 2 (MEIS Schedule) will be available only up to 31.12.2020".
  Both found through the DGFT notification search (dgft.gov.in/CP/?opt=notification, Notification and Trade
  Notice categories). The PIB press note of 13 Mar 2020 was not fetched. RoDTEP schedule citation:
  Notification 32/2024-25 (Appendix 4R w.e.f. 10.10.2024), continued to 31 Dec 2026 by 41/2026-27 (already
  in src/lib/rodtep.ts and docs/DGFT_Notification_41_2026-27.pdf).
GATES (after 0bc386e): npx tsc -b clean; full vitest 76 files / 1609 tests passed;
  VITE_ALLOW_NO_SUPABASE=true npm run build clean. ESLint: FTASchemes.tsx 2 (baseline 3), api.ts 10
  (baseline 10); fta-savings.ts, indian-schemes.ts, types/index.ts and every test file 0.
OPEN ITEMS:
  1. R4 RESOLVED (29 Oct 2026, read-only query, see LIVE below): every hs_tariff_rates row has a source, so
     no destination loses its duty figure. Query was: select source, country_code, count(*) from
     public.hs_tariff_rates group by 1, 2 order by 1, 2;
  2. The "India (origin) import duty" line (fetchIndiaMFNRate, country_code IN) still shows a rate without a
     source check; it is not a destination figure and was outside the plan. Logged for a later pass.
  3. RoSCTL's current status is not established; the row only points to the DGFT portal.
  4. src/data/regulatory-db.ts and FEATURE-INVENTORY.md still describe "MEIS/RoSCTL" (docs only).
OWNER STEPS (checkpoint, Task 3): run the R4 query above; approve; clean `git archive HEAD` export plus
  .env.local and .vercel; `npx vercel --prod`; curl the live index-*.js and cmp with the export's
  dist/assets file; signed in: Trade Deals with no product chosen shows no 0.5% and no Rs 5,000, no "Net duty
  after FTA + RoDTEP", RoDTEP on its own line, MEIS reads "replaced by RoDTEP from 1 Jan 2021" with source
  links, RoSCTL a separate row; then `node scripts/live-state.mjs`. (All done, see LIVE below.)
LIVE (29 Oct 2026, owner approved: "deploy"):
  Frontend only. `vercel --prod` from a CLEAN `git archive HEAD` export of a7d94e1 (plus .env.local and
  .vercel), `npm ci`, build clean. Deployment dpl_8ue2RgYnL63o9CoQsHGroDvXcjW8
  (compilance-ddlwjtw0d-chandans-projects-8e0b4ca0.vercel.app). www.complianceos.co.in and
  complianceos.co.in both serve index-Bkb7AE5n.js; its SHA-256 is byte-identical to the export's
  dist/assets/index-Bkb7AE5n.js. No edge function and no migration; nothing written to the database.
  `node scripts/live-state.mjs` run after the deploy: changed since 0 files; functions 0 unknown, 6 stale
  (the owner's six edited, undeployed functions); uncommitted 8 source files (the owner's). LIVE_STATE.md
  is the generated output of that run, not hand-edited.
  R4 (read-only query on production hs_tariff_rates, before the deploy): source "WTO ADB 2023" - Australia
  5611, EU 5603, IN 5612, Japan 5611, UAE 5553, UK 5612, US 5612; source "trade.gov.in" - UAE 10. No row has
  an empty source, so no destination loses its duty figure through the source rule.
  Signed-in check (owner signed in earlier, isolated browser context; the assistant drove the page). Trade
  Deals, shipment value default Rs 10,00,000, no product chosen:
  PASS Landed Cost calculator: EU "No FTA in force with this destination; the importing country's standard
    (MFN) duty applies." plus "Needs your HS code: check Access2Markets (European Commission)". UK "India-UK
    CETA - In force; the preferential rate depends on the HS line..." plus "Needs your HS code: check the
    UK Trade Tariff (GOV.UK)". US "No FTA in force..." plus "Needs your HS code: check the Harmonized Tariff
    Schedule (USITC)". No duty percentages and no "Net duty after FTA + RoDTEP".
  PASS Rebate card: "RoDTEP rebate - Choose a product (HS code) to see the RoDTEP rate" (no 0.5%, no
    Rs 5,000). "MEIS: replaced by RoDTEP from 1 Jan 2021" with links to DGFT Notification 19/2015-2020
    (17 Aug 2021) and Trade Notice 03/2020-21 (15 Apr 2020). A separate "RoSCTL: check current rates on the
    DGFT portal" row.
  PASS Schemes list: MEIS "Replaced by RoDTEP"; RoSCTL "Check current rates" as its own entry.
  FINDINGS (minor, none blocks A-10; tracked in .planning/todos/pending/trade-deals-stale-footers.md):
  1. The rebate card footer still reads "RoDTEP rate sourced from DGFT Appendix 4R (Notification No. 32,
     wef 10.10.2024)..." while scheduled-HS rates cite Notification 41/2026-27. Stale wording.
  2. The calculator footer still reads "Rates are indicative..." though no rates are shown without an HS
     code. Stale wording.
  3. The "India (origin) import duty" line (fetchIndiaMFNRate) still shows a rate with no source check
     (open item 2 above).

## Release A-11 (29 Oct 2026): one price file, server-side price, Upgrade honest and in the sidebar - LIVE (29 Oct 2026) as razorpay-create-link (ab9e774) + index-CM6G11mb.js
Phase 1 plan 01-15 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), FIX-20 and FIX-21 (the
Upgrade part; the TReDS part shipped in A-8). ONE EDGE FUNCTION CHANGES (razorpay-create-link, with the new
shared file supabase/functions/_shared/plans.ts) and the frontend. No migration. No new secret or env var
(RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are still unset, so checkout still answers 503; see below).
CODE COMMITTED (not pushed; deployed from a clean `git archive HEAD` export of ab9e774, see LIVE below):
  Task 1 (tracer) plans file + server price + visible error:  8479f42 (tests + empty skeleton, 11 failing first), f3d7042 (implementation)
  Task 2 real features, honest wording, sidebar item:         0d666a8 (tests, 7 failing first), 3448d21 (implementation)
WHAT CHANGED:
  Single price source: supabase/functions/_shared/plans.ts exports CHECKOUT_PLANS, checkoutPlanById and
  formatInr. Names, prices, amounts, Razorpay descriptions and feature lists live only there; the Upgrade
  screen and razorpay-create-link both import it. Values and names are UNCHANGED (Growth Rs 2,999 = 299900
  paise, Enterprise Rs 9,999 = 999900 paise); they still wait for owner decision D2 (FIX-28, plan 01-17). Ids
  stay 'growth' and 'enterprise' byte for byte (companies_plan_check and razorpay-webhook depend on them).
  amountPaise is computed as priceInr x 100, so the two cannot disagree.
  razorpay-create-link (T-01-32): the request body is now { plan, callback_url }. The amount, description and
  notes.plan come from the server's list (checkoutPlanById). Any amount_paise a client still sends is ignored.
  A missing, unknown or non-string plan, or a body that is not JSON, returns 400 { error: 'Unknown plan' }.
  Auth, CORS, callback_url allow-list and the 503 branch are unchanged. razorpay-webhook is unchanged.
  Upgrade screen: sends only { plan, callback_url }. A failed checkout is now a visible banner (role=alert):
  a 503 reads "Payments are not set up yet." (no Retry); any other failure reads "Couldn't start the payment."
  with Retry. The server's text (which names the Razorpay secrets) goes to the console only.
  Sidebar: an "Upgrade" item (existing icon; Phase 2 owns icons) at the end of the main list opens the upgrade view.
  Wording: while VITE_ENFORCE_PAYWALL is not 'true' (it is unset in production) the page heading is "Plans"
  with "Every screen is open on every plan for now." and nothing says paying unlocks anything. With the flag
  'true' the old wording returns.
  Features (FIX-21): removed the three Enterprise lines with no code behind them (lender API access,
  multi-user company accounts, white-label deal packs). "Checklist with 40+ compliance items" is now
  "Compliance checklist for your product and markets" (the count is not fixed). "RoDTEP duty drawback
  calculator" is now "RoDTEP calculator" (RoDTEP is not duty drawback). The Enterprise Razorpay description
  no longer says "API access". Multi-user returns with PLAN-12. Enterprise now shows three lines.
VISIBLE TO PAYING USERS: the Enterprise card is shorter and two Growth lines are reworded; Upgrade appears in
  the sidebar for everyone; the page heading and note change while the paywall is off; a failed checkout now
  shows a message. The amount charged is the same list price as before for every honest request.
GATES (after 3448d21): npx tsc -b clean; full vitest 78 files / 1644 tests passed;
  VITE_ALLOW_NO_SUPABASE=true npm run build clean. ESLint: Upgrade.tsx 0 (baseline 1), Sidebar.tsx 0,
  Sidebar.test.tsx 0, Upgrade.test.tsx 0, plans.test.ts 0.
OPEN QUESTIONS FOR THE OWNER (answered 29 Oct 2026: KEEP BOTH, no code change):
  1. "Priority support" (Enterprise): a service promise, no code behind it. Owner: keep.
  2. "Custom product checklists" (Enterprise): no code found for it (RESEARCH A12). Owner: keep.
  Both stay on the Enterprise card as committed in 3448d21; nothing was removed, so no extra round. The
  landing page still has its own tiers (including "Priority support") until plan 01-16 moves it onto
  plans.ts; values and names wait for D2.
OWNER STEPS (checkpoint, Task 3), in this order:
  0. Answer the two questions above.
  1. Review and approve. Clean `git archive HEAD` export (plus .env.local and .vercel) so working-tree edits
     cannot ship.
  2. EDGE FUNCTION FIRST, from the export: `npx supabase functions deploy razorpay-create-link --project-ref
     gakmevnkyjldhzmfyyzq`; then in the repo `node scripts/live-state.mjs --record function razorpay-create-link`.
     Only razorpay-create-link is deployed; _shared/plans.ts rides with it. None of the six edited, undeployed
     functions (compliance-ai, contract-review, document-ocr, document-review, hs-checklist, hs-mismatch-check)
     is part of this release. Deploy the function BEFORE the frontend: the new frontend sends no amount_paise, and
     the old function answers that with 400 "Missing plan or amount_paise". (The old frontend works with the new
     function, which ignores the amount.)
  3. FRONTEND SECOND, from the export: `npx vercel --prod`; curl the live index-*.js and `cmp` it with the
     export's dist/assets file; expect identical.
  4. Signed in (isolated context): the sidebar shows Upgrade; the page says "Plans" and does not say paying
     unlocks anything; Enterprise lists no API access, multi-user or white-label. Clicking a plan either opens a
     Razorpay link for the listed price or shows "Payments are not set up yet." (no secret names). Today expect
     the 503 message, because the Razorpay secrets are not set.
  5. `node scripts/live-state.mjs`. (All done, see LIVE below.)
LIVE (29 Oct 2026, owner answered "keep both"):
  EDGE FUNCTION FIRST: razorpay-create-link deployed from a CLEAN `git archive HEAD` export of ab9e774;
  _shared/plans.ts rode with it. Recorded with `node scripts/live-state.mjs --record
  function razorpay-create-link` (ledger: deployedAt 2026-10-29T09:32:36Z, commit ab9e774; the ledger's
  "dirty" flag reflects the owner's uncommitted files in the repo, not the export). None of the six edited,
  undeployed functions was deployed. No migration; no secret or env var changed.
  FRONTEND SECOND: deployed to Vercel production. Deployment
  https://compilance-4fzh88zay-chandans-projects-8e0b4ca0.vercel.app. www.complianceos.co.in and
  complianceos.co.in both serve index-CM6G11mb.js; its SHA-256 is byte-identical to the built
  dist/assets/index-CM6G11mb.js (was index-Bkb7AE5n.js, Release A-10).
  `node scripts/live-state.mjs` run after the deploy: deployment compilance-4fzh88zay, source files changed
  since 0; razorpay-create-link live (1h ago); functions 6 stale (the owner's six edited, undeployed
  functions); uncommitted 8 source files (the owner's). LIVE_STATE.md is the generated output of that run,
  not hand-edited.
  Signed-in check (Meridian account):
  PASS Sidebar shows Upgrade.
  PASS Page heading "Plans" with "Every screen is open on every plan for now."; nothing says paying unlocks
    anything.
  PASS Growth Rs 2,999; Enterprise Rs 9,999 listing only "Everything in Growth", "Priority support" and
    "Custom product checklists" (no API access, multi-user or white-label).
  PASS Clicking "Upgrade to Growth" POSTs razorpay-create-link, which answers 503, and the page shows the alert
    "Payments are not set up yet." with no secret names. Expected: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are
    unset in production. A real Razorpay link at the server's price is checkable only once those are set.
NOT DONE / LATER: price values and names (D2, FIX-28, plan 01-17); landing page tiers (01-16); plan ids
  (PLAN-10); Razorpay secrets (owner, when payments go live).

## Release A-12 (29 Oct 2026): false landing claims removed, Auth.tsx deleted, WhatsApp claim removed, landing prices from plans.ts, CBAM declarant wording removed - LIVE (29 Oct 2026) as index-DNnOiLTY.js
Phase 1 plan 01-16 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), FIX-22, FIX-30, FIX-20.
FRONTEND ONLY: no edge function deploy needed (supabase/functions/_shared/plans.ts gained LANDING_TIERS, but
no edge function reads it; razorpay-create-link's CHECKOUT_PLANS are unchanged byte for byte apart from one
comment), no migration, no new secret or env var, nothing written to the database.
REMOVALS ONLY: no replacement claim or legal wording was written. Anything the lawyer supplies is applied
verbatim in a separate round (see OWNER STEPS 0).
CODE COMMITTED (not pushed):
  Task 1 (tracer) landing claims, tiers from plans.ts, Auth.tsx deleted:  7756f92 (tests + empty LANDING_TIERS skeleton, 12 failing first), f907bc0 (implementation + git rm Auth.tsx)
  Task 2 CBAM sentences that put the declaration on the exporter:         e36de5a (tests, 3 failing first), dd6f8f1 (implementation + hand-edited golden)
WHAT CHANGED:
  FIX-22 landing page (public, no sign-in): the Exporter tier's "Start 14-Day Trial" button now reads
  "Sign up" (there is no trial); "(Notif. 60)" is gone from the "RoDTEP Calculator" feature label; " · Hosted
  in India" is gone from the line under "Create Free Account" (the DB is in Singapore); the "Data in India" chip
  is gone from the footer chips. Nothing else on the page changed.
  FIX-22 Auth.tsx: deleted. It was not imported anywhere (tsc -b clean after the deletion) and carried "ISO
  27001" and "SOC 2 Type II" badges and "Data hosted in India · Enterprise-grade encryption at rest & in
  transit". The live sign-in is the modal inside LandingPage.tsx, which is unchanged.
  FIX-30: "WhatsApp Alerts" removed from the Exporter tier (WhatsApp sending is not live). The Settings
  WhatsApp test and notification preferences are unchanged.
  FIX-20: the landing pricing tiers moved into supabase/functions/_shared/plans.ts as LANDING_TIERS
  (LandingTier: key, name, priceInr, period, description, features, cta, recommended) and the page renders
  them with formatInr. Every price shown in the app now lives in plans.ts. Values unchanged: Free Rs 0
  forever, Exporter Rs 999 /month, CA / Professional Rs 2,499 /month; they DIFFER from CHECKOUT_PLANS (Growth
  Rs 2,999, Enterprise Rs 9,999) until owner decision D2 (FIX-28, plan 01-17), as the file's comment says.
  "Priority support" stays on the CA tier, matching the owner's A-11 answer for Enterprise (keep). The
  plans.ts and plans.test.ts comments now record that answer (they said "until the owner answers").
  FIX-22 CBAM (the declaration is the EU importer's, or its authorised declarant's, obligation):
  - Gate reason (src/lib/api.ts): now "CBAM scope: HS <code> (<sector>)." followed by the existing emissions /
    levy text from A-9. The predicate after the sector was deleted in full (see the lawyer list).
  - Gate CBAM block (Shipments.tsx): the submission instruction is deleted; the penalty sentence is left exactly
    as it was, for the lawyer.
  - CBAM supplier report (src/lib/cbam-report.ts): the section heading now reads "Operator of Installation".
    GOLDEN src/lib/__snapshots__/cbam-report/q3-2026.html edited BY HAND (line 66, same one-line change; never
    vitest -u); the rest of the golden is byte-identical and the escape tests are unchanged.
VISIBLE TO USERS: public visitors see the four landing removals above and the "Sign up" button label; signed-in
  users see the shorter Gate CBAM reason and CBAM block; the CBAM report's section heading changes. Prices
  shown are unchanged in value.
GATES (after dd6f8f1): npx tsc -b clean; VITE_ALLOW_NO_SUPABASE=true npm run build clean; full vitest
  79 files / 1664 tests passed with --maxWorkers=4. Plain `npx vitest run` (12 workers) passed every test but
  twice timed out the 10 s beforeAll `await import('./App')` in App.save-state.test.tsx (and once also
  App.checklist-save.test.tsx) while the machine sat at ~80% CPU; both files pass alone and with 4 workers, and
  this release does not change App's import graph beyond LandingPage importing plans.ts. ESLint at or below
  baseline: LandingPage.tsx 2 (2), api.ts 10 (10), Shipments.tsx 11 (11), cbam-report.ts 0, plans.ts 0, and 0 for
  LandingPage.test.tsx, plans.test.ts, gate-lines.test.ts, cbam-report.test.ts, Shipments.test.tsx.
FOR THE LAWYER (owner to forward; nothing below was rewritten by us):
  A. Removed text, verbatim, with where it was (line numbers at 1b6b231, before this release):
    1. src/components/LandingPage.tsx:509  "Start 14-Day Trial"  (button; now "Sign up", a label naming the action)
    2. src/components/LandingPage.tsx:453  "RoDTEP Calculator (Notif. 60)"  (now "RoDTEP Calculator")
    3. src/components/LandingPage.tsx:594  "DGFT · ICEGATE · GST Portal · AES-256 · Hosted in India"  (now ends at "AES-256")
    4. src/components/LandingPage.tsx:608  chip "Data in India"  (chips now "AES-256", "DPDP Act")
    5. src/components/LandingPage.tsx:507  "WhatsApp Alerts"  (Exporter tier feature)
    6. src/components/Auth.tsx:227 "ISO 27001", :233 "SOC 2 Type II", :266 "🇮🇳 Data hosted in India · Enterprise-grade encryption at rest & in transit"  (file deleted; it was never shown)
    7. src/lib/api.ts:1080  "requires EU Carbon Border Adjustment report — file via EU CBAM portal before customs clearance"  (Gate reason; now "CBAM scope: HS <code> (<sector>).")
    8. src/components/views/Shipments.tsx:842  "Submit embedded emissions declaration via EU CBAM portal before customs clearance."
    9. src/lib/cbam-report.ts:140  "Declarant (Supplier / Operator of Installation)"  (now "Operator of Installation")
  B. CBAM wording still in the app, unchanged, for the lawyer to review:
    1. src/components/views/Shipments.tsx:842  "Non-compliance: penalty up to 3× carbon price per tCO₂e."  (Gate CBAM block)
    2. src/components/views/Shipments.tsx:818  heading "EU CBAM Required — <sector>"  (Gate CBAM block)
    3. src/components/views/Shipments.tsx:1491  "CBAM Notice: This destination has active CBAM requirements. Ensure carbon emissions data is prepared."
    4. src/components/views/Dashboard.tsx:125-127  banner "Your EU export now has a carbon levy" / "The EU charges a carbon tax on your product type from Jan 2026. You need emission data from suppliers." / "Set up CBAM compliance →"
    5. src/lib/deal-pack.ts:287  "Embedded emissions declaration required. Verified carbon data must be provided to EU importer before shipment."  (deal pack "Requirement")
    6. src/utils/risk-scoring.ts:55  recommendation "Register with authorized CBAM declarant in destination country"
    7. src/lib/cbam-report.ts:168  report declaration paragraph "The undersigned declares that the specific embedded emissions stated above ... is provided to the EU importer / authorised CBAM declarant for the purpose of its quarterly CBAM report."
  C. Landing claims NOT decided, left exactly as they are:
    1. "AES-256"  (LandingPage.tsx:560 line and :574 chip)
    2. "DPDP Act"  (LandingPage.tsx:574 chip)
    3. "DGFT · ICEGATE · GST Portal"  (LandingPage.tsx:560)
    4. "Free for your first shipment. No credit card required." (LandingPage.tsx:378) and "Free for your first
       shipment. No card, no commitment." (:553), deferred with decision D1.
OWNER STEPS (checkpoint, Task 3), in this order:
  0. If the lawyer's replacement wording for any item above is ready, paste it exactly as written, naming the
     location for each text. It is applied character for character, the gates are re-run, it is committed, and
     this checkpoint comes back before you deploy. Otherwise reply "removals only".
  1. Review and approve. Clean `git archive HEAD` export (plus .env.local and .vercel) so working-tree edits
     cannot ship. FRONTEND ONLY: `npx vercel --prod` from the export. No edge function, no migration.
  2. curl the live index-*.js and `cmp` it with the export's dist/assets file; expect identical.
  3. Public (no sign-in): https://www.complianceos.co.in/ shows no trial, no India hosting or data-in-India
     claim, no "Notif. 60", no WhatsApp alerts; prices unchanged in value (Rs 0 / Rs 999 / Rs 2,499).
  4. Signed in (isolated context): the Gate on an EU steel shipment says the HS is in CBAM scope and does not
     tell you to file a declaration.
  5. `node scripts/live-state.mjs`. (All done, see LIVE below.)
LIVE (29 Oct 2026, owner replied "removals only"; no lawyer wording applied):
  FRONTEND ONLY: deployed to Vercel production from a CLEAN `git archive HEAD` export of 32186b3. Deployment
  https://compilance-4zune6jhy-chandans-projects-8e0b4ca0.vercel.app. www.complianceos.co.in and
  complianceos.co.in both serve index-DNnOiLTY.js; its SHA-256 is byte-identical to the built
  dist/assets/index-DNnOiLTY.js (was index-CM6G11mb.js, Release A-11). No edge function deployed; no
  migration; no secret or env var changed.
  `node scripts/live-state.mjs` run after the deploy: frontend built 29 Oct 2026 3:50 pm, deployment
  compilance-4zune6jhy, source files changed since 0; functions 0 unknown / 6 stale (the owner's six edited,
  undeployed functions, expected). LIVE_STATE.md is the generated output of that run, not hand-edited.
  Public check (fresh isolated signed-out context, https://www.complianceos.co.in/):
  PASS Page text contains none of "14-Day", "Trial", "Hosted in India", "Data in India", "Notif. 60",
    "WhatsApp".
  PASS "Sign up" present on the Exporter tier.
  PASS Tier prices Rs 0 / Rs 999 / Rs 2,499 (unchanged in value, now rendered from LANDING_TIERS).
  Signed-in check (Meridian account, shipment MTA/EU/2624, EU steel, Run Compliance Check):
  PASS Neither "file via EU CBAM portal" nor "Submit embedded emissions declaration" appears.
    Remaining CBAM lines: "EU CBAM Required — Iron and steel" and "CBAM Notice: This destination has active
    CBAM requirements. Ensure carbon emissions data is prepared." (both on the lawyer list, B2 and B3).
    NOTE: the new "CBAM scope: HS ... (sector)." reason was not visible, because this shipment's gate is
    BLOCKED and conditional reasons are hidden under BLOCKED. That is the already-logged todo
    .planning/todos/pending/gate-cbam-emissions-hidden-when-blocked.md, not a regression of this release;
    the removal itself passes.
NOT DONE / LATER: lawyer replacement wording for any item on the list above (applied verbatim when supplied);
  price values and names (D2, FIX-28, plan 01-17); "Free for your first shipment" (D1); the CBAM reason
  hidden under a BLOCKED gate (todo above).

## Release A-13 (29 Oct 2026): checklist tick kept on refresh or close, failed product-and-markets load shown with Retry, Gate and CBAM estimator weight per HS line - LIVE (29 Oct 2026) as index-phmjmhjt.js
Phase 1 gap closure plans 01-18, 01-19, 01-20 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims),
FIX-24, FIX-04, FIX-17. The name A-13 was planned for FIX-28 in plan 01-17; FIX-28 moved to Phase 7 with no
release, so the gap-closure release takes the name.
FRONTEND ONLY: no edge function, no migration, no new secret or env var, nothing written to the database by
the release. The six uncommitted supabase/functions edits are not part of it.
CODE COMMITTED (not pushed), RED then GREEN per task:
  01-18 FIX-24 Task 1 (tracer) pagehide keepalive flush:        9f9d82a (tests), bb889e2 (implementation)
  01-18 Task 2 hidden-tab keepalive flush:                      a77dbcf (test), 5d0b840 (implementation)
  01-18 Task 3 cleanup flush, company change, bail:             c6291ad (tests), 3d9a4ea (implementation)
  01-19 FIX-04 Task 1 (tracer) Dashboard alert with Retry:      35ce642 (tests), 8b94d02 (implementation)
  01-19 Task 2 PGRST116, rejection, no-company (IN-06):         7d153f7 (tests), 55f364b (implementation)
  01-19 Task 3 Settings alert with Retry:                       9110292 (tests), b07d66b (implementation)
  01-20 FIX-17 Task 1 (tracer) one per-HS weight rule:          19550fa (tests), a3bbd4e (implementation)
  01-20 Task 2 "no line with HS" reason on the Gate:            91630e7 (tests), 3153eb5 (implementation)
  01-20 Task 3 Gate headline sum, estimator weights and reason: 2937966 (tests), 29b2d43 (implementation)
WHAT CHANGED:
  FIX-24 (Checklist): a tick made inside the 400 ms save window and followed at once by a refresh, a close or a
  hidden tab is now sent by a keepalive request (same row and conflict key as the normal save, sent on pagehide
  and when the tab becomes hidden), so it is still there after the reload. Leaving the screen sends a waiting
  save through the normal path for the company it was made for. A save left pending by a company change is run
  again for the new company instead of dropped, and never goes out under the old company. A save that cannot
  run no longer leaves the screen on "Saving".
  FIX-04 (Dashboard, Settings): a failed or rejected read of the saved product and markets now shows the alert
  "Couldn't load your product and markets." with Retry, in place of the default product and markets. Only
  "no row saved yet" (PGRST116) keeps today's behaviour. A failed read never applies the local backup and never
  writes. Retry runs one read. IN-06: a profile with no company is no longer left on "loading shipments".
  FIX-17 (Gate, Risk Score CBAM estimator): one per-HS invoice weight rule (hsLineWeights) is used by both. Each
  invoice line counts for at most one HS code; the weight sent for a code is the weight of its own lines, not the
  whole invoice. The estimator books one declaration row per CBAM line. The Gate headline CBAM figure is the sum
  over the CBAM lines and is shown only when every CBAM line has one. When the issued invoice has no line with
  the HS code, both surfaces say so instead of showing a figure.
VISIBLE TO USERS (only these):
  - the new alert with Retry on a failed product-and-markets read (Dashboard and Settings);
  - the new "no line with that HS" text on the Gate and in the estimator's weight column;
  - per-HS weights in that column when a shipment has more than one CBAM code;
  - corrected CBAM figures on multi-line invoices (the weight is the CBAM line's, not the whole invoice's);
  - a shipment whose only invoice line has no HS code shows no CBAM figure on either surface and says the
    issued invoice has no line with that HS.
  A ticked checklist item that used to be lost on a quick refresh is now kept; nothing else on Checklist changes.
GATES (on HEAD 29b2d43, all plans combined): npx tsc -b clean (no "error TS"); npx vitest run --maxWorkers=4
  80 files / 1728 tests passed; VITE_ALLOW_NO_SUPABASE=true npm run build clean, repo build index-phmjmhjt.js
  (reference for the byte comparison); ESLint at baseline: App.tsx 16 (16), api.ts 10 (10), CBAMReadiness.tsx
  2 (2), 0 for every other changed file including App.settings-load.test.tsx. Clean export of HEAD built and
  tested in %TEMP%\cos-a13 (npm ci, vitest, build; the bundle contains the new alert text, "keepalive" and
  "has no line with HS").
OWNER STEPS (in this order, one reply):
  1. Deploy (PowerShell, one line):  cd $env:TEMP\cos-a13; vercel --prod
  2. Reply "deployed: <deployment URL>; accept" or "deployed: <deployment URL>; keep open" (SC4 question below).
  3. Nothing else: the executor compares the live bundle and runs the signed-in checks in the owner's browser
     session (the owner signs in by hand only if it has expired).
KNOWN LIMITATIONS FOR OWNER (ROADMAP success criterion 4; status: ACCEPTED by the owner, 29 Oct 2026). The Gate and the CBAM
  estimator now use the same weight for every CBAM line and agree for every EU shipment the estimator lists.
  Two cases still differ:
  1. An EU shipment whose own HS code is outside CBAM but whose invoice has a CBAM line gets a Gate figure and
     no estimator row (the estimator lists a shipment only when its own HS is in CBAM scope; classifying by
     invoice lines would change the estimator's table and KPIs).
  2. A Gate check run before the invoice line figures have loaded covers only the shipment's own HS.
  "accept": recorded as known limitations accepted by the owner, SC4 met with them. "keep open": SC4 recorded as
  met for every shipment the estimator lists and partial for these two cases, with todo
  .planning/todos/pending/cbam-estimator-scope-by-invoice-lines.md for a later phase. Either answer ships the
  same code.
  OWNER'S ANSWER (29 Oct 2026), verbatim: "accept". The two cases above are recorded as known limitations
  accepted by the owner, and ROADMAP success criterion 4 (Gate and estimator agree on the CBAM figure) is
  recorded as met with those two accepted limitations. Todo cbam-estimator-scope-by-invoice-lines.md stays in
  pending as the record of what a later phase could change.
LIVE (29 Oct 2026, owner replied "deployed" and "accept"):
  FRONTEND ONLY: deployed to Vercel production from the clean `git archive HEAD` export in %TEMP%cos-a13 (export
  HEAD c834060; src/ identical to 29b2d43, the gated HEAD). Deployment
  https://compilance-fouq419yl-chandans-projects-8e0b4ca0.vercel.app (inspect id DUYb7mrm5CKE5RbbE4e81rJxFVX7),
  aliased to https://www.complianceos.co.in. No edge function deployed; no migration; no secret or env var changed.
  Live bundle (HR-6): www.complianceos.co.in and complianceos.co.in both serve assets/index-phmjmhjt.js. SHA-256
  of the live file a5c5ab217898e1a2239ab5bd40a15183b7068b125e9b86a623ae64f7c5a68725; `cmp` against the repo
  reference build dist/assets/index-phmjmhjt.js: identical (www and apex). The live bundle contains "keepalive"
  (1) and "has no line with HS" (2).
  `node scripts/live-state.mjs` run after the deploy (read-only): frontend built 29 Oct 2026, 9:44 pm, deployment
  compilance-fouq419yl, source files changed since 0; functions 0 unknown / 6 stale (the owner's six edited,
  undeployed functions, expected). LIVE_STATE.md is the generated output of that run, not hand-edited.
  Signed-in checks (owner's own browser session, Meridian account; no login file read, no sign-in performed):
  a. FIX-24 PASS. Checklist, EU tab, "CBAM registry registration (via importer)" was unticked; ticked by click and
     reloaded 50 ms later (inside the 400 ms window). After the reload it was ticked (5 of 35; gone from "Open
     items", checked under "All items"). A POST to checklist_progress (on_conflict upsert, 200) was seen. Then
     unticked, waited 3 s, reloaded: unticked, 4 of 35. Net zero; account data restored.
     This is also the live result of the plan 01-18 unload backstop (see NOT DONE): the tick-then-reload within
     the debounce persisted.
  b. FIX-04 PASS (success path). Dashboard shows the account's own product "Steel & Iron Products - 3 markets",
     tiles populated (RoDTEP Rs 1.7 L, Risk MEDIUM 54/100, 8 active shipments), and no "Couldn't load your
     product and markets." alert; user_settings GET returned 200. The failure path was not induced live (no
     request blocking available); it is covered by src/App.settings-load.test.tsx.
  c. FIX-17 NOT OBSERVABLE LIVE (no regression seen). Gate on MTA/EU/2624 (HS 73043111, the only EU shipment in
     'preparing', the only state with a Run Compliance Check button) = BLOCKED; it shows "EU CBAM Required - Iron
     and steel" and no emissions figure; no climatiq-emissions request was made during the run, consistent with
     2624 having no invoice net weight. Risk Score estimator: HS 73043111, Iron and steel, 5 EU consignments,
     invoice weight cell "Weight needed: enter net weights on the shipment's invoice (4 of 5)"; "Generate Q3 2026
     declaration" is off until every consignment has net weights. Both surfaces show no figure for 2624 (they
     agree on "no figure"). The per-HS weight equality could not be exercised on live data: the demo account has
     no multi-line or weighted EU invoice on a non-blocked preparing shipment, and the BLOCKED gate hides CBAM
     reasons (existing todo gate-cbam-emissions-hidden-when-blocked.md). The per-HS rule is covered by the 01-20
     unit tests (steel + textile 12,000 kg on both surfaces). Recorded as unit-tested only, NOT as a live PASS.
  Side effect: running the Gate PATCHed the 2624 shipments row (the gate result write, existing behaviour, same as
  the A-12 check).
NOT DONE / LATER: Risk Score, Alerts, Checklist and Trade Deals still take the default product and markets after
  a failed settings read, with no message (todo .planning/todos/pending/settings-read-failure-other-views.md);
  a blank-HS invoice line is attributed to no code on either surface (both say the issued invoice has no line
  with that HS); the unload network-ordering case of plan 01-18 (an older in-flight save delivered after the
  keepalive) cannot be reproduced on demand, its backstop is the live tick-then-refresh check (result: check a
  above, PASS); the Gate-vs-estimator weight equality on a live multi-line EU invoice (check c, unit-tested only);
  the CBAM reason
  hidden under a BLOCKED gate (todo gate-cbam-emissions-hidden-when-blocked.md); a product or market change made
  in Settings while the first read is still in flight can be replaced by that read's answer (unchanged).

## Release A-14 (29 Oct 2026): Settings product and markets locked until the saved choice loads, no save over the saved row after a failed or slow read - LIVE (29 Oct 2026) as index-Bms9IYGR.js
Phase 1 gap closure plan 01-22 (.planning/phases/01-a-quick-fixes-honest-screens-and-claims), FIX-04, the last
01-VERIFICATION gap (the 01-19 must-have) and review finding CR-01. Release plan: 01-23.
FRONTEND ONLY: no edge function, no migration, no new secret or env var, nothing written to the database by
the release. The six uncommitted supabase/functions edits are not part of it.
CODE COMMITTED (not pushed), RED then GREEN per task:
  01-22 FIX-04 Task 1 (tracer) App refuses saves until the saved choice has loaded: 3979033 (tests), 98ce24a (implementation)
  01-22 Task 2 Settings options locked with a reason, App guard test:                5b21bbd (tests), 7648566 (implementation)
WHAT CHANGED:
  Before this release, after a failed read of the saved product and markets, a click on a product or market in
  Settings saved the in-code default product and markets plus that click over the user's saved row. The RED test
  of plan 01-22 caught exactly that. With a saved row of steel / EU, UAE, Japan and a failed read, one click on
  the "textiles" product sent two upserts:
    { company_id: 'co-1', selected_product: 'steel',    selected_countries: ['EU','UAE','Japan'] }
    { company_id: 'co-1', selected_product: 'textiles', selected_countries: ['EU','UAE','Japan'] }
  A click made while the first read was still in flight did the same.
  Now the App refuses to save a product or market change until the saved choice has loaded (the read, or its
  Retry, succeeded). Settings still shows every product and market option, but locked (dimmed, not clickable),
  with the line "You can change your product and markets once your saved choice has loaded." under the Product
  Category heading, until the read or its Retry succeeds. The lock lifts on the first successful read; after
  that one edit gives exactly one save on top of the saved values. Onboarding is unchanged (it saves the user's
  explicit full choice), and so is the no-row restore from the local backup.
  This reverses the 01-19 choice "options stay clickable" after a failed read: it is a temporary lock that gives
  its reason, and nothing is removed (HR-12). It is a planner decision the owner can ask to change.
VISIBLE TO USERS (only these): the locked options and the lock line in Settings while the saved product and
  markets have not loaded or failed to load. Nothing changes for a user whose read succeeds.
GATES (on HEAD 7648566): npx tsc -b clean (no "error TS"); npx vitest run --maxWorkers=4 81 files / 1735 tests
  passed; VITE_ALLOW_NO_SUPABASE=true npm run build clean, repo build index-Bms9IYGR.js and Settings chunk
  Settings-DHznZ-Io.js (the references for the byte comparison; Settings is a lazy chunk, so both files are
  compared); ESLint at baseline: App.tsx 16 (16), 0 for App.settings-load.test.tsx, App.settings-guard.test.tsx,
  Settings.tsx and Settings.test.tsx. Clean export of HEAD built and tested in %TEMP%\cos-a14 (npm ci, vitest,
  build; the bundle contains the lock line and the load-failure alert text).
OWNER STEPS:
  1. Deploy (PowerShell, one line):  cd $env:TEMP\cos-a14; vercel --prod
  2. Reply "deployed: <deployment URL>".
  3. Nothing else: the executor compares the live bundle and Settings chunk and runs the signed-in checks in the
     owner's browser session (the owner signs in by hand only if it has expired).
NOT DONE / LATER:
  - Risk Score, Alerts, Checklist and Trade Deals still take the default product and markets after a failed
    read, with no message (todo .planning/todos/pending/settings-read-failure-other-views.md). None of them
    writes user_settings. Checklist ticks are saved to checklist_progress under selectedCountries[0], which
    after a failed read is the default market. Same todo. Owner-accepted limitation.
  - The failure path is unit-tested (src/App.settings-load.test.tsx, src/App.settings-guard.test.tsx) and was
    also induced live with a fetch-rejecting init script (check c in LIVE below).
  - The Release A-13 item "a product or market change made in Settings while the first read is still in flight
    can be replaced by that read's answer" is now closed: the options are locked until the read lands.
LIVE (29 Oct 2026, owner replied "deployed"):
  FRONTEND ONLY: deployed to Vercel production from the clean `git archive HEAD` export in %TEMP%\cos-a14 (export
  HEAD 64a1bcd; src/ identical to 7648566, the gated HEAD). Deployment
  https://compilance-jl3x4hyy5-chandans-projects-8e0b4ca0.vercel.app (inspect
  https://vercel.com/chandans-projects-8e0b4ca0/compilance-os/BCYk3z6jAimFMUKbmbLsUGqmmSMa), aliased to
  https://www.complianceos.co.in. No edge function deployed; no migration; no secret or env var changed.
  Live bundle (HR-6): www.complianceos.co.in and complianceos.co.in both reference assets/index-Bms9IYGR.js.
  `cmp` against the repo reference build: index-Bms9IYGR.js identical and Settings-DHznZ-Io.js identical, on www
  and on apex (4 of 4 compares identical). (The export's own local build differs, as it has no .env.local; the
  reference is the repo build, as in A-13.)
  `node scripts/live-state.mjs` run after the deploy (read-only): frontend built 29 Oct 2026, 11:07 pm,
  deployment compilance-jl3x4hyy5, source files changed since 0; functions 0 unknown / 6 stale (the owner's six
  edited, undeployed functions, expected). LIVE_STATE.md is the generated output of that run, not hand-edited.
  Signed-in checks (owner's own browser session, Meridian account; the DevTools session had expired and the owner
  signed in by hand; no login file read, no sign-in performed by the executor or orchestrator):
  a. FIX-04 success path PASS (read only). Dashboard "Steel & Iron Products - 3 markets", no "Couldn't load your
     product and markets." alert. Settings: no load alert, no lock line, 0 elements matching
     [data-testid^="product-"] or [data-testid^="country-"] with aria-disabled="true".
  b. Edits still save, net zero, PASS. Before: markets EU, US, UK checked (UAE, Japan, Australia unchecked),
     product steel (aria-pressed true), Dashboard 3 markets. UAE turned on, "Saved"; UAE turned off, "Saved"; no
     save-error banner. Network: two POST /rest/v1/user_settings?on_conflict=company_id, both 200. After a
     cache-bypassing reload: Dashboard 3 markets, checked markets EU, US, UK, product steel: equal to before.
     The product was never changed.
  c. FIX-04 failure path, induced LIVE, PASS. The chrome-devtools tooling has no URL-block primitive, so the
     failure was induced with a navigate_page init script that wraps window.fetch: a GET to
     */rest/v1/user_settings* is rejected while window.__blockUS is true, and any non-GET to user_settings is
     rejected and logged to window.__usWrites (so no production write was possible even if the guard failed).
     This is "induced live by a fetch-rejecting init script (equivalent to blocking */rest/v1/user_settings*)".
     With the block on, after a reload and opening Settings: the alert "Couldn't load your product and markets."
     with Retry showed; the lock line "You can change your product and markets once your saved choice has
     loaded." showed; 15 of 15 product and market options were on screen, all aria-disabled="true". Clicking
     Japan left aria-checked "false"; __usWrites was [] (no user_settings write attempted); no "Saving" and no
     "Couldn't save" banner. Then __blockUS = false and Retry: alert gone, lock line gone, 0 locked, markets EU,
     US, UK and product steel (the account's own selection); __usWrites still []. The page was reloaded without
     the script.
  Production data is unchanged: markets EU, US, UK; product steel.

## Release B-1 (3 Nov 2026): design system and ?demo preview, nothing live changes - LIVE (3 Nov 2026) as index-DhqI_iJQ.js; owner APPROVED the ?demo preview (3 Nov 2026), gate for Release B-2 is open
Phase 2 plans 02-01 to 02-09 (.planning/phases/02-b-design-system), DS-01 to DS-09 as shared components shown in
the preview. Decisions that apply to B-1: D-13 to D-16 (preview first, live look unchanged), D-21 to D-23 (one
page title, generated documents untouched, selected cards use a dark border). Release plan: 02-10.
FRONTEND ONLY: no edge function, no migration, no secret or env var, no database write. One new dependency,
lucide-react 1.57.0 (ISC licence, exact pin), which the owner verified before install (plan 02-02). The six
uncommitted supabase/functions edits and the untracked files are not part of it.
CODE COMMITTED (not pushed), RED then GREEN per task (phase base da39041, gated HEAD 53d2a24, 56 commits):
  02-01 tokens, ds.css, date and money helpers, lazy ?demo tracer:
        bf021c9 / 5dd45e6 (tracer), aa889b2 / 2b860e6 (helpers), 2f702bc / a16b113 (tokens and ds.css)
  02-02 icons: 377f47a (lucide-react 1.57.0), 596b5aa / b2a8798 (DsIcon), b2fe734 / b677f3f (sidebar icons)
  02-03 Button, Badge and chips, Banner and SaveStatus: 1ea3850 / 6c69468, 06a2aed / b994cea, 50d0b2c / 562b68d
  02-04 DataTable and RecordCard: 52e85e5 / f0ec427, cc5d3ae / be18728
  02-05 PageHeader, StatStrip, Skeleton, EmptyState: 3edc2af / 90dc0c1, 446211d / 12b0ad2, db402c4 / 2fd5504
  02-06 DateInput, fields, OptionCard, Dialog: e2d0aac / 97c625a, 4eb1fd7 / 88b3728 (+ b6e4a56),
        7fee2d3 / e4d555e (+ c804621)
  02-07 read-only scope, usage meter, Locked card, sidebar item: afca223 / d0d1cdf, efb8fce / a2a879e,
        d3f122b / 81784b1, cea33b5 / 15a0357
  02-08 BRC / FIRC pilot at ?demo=brc: a224d93 / ea19beb, 1ad9856 / 96d895a, 74e28af / ee5bce0
  02-09 ?demo preview page, noindex rule, guards: 5e2ca63 / 42174f8, 23b50d1 / 4720129, 11eb119 / db85f1f,
        53d2a24 (no links to ?demo)
WHAT CHANGED, in plain words: a new ?demo page shows every part of the new design system with made-up Meridian
  data (12 sections: colours and fonts, buttons, badges and chips, money and dates, page headers and stat
  strips, tables and phone cards, loading / empty / error / saving states, plan and role examples, form
  controls and option cards, the sidebar), plus the BRC / FIRC screen restyled at full width and at phone width
  (?demo=brc, with a "Preview state" switch). The live app's screens, fonts and colours do not change; only the
  ?demo URL is different. The live main CSS file stays index-DOXyQZ4Z.css, byte for byte.
  Decisions to look at during the review:
  - en dash for "still loading" and em dash for "no value" (one constant, PENDING, to change);
  - the default Retry label stays "Retry" on old screens; the new screens say "Retry loading" / "Retry saving";
  - the date picker button shows "Pick a date" beside the icon;
  - stat cells use 12px padding on phones (the spec said 16px);
  - the font link lives inside the preview, so the live pages load no new font file;
  - window.confirm stays on the other screens until their Phase 2.2 batch (RESEARCH Open Question 5);
  - the GateStamp's "05 JUL 26" stays as artwork (Open Question 6).
VISIBLE TO USERS: nothing. The ?demo page is not linked from anywhere, carries noindex (meta tag and the
  X-Robots-Tag header from vercel.json) and holds no real data.
GATES (on HEAD 53d2a24): npx tsc -b clean (no "error TS"); npx vitest run --maxWorkers=4 105 files / 2378 tests
  passed (0 failed); VITE_ALLOW_NO_SUPABASE=true npm run build clean, repo build index-DhqI_iJQ.js,
  Preview-fyggWhLm.js, BRCDemoPage-DGC1mpo5.js, Preview-CtamLGfI.css (the ds styles) and index-DOXyQZ4Z.css
  (the references for the byte comparison; Preview and BRCDemoPage are lazy chunks, so every file is compared);
  ESLint 0 on all 70 files Release B-1 added or changed. D-16 diff (git diff --name-status da39041 HEAD -- src
  index.html vercel.json package.json package-lock.json): 75 entries, only the allowed set (6 modified:
  package.json, package-lock.json, src/lib/money.ts, src/lib/money.test.ts, src/main.tsx, vercel.json; 69 added,
  all under src/components/ds, src/theme/ds.ts, src/theme/ds.test.ts, src/lib/date.ts, src/lib/date.test.ts,
  src/lib/glyphs.ts, src/test/viewport.ts); no change to index.html, src/index.css, src/theme/index.ts or any
  live component. The repo build's index-DOXyQZ4Z.css is byte-identical to the live file (cmp clean). Clean
  export of HEAD built and tested in %TEMP%\cos-b1 (see the SUMMARY for the export results).
OWNER STEPS:
  1. Deploy (PowerShell, one line):  cd $env:TEMP\cos-b1; vercel --prod
  2. Reply "deployed: <deployment URL>".
  3. After the executor's checks, open https://www.complianceos.co.in/?demo on a desktop window about 1280px
     wide and on your phone, go through the numbered review list below, and reply "approved" or list changes
     by item number. Release B-2 is not started without "approved".
OWNER REVIEW LIST (reply OK or what to change, by number):
  1. Colours (section 1): green done, amber needs you, red breach, grey information, teal only on buttons, links
     and the active sidebar item. No orange, no purple, no gradients.
  2. Fonts (section 1): body text in IBM Plex Sans, numbers in Space Grotesk; the 1111 and 8888 rows line up digit
     for digit; the rupee sign looks the same as the text around it in both fonts (if not, the fallback is to
     print INR).
  3. Buttons and badges (sections 2-3): one teal primary per area; badges only for status; countries as grey
     2-letter chips, no flags.
  4. Money and dates (section 4): ₹1.03 L and ₹2.4 Cr stay on one line; dates read like 15 Jul 2026; the date
     field takes 15/07/2026 and refuses 31/02/2026; the button beside it reads "Pick a date".
  5. Loading dash: a stat still loading shows the short dash, a missing value shows the long dash. Keep this, or
     use one dash for both?
  6. Stat strip (section 6) on your phone: 2 by 2, each figure on one line, nothing cut off.
  7. Table and cards (section 7): a dense table on desktop; one bordered card per record on the phone.
  8. States (section 8): loading, empty with a next step, error with "Retry loading", Saving / Saved / Couldn't
     save. Older screens keep the word "Retry" on their button until each is restyled; is that fine?
  9. Plan and role (section 9): the Locked card shows what the feature does and "Upgrade plan", no price, no
     plan name; the usage meter shows the dash while loading, turns amber at 80% and red at the limit with a
     clear sentence (the slider changes the limit from 10 to 3 on its last step); switching the role to Viewer
     greys the write buttons and shows "View only - ask the owner".
  10. Selected option card (section 10): dark 2px border with a tick, not teal (D-23).
  11. Sidebar (section 11): light grey, dark text, every item its own icon, the active item teal with a thin bar;
      "Regulatory Updates" in the 160px strip is cut with an ellipsis and does not wrap.
  12. BRC / FIRC (section 12 and ?demo=brc, desktop and phone): one title "BRC / FIRC" with no second title above
      it (this is how live screens will look once the top bar hides its title there, D-21); totals per currency;
      "Realise by" shows both dates where the period is unsettled; the FEMA note in a grey box with its wording
      unchanged; Add, Edit and Delete (with the "Delete this record?" box) all work; on the phone the form fills
      the screen and no content spills sideways.
  13. Long text on the phone: long labels in the sidebar, the usage meter and the Locked card wrap or truncate
      cleanly.
KNOWN LIMITATIONS FOR OWNER (seen in the browser by the orchestrator before this release; not fixed in B-1, to
  be fixed in Release B-2 planning unless you say otherwise; they only affect the ?demo pages). Please also
  judge them while you review items 12, 7 and 8:
  a. BRC / FIRC ledger width (item 12): at ?demo=brc the ledger table is 1179px wide at every desktop width but
     its frame is at most 1136px, so it scrolls sideways and the Delete action is clipped, even at 1280px.
     Widest columns: Invoice no 212px, Realise by 199px, Actions 148px.
  b. Icons in banners (item 8): the info and alert icons centre vertically on multi-line text instead of lining
     up with the first line.
  c. Phone cards (items 7 and 12): the "Realise by" label wraps onto two lines.
  d. Preview state radios on ?demo=brc, and the Role example radios in section 9, are small (13px radio with 12px
     text). Demo-only controls, not part of the design system.
  e. The usage-meter loading text uses the short dash ("- of -"); the spec drew the long dash (item 5).
  f. The ?demo=brc and section 12 frame are same-origin and hold fictional rows. vercel.json sets no
     X-Frame-Options; if one is ever added, ?demo must be exempted.
NOT DONE / LATER:
  - Release B-2 (theme live, emoji and flags removed on every screen, light sidebar with distinct icons, TopBar
    title hidden where PageHeader owns the h1 per D-21, BRC / FIRC live) and the D-19 batches wait for the
    owner's approval of this preview.
  - Generated documents in src/lib stay untouched (D-22).
  - No legal or claim wording was written (HR-10); the FEMA note on the BRC pilot keeps its existing wording.
LIVE (3 Nov 2026, owner replied with the deploy output of `cd $env:TEMP\cos-b1; vercel --prod`):
  FRONTEND ONLY: deployed to Vercel production from the clean `git archive HEAD` export in %TEMP%\cos-b1 (export
  HEAD 6b8c3d5; src/ identical to 53d2a24, the gated HEAD: `git diff --name-only 53d2a24 6b8c3d5` lists
  HANDOFF.md only; the export's HANDOFF.md differs from the committed one in line endings only). Deployment
  https://compilance-ltt1q2h7r-chandans-projects-8e0b4ca0.vercel.app (inspect
  https://vercel.com/chandans-projects-8e0b4ca0/compilance-os/GMvGwPSGCgJTjTTXHZbKt79czXKW), aliased to
  https://www.complianceos.co.in. No edge function deployed; no migration; no secret or env var changed.
  Live bundle (HR-6): www.complianceos.co.in and complianceos.co.in (curl -L) both reference
  assets/index-DhqI_iJQ.js and assets/index-DOXyQZ4Z.css.
  `cmp` against the repo reference build (dist/assets of HEAD 53d2a24 src), HTTP 200 on every fetch, run twice
  (the orchestrator, then the executor), same result both times: 10 of 10 compares identical.
    index-DhqI_iJQ.js        www IDENTICAL   apex IDENTICAL
    Preview-fyggWhLm.js      www IDENTICAL   apex IDENTICAL   (lazy chunk)
    BRCDemoPage-DGC1mpo5.js  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    Preview-CtamLGfI.css     www IDENTICAL   apex IDENTICAL   (the ds styles)
    index-DOXyQZ4Z.css       www IDENTICAL   apex IDENTICAL   (the main CSS: the live look, D-16; same name as
                                                              before the release)
  Headers (curl -sI on www): /?demo 200 with X-Robots-Tag: noindex, nofollow; /?demo=brc 200 with X-Robots-Tag:
  noindex, nofollow; / 200 with no X-Robots-Tag; /cbam-check 200.
  `node scripts/live-state.mjs` run after the deploy (read-only): frontend built 3 Nov 2026, 8:30 pm, deployment
  compilance-ltt1q2h7r, source files changed since 0; functions 0 unknown / 6 stale (the owner's six edited,
  undeployed functions, expected); 8 uncommitted source files (the six function edits plus untracked
  scripts/projections-model.mjs and supabase/.branches/, none part of B-1). LIVE_STATE.md is the generated output of that run, not hand-edited.
  NOT RUN, pending (no browser tool was connected in this session: chrome-devtools and claude-in-chrome were
  unavailable). These are NOT recorded as passed; the owner confirms them in the review above:
    - preview in a browser: 12 sections present, meta robots "noindex, nofollow", screenshots at 1280 and 390,
      ?demo=brc scrollWidth <= 390, the Preview state switch rendering Loading, Load failed and Empty;
    - signed-in live look (needs the owner's own session, HR-7): body font begins Space Grotesk, the nav
      background is rgb(15, 26, 46), the TopBar h1 reads "BRC / FIRC", the tracker h2 reads "BRC / FIRC Tracker".
      Supporting evidence only, not a pass: the main CSS and the index JS are byte-identical to the reference,
      and src/components/views, src/index.css and src/theme/index.ts are unchanged since da39041.
OWNER REVIEW (3 Nov 2026): APPROVED. The gate for Release B-2 is open.
  Owner's reply, verbatim: "Approved"
  Items 1 to 13 of the OWNER REVIEW LIST: each OK, approved as shown (1 colours, 2 fonts, 3 buttons and badges,
  4 money and dates, 5 loading dash, 6 stat strip, 7 table and cards, 8 states, 9 plan and role, 10 selected
  option card, 11 sidebar, 12 BRC / FIRC, 13 long text on the phone).
  The owner gave no separate answers on the specific questions, so they are recorded as follows:
  - Part 0 P1/P2 (the browser and signed-in checks listed above as NOT RUN): covered by the owner's approval
    after their own review. Recorded as "owner approved after own review; not independently probed", NOT as a
    probe pass by the executor or the orchestrator.
  - Item 2: the rupee sign is accepted as shown. No INR fallback.
  - Item 5: keep the en dash for loading and the em dash for no value (the current PENDING constant).
  - Known limitations a to f: accepted for B-1 and carried into Release B-2 planning:
      a. BRC ledger width clips Delete at desktop widths: fix in B-2 before the BRC pilot goes live;
      b. banner icon top-alignment;
      c. phone-card "Realise by" label wrap;
      d. the small demo radios;
      e. usage-meter loading dash, following item 5;
      f. exempt ?demo if X-Frame-Options is ever added.
  - Part 3 decisions confirmed as listed: the dash pair, "Retry" on old screens, "Pick a date", 12px phone
    stat padding, the preview-only font link, window.confirm until Phase 2.2, the GateStamp "05 JUL 26" as
    artwork (Open Question 6), EP-16 and EP-19.
  Nothing changes for users: B-1 is still invisible (the ?demo page is unlinked and noindex). Release B-2 may
  now be planned.

## Release B-2 (9 Nov 2026): design system live on every screen, emoji removed, light sidebar, BRC / FIRC on the new view - LIVE (9 Nov 2026) as index-DDOd7a1P.js; owner APPROVED the live look (9 Nov 2026), gate for Phase 2.2 is open
Phase 02.1 plans 02.1-01 to 02.1-11 and 02.1-13 to 02.1-15 (.planning/phases/02.1-b-2-design-system-goes-live),
DS-01, DS-04, DS-05 and DS-07 live. Decisions that apply to B-2: D-17 (the design system on every screen), D-18
(Dashboard and CA Dashboard change only in colours, fonts and emoji), D-20 (landing page theme only), D-21 (one
page title per screen), D-22 (generated documents untouched), D-23 (selected cards use a dark border). Release
plan: 02.1-12. The 02.1 UI safety gate points at Phase 02's 02-UI-SPEC.md through a local 02.1-UI-SPEC.md pointer
(the owner's choice at the wave-1 UI gate); no separate 02.1 design contract was written.
FRONTEND ONLY: no edge function, no migration, no secret or env var, no database write, no git push, no new
dependency (package-lock.json is unchanged since 95fd274; package.json gained one script line, check:tokens). The
six uncommitted supabase/functions edits and the untracked files are not part of it.
CODE COMMITTED (not pushed), RED then GREEN per task where a RED commit exists (phase base 95fd274, gated HEAD
42e95e6, 47 commits):
  02.1-01 theme goes live (legacy token map, index.css, font link, manifest): ba3f136, 4be55af (one commit per task)
  02.1-02 shared Button, Banner, Badge, Card, PageHeader, EmptyState: 665f530, 61e91dd, c23baf3 (one per task)
  02.1-03 skeleton, spinner, toast, fields, tabs, modal: 0c36a3c / 19fc470, 849cf93 / e438f9f
  02.1-04 light sidebar, TopBar title flag (D-21): e09c884 / 8ae1d70, 9ed30af / 8081a66
  02.1-05 shared ds review fixes (money sign, Button submit guard, focus trap, field merge, date validity):
          28e5b01 / a897885, cfb9238 / 4aa7ce7, a019abc / bf7e990
  02.1-06 emoji-free setup, pipeline and checks screens: 51c2b97 / 6a93e68, 644c2ee / 237e374, e406113
  02.1-07 emoji-free updates, home, CA, tracker and review screens: 8aa53e5 / cfdeb27, bb0ed1a / 40b2b4e
  02.1-08 BRC view made safe to replace the live tracker: 5c7fd18 / 163d30e, 02796e8 / bd2023c
  02.1-09 BRC realisation rules and a local "today": 24e0ea6 / 30f3639, 89916f9 / e88da02
  02.1-10 live BRC / FIRC screen is the approved view: 6e56cdc / b133bd9, 3b7b1d9 (App-level one-h1 proof)
  02.1-11 repo-wide token ratchet, demo limitations: 9dfe9f9, 42e95e6 (one per task)
  02.1-13 landing page and shared chrome: ce4ff3d, a62b6de (one per task)
  02.1-14 design system bootstrap and crash fallback: 859328b, 36f5ef5 (one per task)
  02.1-15 dead files removed, UI-PATTERNS.md rewritten: 2c8f1b0, c1721b2
WHAT CHANGED, in plain words: every screen now uses the approved look. Text is IBM Plex Sans and numbers are
  Space Grotesk. Buttons, links and the active sidebar item are teal; the old navy and orange are gone, and so are
  gradients, blurs and hover lifts. The sidebar is light grey with one line icon per item (18 distinct icons) and a
  thin teal bar on the active item. No emoji, flag or dingbat is drawn on any screen: countries are grey two-letter
  chips, the setup role cards, the problem tiles and the review screens use line icons or plain words, and the
  crash fallback has a line icon and a teal "Refresh page" button. Loading placeholders are visible grey bars,
  toasts are white notices with a coloured border, fields are 36px (44px and 16px text on phones), tabs have a
  teal underline. BRC / FIRC is now the new layout: one page title "BRC / FIRC" (the top bar shows none there),
  totals per currency, a pinned Actions column so Delete is reachable, a phone form that is a full-screen dialog,
  and a "Delete this record?" box. Dashboard, CA Dashboard and the landing page change only in colours, fonts and
  emoji; their layout, wording and money format are as before.
DECISIONS TO LOOK AT:
  - CR-01 (owner, 5 Nov 2026, reply verbatim: "cr01-a: 9 months (Recommended)"): a USD or EUR invoice dated on or
    after 1 Oct 2026 is due 9 months after its basis date; 12 months only when the invoice itself is in INR. This
    takes effect for exporters when B-2 goes live: the live tracker used 12 months for those records, so due
    dates on USD and EUR invoices from 1 Oct 2026 move three months earlier. An exporter who really settles in
    rupees sees the stricter date until a "settled in INR" field exists (that field needs the lawyer's view and
    is not built). src/lib/brc.ts is unchanged (HR-9).
  - IN-05 (owner, 5 Nov 2026, reply verbatim: "in05-a: relabel (Recommended)"): the second BRC stat is labelled
    "Fully realised"; the figure (rows marked fully realised only) and its "N realised" line are unchanged.
  - Every BRC deadline, badge and stat now uses the local calendar day (India), not the UTC day; at 01:30 IST on
    a due date the badge reads "Due today".
  - The legacy colours.primary is the neutral dark #1E293B, not teal, so about 45 older heading and
    selected-border sites turn neutral dark; colours.cta and ctaHover are the teal pair, so the Upgrade button
    turns teal with no edit.
  - The dash pair is kept from the B-1 review: en dash while loading, em dash for no value. The usage meter keeps
    "- of -" with the en dash while loading (B-1 limitation e).
  - "Retry" stays on screens not yet restyled; restyled screens say "Retry loading" / "Retry saving".
  - ESLint is a ratchet, not zero, on pre-existing files (App.tsx 16, Shipments.tsx 11, api.ts 10, FTASchemes.tsx
    2, LandingPage.tsx 2, Input.tsx 2, and 1 each on Tabs, JargonTip, BRCFIRCTracker, CADashboard, IGSTTracker,
    LicenseTracker, RiskAnalysis); no file went up. Input and Textarea still do not forward onFocus / onBlur
    (pre-existing, no live caller passes them).
  - The GateStamp now draws its number text in Space Grotesk, because the legacy mono token maps to the numbers
    font; its "05 JUL 26" stays as artwork.
  - Shipments destination picker: a native option cannot hold a chip, so it prints the country name only (the
    flag is gone). The setup problem tiles keep their own coloured line icons.
  - The EmptyState icon prop is accepted but no longer drawn; callers still pass one until their later batches.
  - Delete confirmation uses the new "Delete this record?" dialog on BRC / FIRC only; the other trackers keep
    window.confirm until their Phase 2.2 batch.
  - The FEMA note on BRC / FIRC keeps its exact wording; it is now a grey box, and its over-one-year sentence
    appears only once shipments have loaded (no figure is shown as fact before its data).
VISIBLE TO USERS: every screen. Fonts, colours, sidebar, buttons, country chips and the absence of emoji change
  everywhere at once; BRC / FIRC changes layout; USD and EUR BRC due dates move as described under CR-01. The
  ?demo preview stays unlinked and noindex.
GATES (on HEAD 42e95e6, 9 Nov 2026): npx tsc -b clean (exit 0, no "error TS"); npx vitest run --maxWorkers=4 118
  files / 2773 tests passed (0 failed); VITE_ALLOW_NO_SUPABASE=true npm run build clean; npm run check:tokens
  exit 0 (hex 35, emoji 6, gradient 0, blur 0, shadow 11, radius 16, fontSize 596, fontWeight 152; the 6 emoji
  are flag data in src/data/regulatory-db.ts, not drawn); ESLint on all 103 src .ts / .tsx files added or changed
  since 95fd274: 50 problems in total, 13 files at their 95fd274 count and none above; D-22 diff clean
  (git diff 95fd274 on src/lib/__snapshots__, cbam-report.ts, eu-documents.ts, invoice-documents.ts and
  rodtep-report.ts is empty; deal-pack.ts and lc-template.ts differ by their one import line each); src/lib/brc.ts
  and package-lock.json unchanged since 95fd274. Repo build (with .env.local, the byte-comparison reference):
  index-DDOd7a1P.js, index-DwX5rJQU.css (the main CSS now carries the ds styles), BRCDemoPage-DxNU_td-.js,
  Preview-CzYQqdr5.js, Settings-ClwLHULT.js, html2canvas.esm-DXEQVQnt.js, index.es-C3qci9LN.js,
  jspdf.es.min-B4Z6DpDx.js, purify.es-BPuvlvQ_.js; the separate Preview-*.css of B-1 is gone because ds.css now
  ships in the main CSS. Clean export of HEAD built and tested in %TEMP%\cos-b2 (results in the LIVE block and
  the SUMMARY).
OWNER STEPS:
  1. Reply to the go-live question: "go" (deploy now), "preview" (a Vercel preview URL first, then ask again) or
     "hold" (nothing changes; the export stays ready).
  2. After a "go", Claude deploys from the export, checks the live files byte for byte and the signed-in screens
     read-only in your browser session, then asks you to look at the live app and reply "ok" or "roll back".
  Rollback (one command, about a minute): promote the B-1 deployment
  https://compilance-ltt1q2h7r-chandans-projects-8e0b4ca0.vercel.app back to production (vercel promote, or
  Instant Rollback in the Vercel dashboard). Live before B-2: index-DhqI_iJQ.js and index-DOXyQZ4Z.css.
KNOWN LIMITATIONS:
  - Decorative teal, pill shapes, off-scale font sizes and raw hex remain on screens not yet restyled; they are
    counted by npm run check:tokens (baseline only goes down) and lowered by Phase 2.2.
  - Dashboard and CA Dashboard keep their own icons and money format until Phases 5 and 6 (D-18).
  - The ds Button hover colour does not show, because its inline fill outranks the ds.css hover rule. Cosmetic,
    Phase 2.2. A sticky Actions cell on BRC / FIRC also does not take the row hover tint. Cosmetic.
  - Browser checks that jsdom cannot make are still open and are made live (see the LIVE block): the ?demo=brc
    frame shows content on first load; at a 1280px window with the sidebar the BRC ledger reaches Delete without
    sideways scroll and at 930px Realise by is visible; long bank names and sidebar labels at 390px wrap or
    truncate cleanly; a keyboard pass over the phone dialog; a missing-chunk fallback after a real deploy.
  - B-1 limitations a to f, dispositions: a (ledger width clips Delete) and c (phone "Realise by" wrap) fixed in
    02.1-08; b (banner icon alignment) fixed in 02.1-02; d (small demo radios) and f (frame policy, now enforced
    by a test) closed in 02.1-11; e (usage-meter loading dash) settled in 02.1-15 as the en dash, following the
    B-1 item 5 answer.
  - B-1 assumption E11 (rupee glyph): settled by the owner at the B-1 review, item 2: the rupee sign is shown,
    no INR fallback.
NOT DONE / LATER:
  - Phase 2.2 screen batches (D-19) for the remaining decorative colour, shapes, font sizes and hex; window.confirm
    on the other trackers.
  - Code-review findings deferred with reasons: IN-01 (demo-only import), IN-07 and IN-08 (UsageMeter and
    ReadOnlyScope are not live until Phase 7), IN-09 (unused CSS cleanup goes with Phase 2.2 batch 1).
  - The "settled in INR" field for BRC due dates (needs the lawyer's view).
  - Generated documents in src/lib stay untouched (D-22). No legal or claim wording was written (HR-10); the FEMA
    note and the landing claims keep their existing words.
OWNER DECISION (9 Nov 2026, the go-live question, asked through the orchestrator):
  Owner's reply, verbatim: "go"
  Option taken: go (deploy now, no preview step). Rollback stays one command (see OWNER STEPS).
LIVE (9 Nov 2026, deployed by the executor after the owner's "go"):
  FRONTEND ONLY: deployed to Vercel production with `vercel --prod` from the clean `git archive HEAD` export in
  %TEMP%\cos-b2 (export HEAD 013336e; src/ identical to 42e95e6, the gated HEAD: `git diff --name-only 42e95e6
  013336e` lists HANDOFF.md only; every one of the export's 519 files equals its HEAD blob once line endings are
  ignored, so none of the uncommitted supabase/functions edits or untracked files is in it). Deployment
  https://compilance-hkpg1jrhl-chandans-projects-8e0b4ca0.vercel.app (inspect
  https://vercel.com/chandans-projects-8e0b4ca0/compilance-os/DVCxfbDq6i3XuX2SjkSeViCpCcxW), aliased to
  https://www.complianceos.co.in. No edge function deployed; no migration; no secret or env var changed; nothing
  pushed. The B-1 deployment compilance-ltt1q2h7r is the rollback target.
  Live bundle (HR-6): www.complianceos.co.in and complianceos.co.in (curl -L) both reference
  assets/index-DDOd7a1P.js and assets/index-DwX5rJQU.css (HTTP 200).
  `cmp` against the repo reference build (dist/assets of HEAD 42e95e6 src, built with .env.local), HTTP 200 on
  every fetch: 18 of 18 compares identical (9 assets on each of two hosts). The export's own env-less build has
  different JS names (Supabase tree-shaken), which is why the repo build is the reference.
    index-DDOd7a1P.js          www IDENTICAL   apex IDENTICAL   (main bundle)
    index-DwX5rJQU.css         www IDENTICAL   apex IDENTICAL   (main CSS, now with the ds styles)
    BRCDemoPage-DxNU_td-.js    www IDENTICAL   apex IDENTICAL   (lazy chunk)
    Preview-CzYQqdr5.js        www IDENTICAL   apex IDENTICAL   (lazy chunk)
    Settings-ClwLHULT.js       www IDENTICAL   apex IDENTICAL   (lazy chunk)
    html2canvas.esm-DXEQVQnt.js  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    index.es-C3qci9LN.js       www IDENTICAL   apex IDENTICAL   (lazy chunk)
    jspdf.es.min-B4Z6DpDx.js   www IDENTICAL   apex IDENTICAL   (lazy chunk)
    purify.es-BPuvlvQ_.js      www IDENTICAL   apex IDENTICAL   (lazy chunk)
  Headers (curl -sI on www): /?demo 200 with X-Robots-Tag: noindex, nofollow; /?demo=brc 200 with X-Robots-Tag:
  noindex, nofollow; / 200 with no X-Robots-Tag; /cbam-check 200. The apex /?demo answers 307 to the www URL,
  which then shows the same noindex header.
  `npm run live-state` run after the deploy (read-only): frontend built 9 Nov 2026, 7:58 pm, deployment
  compilance-hkpg1jrhl, source files changed since 0; functions 0 unknown / 6 stale (the owner's six edited,
  undeployed functions, expected); 8 uncommitted source files (the six function edits plus untracked
  scripts/projections-model.mjs and supabase/.branches/, none part of B-2). LIVE_STATE.md is the generated output
  of that run, not hand-edited.
  NOT RUN, owner to check (no browser tool was connected in this session, and the executor never signs in or reads
  the login file, HR-7 and HR-8). These are NOT recorded as passed; they are "owner to check, not independently
  probed", to be confirmed in the review below:
    - signed-out: the landing page has no gradient and no blur; /?demo shows 12 sections with meta robots
      "noindex, nofollow"; /?demo=brc renders at 1280 and 390 with content on first load and no sideways
      scroll at 390;
    - signed-in live look (the owner's own session): body font begins "IBM Plex Sans"; the nav background is
      rgb(241, 245, 249); BRC / FIRC has exactly one h1 "BRC / FIRC" and the top bar holds no title there;
      Dashboard keeps its top-bar h1 "Compliance Dashboard"; no emoji, flag or dingbat on Dashboard, Settings,
      Regulatory Updates, BRC / FIRC or the landing page;
    - browser backstops left by 02.1-08 and 02.1-10: Delete reachable at a 1280px window with the sidebar (no
      sideways scroll); Realise by visible at 930px; long bank names, remarks and sidebar labels at 390px wrap or
      truncate cleanly; a keyboard pass over the phone dialog (Tab around the sheet, Escape, focus back on Add);
      the look of the sidebar and the top bar.
    Supporting evidence only, not a pass: the main CSS and the index JS are byte-identical to the reference build,
    and the gated tests cover these rules in jsdom.
ORCHESTRATOR-VERIFIED VIA DEVTOOLS (9 Nov 2026, Chrome DevTools on the live site after the deploy; this replaces
  the "owner to check" status of the browser items above. The owner signed in by hand; navigation was read-only,
  no Add, Edit or Delete was clicked, and the executor never signed in or read the login file):
  Signed out:
    - Landing: body font IBM Plex Sans; --ds-accent #0F766E on html; #root has class ds-root; 0 gradients, 0 blur,
      0 emoji; no horizontal scroll.
    - /?demo: meta robots "noindex, nofollow"; 12 h2 sections; 0 emoji.
    - /?demo=brc: one h1 "BRC / FIRC"; "Fully realised" stat; the EUR invoice dated 8 Oct 2026 shows Realise by
      8 Jul 2027 (cr01-a); all 7 Delete buttons visible and Realise by in view at 1280, 1052, 930 and 702px with
      no page horizontal scroll (the table scrolls inside its box with the Actions column sticky); at 390px the
      cards layout shows, the longest invoice number fits, no text runs past the edge, 0 tap targets under 44px.
    - Phone dialog keyboard pass: a full-screen aria-modal dialog; focus starts inside; Tab from the last control
      wraps to the first; Shift+Tab wraps to the last; Escape closes it and focus returns to "Add BRC / FIRC
      record".
    - Console: no errors or warnings.
  Signed in (the owner's own session):
    - Dashboard: nav background rgb(241, 245, 249); 20 nav items, each with an svg icon; active item teal; the top
      bar h1 "Compliance Dashboard" is the only h1; 0 emoji.
    - BRC / FIRC: the owner's 5 real records; one h1 "BRC / FIRC" and no top-bar h1; stats Total invoiced / Fully
      realised / Pending / partial / Past realisation deadline; all 5 Delete buttons visible at 1280px with the
      sidebar; Realise by in view.
    - Regulatory Updates, Settings, CA Dashboard, Shipments: one h1 each, 0 emoji, 0 gradients, no horizontal
      scroll; Settings shows 6 country chips.
    - Console: no errors.
    - Note: none of the owner's records is dated on or after 1 Oct 2026, so cr01-a moved none of their current
      due dates.
  Still not independently probed: long bank names and remarks at 390px on the signed-in BRC screen, and the
  sidebar drawer open and close on a real phone; the owner's review covers them.
OWNER LIVE REVIEW (9 Nov 2026): APPROVED. B-2 stays live. The gate for Phase 2.2 is open.
  Owner's reply, verbatim: "ok"
  The owner gave no change requests, so the six review items (fonts and colours, sidebar and top bar, no emoji or
  flags, BRC / FIRC including the cr01-a due dates, Dashboard and CA Dashboard, landing page) are each recorded as
  OK as shown. No rollback; the B-1 deployment compilance-ltt1q2h7r stays available for promotion if ever needed.
  Known limitations carried to Phase 2.2: see KNOWN LIMITATIONS and NOT DONE / LATER above.

## Release B-3.1 (10 Nov 2026): IGST Refunds, RoDTEP Recovery and AA & EPCG on the design system, shared groundwork - LIVE (11 Nov 2026) as index-BdJyCETE.js; owner APPROVED the live look
Phase 02.2 plans 02.2-01 to 02.2-09 (.planning/phases/02.2-b-3-screen-batches-on-the-design-system), DS-01, DS-02,
DS-03, DS-05, DS-06, DS-07 and DS-08. Decisions that apply to B-3.1: D-24 (B-3.1 ships as its own release, with the
owner's go before the deploy and the owner's ok after the live check), D-25 (one money format on Dashboard and CA
Dashboard), D-27 (one page title and one description per restyled screen). D-26 (the Shipments list restyle) is NOT
in this release: it is release B-3.3, and src/components/views/Shipments.tsx is unchanged since 4e41aff. Release
plan: 02.2-10.
FRONTEND ONLY: no edge function, no migration, no secret or env var, no database write, no git push, no new
dependency (package.json and package-lock.json are unchanged since 4e41aff). The six uncommitted supabase/functions
edits and the untracked files (including scripts/projections-model.mjs) are not part of it.
CODE COMMITTED (not pushed), RED then GREEN per task where a RED commit exists (phase base 4e41aff, gated HEAD
4d0d671, 29 commits):
  02.2-01 one title list, one-h1 test, screen contract, ESLint ratchet script, crash fallback title: edc4f1d,
          48c117a, ecb1400 (one per task)
  02.2-02 dialog variants, promise confirm, typed-reason dialog, status tones: c23a150 / aa5e568, 3fe1506 / e663978
  02.2-03 one money formatter, local "today": 457376f / a733c99, c9d7305 / 49f0bf5, ada6399 (App test follows the
          new text)
  02.2-04 RoDTEP Recovery characterization (58 cases, green on the unchanged screen, no RED by design): f755a5d,
          0a3c78b
  02.2-05 shared form panel (WR-01 fixed) and progress bar: 670b28f, 1c2326b (one per task)
  02.2-06 IGST Refunds: 5716df6, ed8eef9 (one per task)
  02.2-07 AA & EPCG: 2c583bd, abdc9f6 (one per task)
  02.2-08 RoDTEP Recovery: 2a6eae9 (page and totals), 554eef3 (Retry loading), 477b44a (rows, HS-mismatch dialog),
          783ee29 (failed status write shown), c9af066 (calculator), 582f91a (rename, no behaviour change),
          c96568d (local day)
  02.2-09 token ratchet lock-in and pattern guide: a995f11, 4d0d671
WHAT CHANGED, in plain words: IGST Refunds, RoDTEP Recovery and AA & EPCG now have what BRC / FIRC got in B-2: one
  page title, a one-line description, one main button, a totals strip across the top, a ledger table that turns
  into cards on a phone, dates typed as dd/mm/yyyy, and the shared "are you sure" boxes instead of the browser's
  own. BRC / FIRC's form now uses the same shared form panel as IGST and AA & EPCG, which also fixes the form
  getting stuck after turning a phone (WR-01). Dashboard and CA Dashboard keep their layout and print rupee
  amounts of a lakh or more in the same shared format as the rest of the app. A screen that crashes now shows its
  title and still shows the error message.
DECISIONS TO LOOK AT:
  - D-25 money text on Dashboard and CA Dashboard (the only visible change there, layout and wording untouched).
    Amounts of one lakh or more print with up to two decimals and trailing zeros dropped, and a non-breaking space
    before L and Cr so a figure never wraps away from its unit:
      Dashboard indicative line, turnover midpoint:   '₹15.0 Cr' now '₹15 Cr'
      Dashboard indicative line, 11,25,000:           '₹11.3 L' now '₹11.25 L'
      any whole figure:                               '₹2.0 L' now '₹2 L'; '₹2.5 L' and '₹1.03 L' print as shown
      just under one crore (99,99,999):               '₹100.0 L' now '₹1 Cr' (rounds up into crore)
      CA Dashboard figure below one lakh:             up to 3 decimals now whole rupees, rounded
    Below one lakh the Dashboard still prints whole rupees. CA Dashboard still shows the dash for a zero total.
  - D-27 descriptions under the page titles (the words are mine, not legal or price wording; read them):
      IGST Refunds:      "Track each IGST refund from filing on the GST portal to credit in your bank."
      AA & EPCG:         "Track each AA and EPCG licence, its obligations and its validity date."
      RoDTEP Recovery:   "See the RoDTEP you have not claimed on your shipping bills and record each claim."
  - Status colours (one table, src/components/ds/status-tone.ts). Green only when money is received or the
    obligation is discharged; amber when you must act; red for a default or a rejection; waiting stays grey. A
    sanctioned IGST refund is deliberately NOT green, because the money has not arrived.
      IGST refund:        filed grey, under processing grey, sanctioned grey, credited green, deficiency memo amber
      Advance Authorisation: active grey, fulfilled green, expired red, surrendered grey
      EPCG:               active grey, fulfilled green, defaulted red, extended grey
      RoDTEP claim:       unclaimed amber, filed grey, credited green, rejected red
    Owner to confirm the amber and grey choices read right (for example "unclaimed" in amber, "sanctioned" in grey).
  - Spelling and labels: the new screens say "licence" (was "license"), labels are in sentence case ("Shipping bill
    no", "IGST paid (₹)", "Licence no", "Export value (FOB, ₹)"), buttons read "Add IGST claim", "Save claim",
    "Discard changes", "Add AA licence", "Add EPCG licence", "Save licence", "Mark filed", "Mark credited",
    "Mark rejected", "Save reason", "Calculate entitlement", "Download report", "Reset calculator". The two
    licence notes keep the word "licenses" inside their fixed sentences. Tabs read "Advance Authorization (AA)" and
    "EPCG licences". Dates read like 15 Jul 2026.
  - Money in table cells now shows the full amount (₹1,25,000); the totals strip above shows the compact form in
    whole rupees (₹2.5 L). Status cells are small coloured labels instead of the old multicolour chips.
  - RoDTEP Recovery has three behaviour changes (each its own commit):
      554eef3  a failed load of your shipping bills now shows "Couldn't load your shipping bills." with a Retry
               loading button that reads again (was: "Reload the page to try again.", no button)
      783ee29  a failed claim status write is now shown: "Couldn't save the claim status for SB <no>. Nothing was
               changed; try again." The row keeps its old status and any typed rejection reason (was: silent)
      c96568d  "today" for the rate-window check and the claim register file name is the local (India) day
               (was: the UTC day, a day behind between 00:00 and 05:30 IST)
    Also: the register download in the page header shows its count only once the bills have loaded; the totals
    strip is not shown when there is no company or the load failed (zeros there would look like facts); the
    HS-mismatch warning before filing is now a dialog titled "HS code may not match the goods description" with
    buttons "Mark as filed" and "Check HS code first" (was the browser's OK / Cancel); declining, Escape or leaving
    writes nothing. Filed and Credited claims still leave the open list while the totals move, as before.
  - WR-01 (review finding from B-2) is fixed live on BRC / FIRC: a half-typed date followed by turning the phone or
    resizing across 641px no longer leaves Save refusing a field that now holds a valid date.
  - A crashed screen now shows its title as the page's one h1 and still shows the error message (T-02.2-01,
    accepted: the message text was already shown before). The error box is not reset when you move to another
    screen (pre-existing); a crash persists until "Try again".
  - A screen whose load failed shows only its title and the error with Retry loading, with no Add button (IGST, and
    each AA / EPCG tab on its own). BRC / FIRC keeps its Add button there.
  - Failed saves keep the form open with everything typed and say "Couldn't save - Retry saving"; failed deletes say
    the claim or licence is still saved. Database error text goes to the console, never on screen.
  - Delete on IGST and AA & EPCG asks "Delete this claim?" / "Delete this AA licence?" / "Delete this EPCG licence?"
    in the shared dialog (Delete claim / Keep claim, Delete licence / Keep licence). Nothing is written on Keep or
    Escape. Screens not yet restyled still use the browser's own box.
  - The token ratchet baseline only went down (ErrorBoundary, IGST Refunds and RoDTEP Recovery entries are gone);
    a B-3.1 zero guard over nine files keeps them at zero. The unused four-card stats rule is deleted from
    index.css (IN-09). UI-PATTERNS.md now documents every B-3.1 tool.
  - For the owner's eye (jsdom cannot judge these): the tab content on AA & EPCG sits slightly inside the page
    header's edge (the shared tab panel has its own padding); the 10- and 11-column ledgers with the pinned Actions
    column at desktop width; progress bars inside table cells; the form panel and phone sheet layout; RoDTEP's
    8-column ledger with the rate badge in the Rate cell, the rejection-reason box inside the Actions cell, the
    480px calculator card and the rejected-rows list under the import message; how the crash fallback looks
    inside the page.
  - Flagged assumptions (planner): the DS-03, DS-06 and DS-08 edge rows were unclassified. Read as: impossible and
    half-typed dates, rotation between panel and sheet and the IST midnight day for DS-03; page header, section
    toolbar, form footer and dialog footer as the "areas" with the tab-dependent AA & EPCG action counting as one
    primary for DS-06; the 640 / 641px switch as the only structural edge for DS-08. Confirm no other edge was meant.
VISIBLE TO USERS: IGST Refunds, AA & EPCG and RoDTEP Recovery change layout, labels and dialogs as described;
  BRC / FIRC changes only in that its form is no longer stuck after a rotation; Dashboard and CA Dashboard change
  only in the money text of crore and lakh figures; every other screen is unchanged. The ?demo preview stays
  unlinked and noindex.
GATES (on HEAD 4d0d671, 10 Nov 2026): npx tsc -b clean (exit 0, no "error TS"); npx vitest run --maxWorkers=4 126
  files / 3047 tests passed (0 failed); VITE_ALLOW_NO_SUPABASE=true npm run build clean; npm run check:tokens exit 0
  (hex 33, emoji 6, gradient 0, blur 0, shadow 11, radius 16, fontSize 558, fontWeight 141; the 6 emoji are flag
  data in src/data/regulatory-db.ts, not drawn); node scripts/eslint-ratchet.mjs 4e41aff exit 0 (40 changed src
  files, 24 problems against 24 at 4e41aff, none above its base; IGST Refunds, AA & EPCG, RoDTEP Recovery and
  ShipmentPicker each keep the one ESLint error they had at 4e41aff); D-22 diff clean
  (git diff 4e41aff on src/lib/__snapshots__, cbam-report.ts, eu-documents.ts, invoice-documents.ts,
  rodtep-report.ts, deal-pack.ts, lc-template.ts, brc.ts, src/components/views/Shipments.tsx, package.json and
  package-lock.json is empty). Repo build (with .env.local, the byte-comparison reference): index-BdJyCETE.js,
  index-BWrmIJYg.css (carries ds-root), BRCDemoPage-saa3HOlT.js, Preview-CXPELvLS.js, Settings-BLvqoamd.js,
  html2canvas.esm-DXEQVQnt.js, index.es-BqDntdaw.js, jspdf.es.min-CZZhnwjw.js, purify.es-BPuvlvQ_.js. A clean
  export of HEAD is built and tested in %TEMP%\cos-b3-1 (results in the LIVE block and the SUMMARY).
  Test-run note: with the default worker count on this machine, typing-heavy form tests time out at 5000ms under
  load; with --maxWorkers=4 the suite passes (126 files / 3047 tests, about 150 s). No vite or vitest config or
  timeout was changed.
OWNER STEPS:
  1. Reply to the go-live question: "go" (deploy now), "preview" (a Vercel preview URL first, then ask again) or
     "hold" (nothing changes; the export stays ready).
  2. After a "go", Claude deploys from the export, checks the live files byte for byte and the signed-in screens
     read-only in your browser session, then asks you to look at the live app and reply "ok" or "roll back".
  Rollback (one command, about a minute): promote the B-2 deployment
  https://compilance-hkpg1jrhl-chandans-projects-8e0b4ca0.vercel.app back to production (vercel promote, or
  Instant Rollback in the Vercel dashboard). Live before B-3.1: index-DDOd7a1P.js and index-DwX5rJQU.css.
KNOWN LIMITATIONS:
  - AA & EPCG day counts (days left, expiring in 90 days) still parse dates as UTC, so between 00:00 and 05:30 IST
    they can be a day behind. Also still the UTC day: the claim date that updateRodtepClaimStatus writes
    (src/lib/api.ts), the generated date on the first line of the RoDTEP claim register (buildRodtepClaimCSV), and
    the filing-deadline text in src/lib/rodtep-claims.ts (deadlineLabel). All outside this release's files.
  - The ds Button hover colour still does not show (its inline fill outranks the ds.css hover rule). Cosmetic.
  - Screens not yet restyled keep "Retry" and their old layout until B-3.2 to B-3.6.
  - Pre-existing ESLint errors stay at their 4e41aff counts (ratchet, not zero); the plan 02.2-08 note that the
    shared DataTable has no expanded-row slot is why RoDTEP's rejection-reason box sits in the Actions cell.
  - The pending signed-in and layout checks that jsdom cannot make are made live (see the LIVE block).
NOT DONE / LATER:
  - B-3.2 Invoices and Masters, B-3.3 Shipments list (D-26), B-3.4, B-3.5 and B-3.6 (the remaining screens in
    their own releases).
  - No legal, price or claim wording was written (HR-10); the three page descriptions above are plain product
    wording for the owner to read.
  - Generated documents in src/lib stay untouched (D-22).
OWNER DECISION (11 Nov 2026, the go-live question, asked through the orchestrator):
  Owner's reply, verbatim: "go"
  Option taken: go (deploy now, no preview step). Rollback stays one command (see OWNER STEPS).
LIVE (11 Nov 2026, deployed by the executor after the owner's "go"):
  FRONTEND ONLY: deployed to Vercel production with `vercel --prod` from the clean `git archive HEAD` export in
  %TEMP%\cos-b3-1 (echoed folder C:\Users\chand\AppData\Local\Temp\cos-b3-1; export HEAD 1786ca5; src/ identical to
  4d0d671, the gated HEAD: `git diff --name-only 4d0d671 1786ca5` lists HANDOFF.md only; the export holds .vercel and
  no .env.local, and none of the uncommitted supabase/functions edits or untracked files). Deployment
  https://compilance-cu7yngz5v-chandans-projects-8e0b4ca0.vercel.app (inspect
  https://vercel.com/chandans-projects-8e0b4ca0/compilance-os/HXtvjHkbbipXrn9umwJaydqD8HCo), aliased to
  https://www.complianceos.co.in. No edge function deployed; no migration; no secret or env var changed; nothing
  pushed. The B-2 deployment compilance-hkpg1jrhl is the rollback target.
  Live bundle (HR-6): www.complianceos.co.in and complianceos.co.in (fetched with redirects followed) both reference
  assets/index-BdJyCETE.js and assets/index-BWrmIJYg.css (HTTP 200). The apex answers 307 to the www URL, so its
  compares read the same www files.
  Byte compare against the repo reference build (dist/assets of 4d0d671 src, built with .env.local, kept in
  %TEMP%\cos-b3-1-ref), HTTP 200 on every fetch: 18 of 18 compares identical (9 assets on each of two hosts). The
  first 16 hex of each sha256 are shown:
    index-BdJyCETE.js            55317d74ad879961  www IDENTICAL   apex IDENTICAL   (main bundle)
    index-BWrmIJYg.css           973b32c2d5fa6f41  www IDENTICAL   apex IDENTICAL   (main CSS, carries ds-root)
    BRCDemoPage-saa3HOlT.js      104a4a2f21600b4e  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    Preview-CXPELvLS.js          3db55ce71a69047c  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    Settings-BLvqoamd.js         70d239ace81d56ad  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    html2canvas.esm-DXEQVQnt.js  7b07a9ca175c614e  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    index.es-BqDntdaw.js         05f3f5c9ea247b96  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    jspdf.es.min-CZZhnwjw.js     7d8b7c7a947971f4  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    purify.es-BPuvlvQ_.js        d77e7392a1a1d242  www IDENTICAL   apex IDENTICAL   (lazy chunk)
  The export's own env-less build has different JS names (Supabase tree-shaken): index-CeCqlKdE.js,
  BRCDemoPage-CRe1BBbX.js, Preview-Cn06Uc6h.js, Settings-fb6lpsze.js, index.es-DqRDuFRe.js and
  jspdf.es.min-CmFvP-eT.js, with the same index-BWrmIJYg.css, html2canvas.esm-DXEQVQnt.js and purify.es-BPuvlvQ_.js.
  That is why the repo build is the reference; Vercel builds with its own production env vars and produced the
  reference names.
  Headers (GET on www): /?demo 200 with X-Robots-Tag: noindex, nofollow; /?demo=brc 200 with X-Robots-Tag: noindex,
  nofollow; / 200 with no X-Robots-Tag; /cbam-check 200. The apex /?demo answers 307 to the www URL, which shows the
  same noindex header.
  `node scripts/live-state.mjs` run after the deploy (read-only): frontend built 11 Nov 2026, 8:31 am, deployment
  compilance-cu7yngz5v, source files changed since 0; functions 0 unknown / 6 stale (the owner's six edited,
  undeployed functions, expected); 8 uncommitted source files (the six function edits plus untracked
  scripts/projections-model.mjs and supabase/.branches/, none part of B-3.1). LIVE_STATE.md is the generated output
  of that run, not hand-edited. (The tool prints the build age as "1h ago" a few minutes after the deploy; its own
  rounding, not investigated.)
  NOT RUN, owner to check (no browser tool was connected in this session, and the executor never signs in or reads
  the login file, HR-7 and HR-8). These are NOT recorded as passed; they are "owner checked, not independently
  probed", to be confirmed in the review below:
    - IGST Refunds, AA & EPCG, RoDTEP Recovery and BRC / FIRC each show exactly one h1 equal to the screen's title
      and the top bar holds no h1; Dashboard keeps its top-bar h1 "Compliance Dashboard";
    - no emoji or flag character in the visible text of those five screens; no console error on them;
    - at 1280, 930 and 390px windows none of the four screens scrolls sideways; at 390px every visible button is at
      least 44 by 44 and the page header action sits full width under the description;
    - the IGST Refunds "Delete SB ..." button opens "Delete this claim?" and "Keep claim" closes it with no request
      sent (never confirmed);
    - the jsdom-blind layout items listed under DECISIONS TO LOOK AT ("For the owner's eye").
    Supporting evidence only, not a pass: the main CSS and the index JS are byte-identical to the reference build,
    and the gated tests (3047) cover these rules in jsdom.
OWNER LIVE REVIEW (11 Nov 2026): APPROVED. B-3.1 stays live. No rollback.
  Owner's reply, verbatim: "ok"
  The owner was asked to open https://www.complianceos.co.in at about 1280px and on a phone, signed in, and look at
  IGST Refunds, AA & EPCG, RoDTEP Recovery, BRC / FIRC, the Dashboard money text and the page descriptions. The
  owner gave no change requests and no further detail, so each of those items is recorded as OK as shown. Nothing
  was changed after the review; the live bundle is still index-BdJyCETE.js.
  Recorded honestly: the signed-in browser checks listed as NOT RUN in the LIVE block (one h1 per screen and none in
  the top bar, no emoji or flags, no console error, no sideways scroll at 1280 / 930 / 390px, 44px tap targets at
  390px, the "Delete this claim?" / "Keep claim" dialog, and the jsdom-blind layout items) are "owner checked, not
  independently probed". No tool made them, so they are not recorded as passed by a tool.
  Open items carried forward:
    - The three page descriptions, the status colour choices (amber and grey) and the D-25 money text were put in
      front of the owner for reading; the owner's "ok" is the only answer on record and no change was asked for.
    - Test-run note stays open: with the default worker count on this machine, typing-heavy form tests time out at
      5000ms under load; the suite passes with --maxWorkers=4. No config or timeout was changed.
    - Known limitations above (UTC day in four places outside this release's files, the ds Button hover colour,
      pre-existing ESLint errors at their 4e41aff counts) are unchanged.
  Rollback target, unused: https://compilance-hkpg1jrhl-chandans-projects-8e0b4ca0.vercel.app (B-2; index-DDOd7a1P.js
  and index-DwX5rJQU.css). Next: B-3.2 Invoices and Masters, then B-3.3 to B-3.6, each in its own release.

## Release B-3.1.1 (11 Nov 2026): B-3.1 fixes - RoDTEP filing dates read like 1 Sep 2027; AA & EPCG last valid day and obligation percent - LIVE (11 Nov 2026) as index-CjylZTOX.js; owner APPROVED
Phase 02.2 plans 02.2-11 and 02.2-12 (.planning/phases/02.2-b-3-screen-batches-on-the-design-system), gap closure
after the phase check of 11 Nov 2026, DS-03 and DS-01. This is a fix release of B-3.1, not one of the six D-24
batches, and it follows the D-24 rule anyway: its own go from the owner before the deploy and its own ok after the
live check. Release plan: 02.2-13.
FRONTEND ONLY: no edge function, no migration, no secret or env var, no database write, no git push, no new
dependency (package.json and package-lock.json are unchanged since 4e41aff). The six uncommitted supabase/functions
edits and the untracked files (including scripts/projections-model.mjs) are not part of it.
CODE COMMITTED (not pushed), RED then GREEN where a RED commit exists (live B-3.1 source 7de7445, gated HEAD
1a5f95b, 4 code commits):
  02.2-11 RoDTEP Recovery date: 906fc57 (the filing date reads like 1 Sep 2027; test written first and shown to
          fail on 4 cases), 61d0c65 (a test now fails if a rendered date prints as YYYY-MM-DD; shown to fail on 8
          cases with the old text put back)
  02.2-12 AA & EPCG: 2f3fe73 (a licence is valid through its validity date by the local calendar day; shown to
          fail on 3 cases first), 1a5f95b (a percent reads 100 and turns green only when the obligation is met;
          shown to fail on 3 cases first)
WHAT CHANGED, in plain words:
  - RoDTEP Recovery: the Filing deadline column, and the "Filing deadline" line on each phone card, now print the
    estimated filing date like "1 Sep 2027" (was "2027-09-01"): "file by ~1 Sep 2027 (est. from shipment date)".
    The words around the date are the same. The date no longer breaks across two lines. The downloaded claim
    register keeps its YYYY-MM-DD dates, because other systems read that file. A test now fails if a RoDTEP
    Recovery date prints as YYYY-MM-DD again.
  - AA & EPCG: a licence is valid through its "Valid until" date. On that day "Days left" reads "0d" in amber and
    the licence is not counted as Expired; it reads Expired from the next day. The count follows the Indian
    calendar day, so it no longer jumps at 05:30 in the morning (review finding WR-02). A date 45 days away now
    reads exactly 45d at any hour of the day (before, it could read 44d or 45d).
  - AA & EPCG percent (review finding WR-01): the progress bars and the "% of total obligation" line read 100% and
    turn green only when the obligation is fully met. 99.6% now reads 99% (was a green 100%).
DECISIONS TO LOOK AT:
  1. Two regulatory sentences on RoDTEP Recovery still print a date as YYYY-MM-DD. Their wording is fixed and was
     not touched (HR-9):
       - the not-covered note, shown on bills dated after the scheme window:
         "Not covered: no notified rate after 2026-12-31 (DGFT may extend the scheme)"
       - the calculator's reason for a tariff item outside its Appendix 4R window:
         "Tariff item <hs> left Appendix 4R after <date> (omitted by a later notification). Check the current
         tariff item." and "Tariff item <hs> is in Appendix 4R only from <date>."
     You decide (with the lawyer if you want) whether they should read like "31 Dec 2026". Until then they print
     as they do now, and the page check accepts the first one as a recorded exception.
  2. '0d' on a licence's last valid day uses the existing "<n>d" form, with no new words. Please confirm it reads
     right.
  3. Reading used: the validity date is the last valid day (the RoDTEP rate window already works this way). If you
     meant that a licence expires on its validity date, say so and it changes back.
VISIBLE TO USERS: the RoDTEP deadline text; on AA & EPCG the Days left figure on the last valid day and in the early
  hours of the day, and percents between 99.5% and 99.99%; nothing else.
GATES (on HEAD 1a5f95b, 11 Nov 2026): npx tsc -b clean (exit 0); full suite npx vitest run --maxWorkers=4 126 files /
  3070 tests passed (run on HEAD 1a5f95b by the orchestrator; run again in the clean export, result in the LIVE
  block and the SUMMARY); VITE_ALLOW_NO_SUPABASE=true npm run build clean (with .env.local this is the byte
  comparison reference); npm run check:tokens exit 0 (hex 33, emoji 6, gradient 0, blur 0, shadow 11, radius 16,
  fontSize 558, fontWeight 141, same as B-3.1); node scripts/eslint-ratchet.mjs 7de7445 exit 0 (7 changed src
  files, none above its 7de7445 count; LicenseTracker.tsx keeps its 1 pre-existing error, the others 0); D-22 diff
  clean (git diff 4e41aff on src/lib/__snapshots__, cbam-report.ts, eu-documents.ts, invoice-documents.ts,
  rodtep-report.ts, deal-pack.ts, lc-template.ts, brc.ts, src/components/views/Shipments.tsx, package.json and
  package-lock.json is empty); only the gap files changed since the live B-3.1 source (git diff --name-only 7de7445
  over src, scripts, index.html, public, vercel.json and the package files lists exactly LicenseTracker.test.tsx,
  LicenseTracker.tsx, RoDTEPCalculator.test.tsx, rodtep-claims.test.ts, rodtep-claims.ts, src/test/rendered-dates.ts
  and src/test/screens-ds-contract.test.ts). Repo reference build (with .env.local): index-CjylZTOX.js,
  index-BWrmIJYg.css (unchanged from B-3.1, carries ds-root), BRCDemoPage-BM5GxP1e.js, Preview-Crs7ujOk.js,
  Settings-DL-1O6VO.js, html2canvas.esm-DXEQVQnt.js, index.es-HELVrOGD.js, jspdf.es.min-BY450Z4e.js,
  purify.es-BPuvlvQ_.js. A clean export of HEAD is built and tested in %TEMP%\cos-b3-1-1 (results in the LIVE block
  and the SUMMARY).
  Test-run note: with the default worker count on this machine, typing-heavy form tests time out at 5000ms under
  load; with --maxWorkers=4 the suite passes. No vite or vitest config or timeout was changed.
OWNER STEPS:
  1. Reply to the go-live question: "go" (deploy now), "preview" (a Vercel preview URL first, then ask again) or
     "hold" (nothing changes; the export stays ready).
  2. After a "go", Claude deploys from the export, checks the live files byte for byte and the signed-in screens
     read-only in your browser session where a tool is connected, then asks you to look at the live app and reply
     "ok" or "roll back".
  Rollback (one command, about a minute): promote the B-3.1 deployment
  https://compilance-cu7yngz5v-chandans-projects-8e0b4ca0.vercel.app back to production (vercel promote, or
  Instant Rollback in the Vercel dashboard). Live before B-3.1.1: index-BdJyCETE.js and index-BWrmIJYg.css. The B-2
  deployment compilance-hkpg1jrhl stays an older fallback.
KNOWN LIMITATIONS:
  - Still the UTC day: the RoDTEP filing-date day count behind the "within 90 days" line and the amber urgency
    (deadlineLabel's daysLeft, kept unchanged), the claim date that updateRodtepClaimStatus writes (review finding
    WR-03), and the generated date on the first line of the RoDTEP claim register. Between 00:00 and 05:30 IST they
    can be a day behind.
  - The ds Button hover colour still does not show (its inline fill outranks the ds.css hover rule). Cosmetic.
  - Test-run note above: use --maxWorkers=4.
NOT DONE / LATER:
  - Review findings WR-03 to WR-10 and IN-01 to IN-10 stay open in 02.2-REVIEW-DISPOSITION.md.
  - Releases B-3.2 to B-3.6 (Phases 02.3 to 02.7), each in its own release.
  - No legal, price or claim wording was written or changed (HR-9, HR-10).
  - Found in the live check, not changed by this release (the first is on this release's do-not-change list):
      - AA & EPCG "Expiring in 90 days or less" counts an already-expired active licence (LicenseTracker.tsx around
        line 699: aaActive.filter(daysUntil <= 90) has no lower bound), so the same licence shows under both
        Expiring and Expired. Fix in a later release, with its own go and ok.
      - Dashboard "Recent regulatory updates" dates still print YYYY-MM-DD (for example 2026-11-03). Dashboard is
        not a B-3.1 screen; it comes with its own batch.
OWNER DECISION (11 Nov 2026, the go-live question, asked through the orchestrator):
  Owner's reply, verbatim: "go"
  Option taken: go (deploy now, no preview step). Rollback stays one command (see OWNER STEPS).
LIVE (11 Nov 2026, deployed by the executor after the owner's "go"):
  FRONTEND ONLY: deployed to Vercel production with `vercel --prod --yes` (account chan-7777, `vercel whoami`) from
  the clean `git archive bcaf527` export in %TEMP%\cos-b3-1-1 (echoed folder
  C:\Users\chand\AppData\Local\Temp\cos-b3-1-1; export HEAD bcaf527; src/ identical to 1a5f95b, the gated HEAD:
  the only commit between them changes HANDOFF.md; the export holds no .env.local and none of the uncommitted
  supabase/functions edits or untracked files). In the export: npm ci OK, full suite 126 files / 3070 tests
  passed, build OK. Deployment https://compilance-7hd2qke5d-chandans-projects-8e0b4ca0.vercel.app (id
  dpl_4ebang53pJ7Y8UniQ7csVLbARug1, READY, production), aliased to https://www.complianceos.co.in. No edge function
  deployed; no migration; no secret or env var changed; nothing pushed. The B-3.1 deployment compilance-cu7yngz5v
  is the rollback target.
  Live bundle (HR-6): www.complianceos.co.in and complianceos.co.in (fetched with redirects followed) both reference
  assets/index-CjylZTOX.js and assets/index-BWrmIJYg.css (HTTP 200). The apex answers 307 to the www URL, so its
  compares read the same www files.
  Byte compare against the repo reference build (dist/assets of 1a5f95b src, built with .env.local, kept in
  %TEMP%\cos-b3-1-1-ref), HTTP 200 on every fetch: 18 of 18 compares identical (9 assets on each of two hosts). The
  first 16 hex of each sha256 are shown:
    index-CjylZTOX.js            0c32471f4f3ea724  www IDENTICAL   apex IDENTICAL   (main bundle)
    index-BWrmIJYg.css           973b32c2d5fa6f41  www IDENTICAL   apex IDENTICAL   (main CSS, carries ds-root)
    BRCDemoPage-BM5GxP1e.js      376f1ff841c682da  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    Preview-Crs7ujOk.js          61b08af3c720c80c  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    Settings-DL-1O6VO.js         b7a4803af177048e  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    html2canvas.esm-DXEQVQnt.js  7b07a9ca175c614e  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    index.es-HELVrOGD.js         132fb541f59ca060  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    jspdf.es.min-BY450Z4e.js     62d49cbaade13fa1  www IDENTICAL   apex IDENTICAL   (lazy chunk)
    purify.es-BPuvlvQ_.js        d77e7392a1a1d242  www IDENTICAL   apex IDENTICAL   (lazy chunk)
  index-BWrmIJYg.css and html2canvas.esm-DXEQVQnt.js and purify.es-BPuvlvQ_.js are unchanged from B-3.1. Vercel
  builds with its own production env vars and produced the reference names, so the repo build is the reference.
  Headers (GET on www): /?demo 200 with X-Robots-Tag: noindex, nofollow; /?demo=brc 200 with X-Robots-Tag: noindex,
  nofollow; / 200 with no X-Robots-Tag; /cbam-check 200. The apex /?demo answers 307 to the www URL.
  `node scripts/live-state.mjs` run after the deploy (read-only): frontend built 11 Nov 2026, 4:27 pm, deployment
  compilance-7hd2qke5d, source files changed since 0; functions 0 unknown / 6 stale (the owner's six edited,
  undeployed functions, expected); 8 uncommitted source files (the six function edits plus untracked
  scripts/projections-model.mjs and supabase/.branches/, none part of B-3.1.1). LIVE_STATE.md is the generated
  output of that run, not hand-edited. (The tool prints the build age as "1h ago"; its own rounding, as after
  B-3.1, not investigated.)
  Signed-in browser checks (11 Nov 2026, read-only, probed by the orchestrator via Chrome DevTools in the owner's own
  session on the live index-CjylZTOX.js; the owner signed in by hand, nothing was clicked except navigation, the
  mobile menu and the EPCG tab; the executor never signs in or reads the login file, HR-7 and HR-8):
    - RoDTEP Recovery at 1280px: the 4 Filing deadline cells read "file by ~9 Sep 2027 / ~29 Jul 2027 / ~15 Jul 2027
      / ~18 May 2027 (est. from shipment date)". Each date is joined by U+00A0 and its text range has exactly 1
      client rect (one line). 0 matches of /\d{4}-\d{2}-\d{2}/ in the page text. scrollWidth 1275-1280 <= innerWidth
      1280.
    - RoDTEP Recovery at 390px (mobile emulation, dpr 3): the same 4 card lines, each date on one line; 0 ISO dates;
      scrollWidth 390 = innerWidth 390. Neither HR-9 sentence was showing with this account's data.
    - AA & EPCG, AA tab at 390px: the licence valid until 30 Oct 2026 reads Expired (correct on 11 Nov 2026);
      fulfilled licence bars read 100% in the success tone; active licence bars read 92% and 66% in the neutral
      tone; no ISO dates; scrollWidth 390.
    - AA & EPCG, EPCG tab: the bar reads 43% in the neutral tone, "43% of total obligation" (94.5 L of 2.16 Cr =
      43.75%, floored; the old rounding gave 44%). Days left "3y 4m".
    - AA & EPCG at 1280px: scrollWidth 1280 = innerWidth; no ISO dates.
    - Console: no errors or warnings across the session.
    - Not observable live: the "0d" last-valid-day state (no licence is on its last day today). It is covered by the
      02.2-12 tests (jsdom), not by a live probe.
    - Not probed in this release's check: the delete dialogs and dd/mm/yyyy in the add and edit forms (open from
      B-3.1; not changed by B-3.1.1).
    Also supporting: the main CSS and the index JS are byte-identical to the reference build, and the gated tests
    (3070) cover these rules in jsdom.
OWNER LIVE REVIEW (11 Nov 2026): APPROVED. B-3.1.1 stays live. No rollback.
  Owner's reply, verbatim: "ok"
  The owner was asked to look at the live app (RoDTEP Recovery filing dates and AA & EPCG Days left and percents) and
  reply "ok" or "roll back". The owner gave no change requests and no further detail. Nothing was changed after the
  review; the live bundle is still index-CjylZTOX.js.
  Open items carried forward:
    - The two NOT DONE / LATER finds above (AA "Expiring in 90 days or less" counting an already-expired licence;
      Dashboard "Recent regulatory updates" dates printing YYYY-MM-DD) are not fixed by this release.
    - DECISIONS TO LOOK AT 1 to 3 above: the owner's "ok" is the only answer on record; no change was asked for. The
      two HR-9 sentences that still print YYYY-MM-DD are unchanged.
    - Test-run note stays open: use --maxWorkers=4. No config or timeout was changed.
    - Known limitations above (UTC day in four places, the ds Button hover colour) are unchanged.
  Rollback target, unused: https://compilance-cu7yngz5v-chandans-projects-8e0b4ca0.vercel.app (B-3.1; index-BdJyCETE.js
  and index-BWrmIJYg.css). Next: B-3.2 Invoices and Masters, then B-3.3 to B-3.6, each in its own release.

## Release B-3.1.2 (16 Nov 2026): B-3.1 fix - AA & EPCG obligation met to the paisa reads 100% green - LIVE, owner ok
Phase 02.2 plans 02.2-14 and 02.2-15 (.planning/phases/02.2-b-3-screen-batches-on-the-design-system), gap closure
after the phase re-check of 11 Nov 2026 (the B-3.1.1 percent fix could show a fully met obligation with paise as
99%), DS-01 and DS-03. This is a second fix release of B-3.1, not one of the six D-24 batches, and it follows the
D-24 rule: its own go from the owner before the deploy and its own ok after the live check. Release plan: 02.2-16.
FRONTEND ONLY: no edge function, no migration, no secret or env var, no database write, no git push, no new
dependency (package.json and package-lock.json are unchanged since 4e41aff). The six uncommitted supabase/functions
edits and the untracked files (including scripts/projections-model.mjs) are not part of it.
CODE COMMITTED (not pushed), tests first where a RED step exists (live B-3.1.1 source 1a5f95b, gated HEAD 41ae52c,
3 code commits):
  02.2-14 AA & EPCG percent: 4bff3de (a licence met to the paisa reads 100% green; test written first and shown to
          fail on the old code), 8cbb60c (the remaining paise cases and the negative or unreadable amount case; every
          case that can fail was shown to fail with the old code put back)
  02.2-15 date test check: 41ae52c (the check that stops a screen printing dates as YYYY-MM-DD now also catches
          timestamps and dates in tooltips and screen-reader labels; shown to fail when a date was added to the
          RoDTEP deadline tooltip)
WHAT CHANGED, in plain words:
  - AA & EPCG percents are now counted to the paisa. An obligation that is fully met reads 100% with the green bar
    and "100% of total obligation" also when the amounts have paise, for example Rs 4,59,54,333.59 of
    Rs 4,59,54,333.59 (in B-3.1.1 about 1 in 100 such amounts read 99% in grey while Remaining showed Rs 0). One paisa
    short still reads 99% in grey: green still means done.
  - Exact percents with paise read exactly (29 paise of Rs 1 reads 29%, was 28%).
  - A negative or unreadable fulfilled amount now reads 0% on the bar and in the screen-reader text (before, the text
    could say "-50%" or the bar could stay in its loading state).
  - Behind the scenes, the test that stops a screen printing dates as YYYY-MM-DD now also catches timestamps and
    dates in tooltips and screen-reader labels. Users see nothing from it.
DECISIONS TO LOOK AT:
  1. "Met" is decided to the paisa: a fulfilled amount equal to or above the obligation, compared in whole paise,
     reads 100% green; anything short of it reads at most 99%. Confirm this is the reading you want.
  2. A negative or unreadable fulfilled amount reads 0% (the form accepts a negative figure today; nothing about the
     form changes).
  3. Still open from B-3.1.1, unchanged by this release: the two regulatory sentences on RoDTEP Recovery that print
     a date as YYYY-MM-DD (HR-9).
VISIBLE TO USERS: AA & EPCG progress bars, their figures and screen-reader text, and the EPCG "% of total
  obligation" line, only for amounts with paise or negative or unreadable amounts; whole-rupee amounts read as
  before; nothing else.
GATES (on HEAD 41ae52c, 16 Nov 2026): npx tsc -b clean (exit 0); full suite npx vitest run --maxWorkers=4 126 files /
  3085 tests passed (run again in the clean export, result in the LIVE block and the SUMMARY);
  VITE_ALLOW_NO_SUPABASE=true npm run build clean (with .env.local this is the byte comparison reference);
  npm run check:tokens exit 0 (hex 33, emoji 6, gradient 0, blur 0, shadow 11, radius 16, fontSize 558, fontWeight
  141, same as B-3.1.1); node scripts/eslint-ratchet.mjs 1a5f95b exit 0 (4 changed src files, none above its 1a5f95b
  count; LicenseTracker.tsx keeps its 1 pre-existing error, the others 0); D-22 diff clean (git diff 4e41aff on
  src/lib/__snapshots__, cbam-report.ts, eu-documents.ts, invoice-documents.ts, rodtep-report.ts, deal-pack.ts,
  lc-template.ts, brc.ts, src/components/views/Shipments.tsx, package.json and package-lock.json is empty); only the
  gap files changed since the live B-3.1.1 source (git diff --name-only 1a5f95b over src, scripts, index.html,
  public, vercel.json and the package files lists exactly LicenseTracker.test.tsx, LicenseTracker.tsx,
  src/test/rendered-dates.ts and src/test/screens-ds-contract.test.ts). Repo reference build (with .env.local, kept in
  %TEMP%\cos-b3-1-2-ref): index-DOnqagsP.js (new; was index-CjylZTOX.js), index-BWrmIJYg.css (unchanged, carries
  ds-root), BRCDemoPage-BiwplUgc.js (new name; was BM5GxP1e), Preview-C5kVZxYY.js (new name; was Crs7ujOk),
  Settings-vCTyLHUQ.js (new name; was DL-1O6VO), index.es-CboqVI0c.js (new name; was HELVrOGD),
  jspdf.es.min-DA1QDBwa.js (new name; was BY450Z4e), html2canvas.esm-DXEQVQnt.js (unchanged), purify.es-BPuvlvQ_.js
  (unchanged). The lazy chunks that carry a new name only changed name because they import the main bundle, whose
  name changed. A clean export of HEAD is built and tested in %TEMP%\cos-b3-1-2 (results in the LIVE block and the
  SUMMARY).
  Test-run note: with the default worker count on this machine, typing-heavy form tests time out at 5000ms under
  load; with --maxWorkers=4 the suite passes. No vite or vitest config or timeout was changed.
OWNER STEPS:
  1. Reply to the go-live question: "go" (deploy now), "preview" (a Vercel preview URL first, then ask again) or
     "hold" (nothing changes; the export stays ready).
  2. After a "go", Claude deploys from the export, checks the live files byte for byte and the signed-in screens
     read-only in your browser session where a tool is connected, then asks you to look at the live app and reply
     "ok" or "roll back".
  Rollback (one command, about a minute): promote the B-3.1.1 deployment
  https://compilance-7hd2qke5d-chandans-projects-8e0b4ca0.vercel.app back to production (vercel promote, or Instant
  Rollback in the Vercel dashboard). Live before B-3.1.2: index-CjylZTOX.js and index-BWrmIJYg.css. The B-3.1
  deployment compilance-cu7yngz5v stays an older fallback.
KNOWN LIMITATIONS:
  - Carried from B-3.1.1 unchanged: the UTC day in four places (the RoDTEP filing-date day count, the claim date that
    updateRodtepClaimStatus writes, the generated date on the first line of the RoDTEP claim register), the ds Button
    hover colour that does not show, and the --maxWorkers=4 test-run note.
  - New: the met-to-the-paisa comparison is exact for any amount a licence can realistically hold (JavaScript numbers
    keep paise exact up to about Rs 90 lakh crore).
  - The paise-met case is probably not visible on the owner's live data (the B-3.1.1 live check read whole-number
    percents 100, 92, 66 and 43). It is covered by the jsdom tests; no live licence will be created or edited to show
    it.
NOT DONE / LATER:
  - Review findings WR-02, IN-02 and IN-03 of 02.2-REVIEW.md stay open (CR-01, WR-01 and IN-01 are closed by this
    release).
  - The B-3.1.1 NOT DONE items: AA "Expiring in 90 days or less" counting an already-expired licence; Dashboard
    "Recent regulatory updates" dates printing YYYY-MM-DD; the earlier review's open findings in
    02.2-REVIEW-DISPOSITION-B3.1.md.
  - Releases B-3.2 to B-3.6 (Phases 02.3 to 02.7), each in its own release.
  - No legal, price or claim wording was written or changed (HR-9, HR-10).
OWNER DECISION (16 Nov 2026):
  Owner's reply, verbatim: "if it ise verified in dev tolls then go"
  Condition checked before the deploy, in Chrome DevTools: the repo reference build (dist/, index-DOnqagsP.js, the
  same files as %TEMP%\cos-b3-1-2-ref) served at localhost:4173/?demo; the pct function was taken from that shipped
  bundle and run in the page on 10 cases, all correct: 45954333.59 met reads 100; one paisa short reads 99;
  44672895.02 met reads 100; 0.29 of 1 reads 29; '996000.00' of '1000000.00' reads 99; the one-ulp EPCG sum reads
  100; -500 reads 0; 'abc' reads 0; a zero obligation reads 0; 500 of 1000 reads 50. Console: no errors or warnings.
  Condition met, so the decision is go. The to-the-paisa reading of "met" is taken as accepted with the go.
LIVE (16 Nov 2026, deployed by Claude in the main session after the owner's go):
  FRONTEND ONLY: deployed to Vercel production with `vercel --prod --yes` (account chan-7777) from the clean export
  %TEMP%\cos-b3-1-2 (git archive of HEAD, .vercel copied in, no .env.local, npm ci, full suite 3085 passed, build
  OK). Deployment https://compilance-mmppmkaph-chandans-projects-8e0b4ca0.vercel.app (dpl_F9RTWMsT3ifMhibS49Rf8Fd6dgWC).
  No edge function deployed; no migration; no secret or env var changed; nothing pushed.
  Byte compare against the repo reference build (%TEMP%\cos-b3-1-2-ref), HTTP 200 on every fetch: 18 of 18 compares
  identical (9 assets on each of www.complianceos.co.in and complianceos.co.in); both hosts serve index-DOnqagsP.js
  (330187e5a2cdd945) and index-BWrmIJYg.css (973b32c2d5fa6f41).
  Headers (www): /?demo 200 with X-Robots-Tag: noindex, nofollow; /?demo=brc 200 with X-Robots-Tag: noindex, nofollow;
  / 200 with no X-Robots-Tag; /cbam-check 200.
  Live page in Chrome DevTools (signed out): loads index-DOnqagsP.js, no console errors or warnings. The signed-in
  AA & EPCG and RoDTEP Recovery screens were not probed (the DevTools browser is not signed in; the owner signs in by
  hand): left to the owner's live review.
  `node scripts/live-state.mjs` run after the deploy (read-only): LIVE_STATE.md regenerated; 0 files changed since
  the frontend build; 6 stale functions and 8 uncommitted source files, as before (the owner's own function edits).
  Rollback, one command: promote https://compilance-7hd2qke5d-chandans-projects-8e0b4ca0.vercel.app (B-3.1.1).
OWNER LIVE REVIEW (16 Nov 2026): owner's reply, verbatim: "ok". Release B-3.1.2 stays live; rollback not used.
  Rollback target, unused: https://compilance-7hd2qke5d-chandans-projects-8e0b4ca0.vercel.app (B-3.1.1;
  index-CjylZTOX.js).

## Release B-3.2 (2026-11-24): Invoices, Masters and Shipments on the design system - LIVE, owner ok 24 Nov 2026 ("check everything and then we can go ahead")

Phases 02.3 (eight plans) and 02.4 (six plans). PREPARED at 687a758, export `%TEMP%\cos-release-687a758`, reference `%TEMP%\cos-release-687a758-ref`, assets index-DTYb4B93.js and index-BN-KAIOV.css. FRONTEND ONLY: no edge function, migration, secret, env var, database write, push or new dependency. The uncommitted supabase/functions edits and untracked files are not in it.

**What changes for users**
- Invoices and Masters: the 02.3 list (design-system pages, forms and tables), plus ' - Default' after a bank, 'Choose from Masters…', 'this unnumbered draft' in the print labels, a wider id column.
- Shipments: one header with one 'Add shipment' button. The list is a table (cards on a phone): name that opens the shipment, destination, date as 15 Mar 2025, status in words, a Checks column (gate, sanctions, CBAM) and destination risk with High, Medium or Low. An opened shipment sits in a plain frame with its summary; the gate check, landed cost, HS check, customs draft, deal pack and TReDS panels are as before. Calculate Landed Cost, Download Deal Pack, Generate Filing Payload and Generate TReDS Request are now secondary buttons; Run Compliance Check is the one main button.
- Add form: a panel (full-screen sheet on a phone), Save stays disabled until name, product, destination and date are set, date typed as dd/mm/yyyy, HS suggestions are buttons you can reach by keyboard, same draft and invoice-upload behaviour. Loading, failed-with-Retry and empty states.
- Smaller: button hover colours now show; '1 bill', '1 order', '1 claim', '1 invoice line'; Dashboard update dates as 15 Jul 2026.

**Decisions for the owner to look at**
- New page descriptions of Invoices, Masters and Shipments (D-27).
- Print-label wording for an unnumbered draft.
- 'Discard changes' keeps what you typed and the saved draft.
- After Save the form closes; a failed save cannot be reported (owner item in BACKLOG.md).
- NOT in this release: AA expired-but-active counting and the RoDTEP day count (separate quick fix, money rigor).

**Gates (on HEAD 687a758):** tsc clean; full suite 133 files, 3411 tests pass (plus the new zero guard); token check passes (Shipments.tsx fontSize 95 to 71, fontWeight 20 to 11, radius 3 to 2; new files at zero); ESLint ratchet not above base 7eb7179; reference and export builds pass; protected files, package files, index.html, public and vercel.json unchanged since 7eb7179.

**LIVE (2026-11-24, HEAD 687a758, owner said go):** www.complianceos.co.in and complianceos.co.in both serve index-BN-KAIOV.css and index-DTYb4B93.js; byte compare 18 of 18 identical; /?demo and /?demo=brc 200 with noindex; / 200; /cbam-check 200. Signed-in live checks (Chrome DevTools, your session, read-only): PASS 1 one h1 on Shipments; 2 six columns, one primary, dates 6 Oct 2026, no ISO dates, opened shipment frame with sentence-case labels and one primary (Run Compliance Check); 3 no sideways scroll at phone width with a shipment open; 6 Settings and Checklist tabs 44px or more, nothing clipped; 7 Dashboard update dates 18 Nov 2026. WARNING (backlog, not a blocker): at about 930px country names break mid-word and Checks badges clip inside the scrolling table. Second pass: all 18 screens render with one h1, no crash text, no sideways scroll; Invoices, Masters, IGST, RoDTEP, AA/EPCG and BRC pages show no raw ISO dates; the Add shipment form opens as a section with focus on its heading, Save disabled with the hint, no draft written, Discard changes returns focus to Add shipment; console has no errors or warnings. Not probed: a card with all three badges at 390 (window minimum was 500). Noted, earlier release, not B-3.2: RoDTEP shows two primary buttons.

**Owner steps:** reply `go`, `preview` or `hold`. After the deploy look at the live app and reply `ok` or `roll back`. Rollback target https://compilance-mmppmkaph-chandans-projects-8e0b4ca0.vercel.app (index-DOnqagsP.js, index-BWrmIJYg.css).

**Live checks (read-only, Claude in Chrome, your session, no writes, no typing in the Shipments form):** 1 one h1 per page on Shipments, Invoices, Masters; 2 Shipments table columns and an opened shipment at 1280; 3 the cards at 390 and no sideways scroll with a shipment open (Finance inputs and panels); 4 a long country name wraps at 930; 5 the Checks cell with three badges wraps at 930 and in the card at 390 (if such a shipment exists); 6 Settings and Checklist tabs at 390 wrap, each 44px or more, underline intact; 7 Dashboard update dates read 15 Jul 2026.

## Release B-3.3 (2026-12-01): Checks, Updates, Settings, Plans, Onboarding and public CBAM checker on the design system - LIVE, owner ok 1 Dec 2026
- Changed for users: Phases 02.5 to 02.7 on ds parts (Checks I and II, Updates, Settings and Accountant access, Checklist, Plans, Onboarding and "What's your problem?" as ds dialogs with focus trap, public CBAM checker with labelled fields and Covered / Not covered words). No money logic.
- Gates at c3d4764: tsc clean, vitest 3877/3877 (use --maxWorkers=3; full parallel run times out at 5s), check:tokens pass, eslint ratchet 0.
- Token baseline now only: LandingPage, Dashboard, CADashboard, Shipments (D-26 detail panels, Phase 4), regulatory-db, theme/index.ts, index.css (16px root pinned by test). Guard test added.
- Verify block: both hosts serve index-BehVII7K.js and index-rZc-PXbx.css, byte compare 18/18, /?demo and /?demo=brc noindex, / 200, /cbam-check 200.
- Owner go: 1 Dec 2026. Owner ok: 1 Dec 2026. Signed-in Chrome checks at 390/930/1440 NOT run (extension not connected); owner looked.
- Open: 6 stale edge functions (not touched).

## Release C-1 (2026-12-01): Navigation and routing (Phase 3) - LIVE, owner ok 1 Dec 2026
- Changed for users: every screen has its own address (react-router), so Back, refresh and pasted links work; sidebar is grouped (HOME, PIPELINE, CHECKS, RECOVERIES, UPDATES) from one list; CA Dashboard only for CA accounts; no Importer card at sign-up; with the paywall on, a locked screen shows a lock in the sidebar and a locked card at its URL (paywall is off in production, so no lock shows today).
- Gates at 2effd43: tsc clean, vitest 3952/3952, check:tokens pass, eslint ratchet 0 above base.
- Verify block: both hosts serve index-8YC6FfXF.js and index-rZc-PXbx.css, byte compare 18/18, /?demo and /?demo=brc noindex, / 200, /cbam-check 200, deep link /shipments 200 text/html.
- Owner go: 1 Dec 2026. Owner ok: 1 Dec 2026. Signed-in checks (chrome-devtools, owner signed in): sidebar groups, refresh and Back/Forward on /shipments and /risk, no CA Dashboard, no lock marks at 390 and 1440 OK; 930 not run.
- Open: D-06 first-request gap (/ca-dashboard reachable by address for any signed-in account); locks are presentation only, server checks are Phase 7; 6 stale edge functions (not touched).

## Mockup review (Phase 4, gate M)

- M2 settled 1 Dec 2026 at discuss-phase (D-02): keep the Phase 3 sidebar order (PIPELINE before CHECKS, BRC / FIRC under RECOVERIES). No reorder release.
- M3 left to D1 / Phase 5 (D-03). The exporter home mockup draws the Free first run as assumed and is flagged "Depends on D1".
- Mockups of the shipment page (D), exporter home (E) and CA home are under .planning/phases/04-d-shipment-page/mockups/ (local, not committed). Open index.html; it lists Q1 to Q15 with the default each build plan assumes.
- Approval: approved, all defaults, Q1 to Q15 (2026-12-02, owner reply "approved").

## Next work (phase 2), in order
- MOVED (29 Oct 2026, owner's decision on D2, plan 01-17): FIX-28 (one list of plan names and prices for landing, Upgrade and the Razorpay link) moves to the start of Phase 7; no code changed. Direction: Claude-style plans, each a monthly price plus a usage allowance that resets on a schedule (AI actions metered: document review, contract review, OCR, HS checks, compliance AI; possibly shipments and seats), a usage meter, and the server refuses past the limit. Names, prices and allowances are still to be decided. Until then landing (₹0 / ₹999 / ₹2,499) and Upgrade (₹2,999 / ₹9,999) still disagree; the paywall is off, so nobody is charged.
1. DONE (found 29 Sept; this list was stale): migration
   20260923000001_invoices.sql creates invoices + invoice_line_items; the 11
   non-DB CoO fields moved from Shipment to CoOShipmentInput
   (src/types/index.ts), invoiceNumber/invoiceDate/portOfLoading kept.
2. DONE (found 29 Sept): src/lib/invoice-documents.ts builds Commercial
   Invoice, Proforma and Packing List; generateEUCommercialInvoice is gone.
   Code presence checked only -- bank details / letterhead on a printed
   document not visually re-checked.
3. DONE and LIVE — see the item 3 section above.
4. DONE and LIVE — see the item 4 section below.
4a. DONE and LIVE — see the item 4a section above. Original brief:
   Branches: let two GSTINs of one company reuse an invoice number.
   GST numbers invoices per GSTIN per FY, but invoices_number_unique_per_fy
   is (company, kind, number, FY), so a second state branch's "EXP/001" is
   refused at save. Needs a migration rebuilding that index with
   exporter_gstin (loosening only; existing rows can't violate it), and
   ideally a company_registrations master (GSTIN, state, address, port) as
   a branch picker — fold into item 6. The import already matches by GSTIN
   and needs no change when this lands.
5. DONE and LIVE — see the item 5 section above.
6. DONE and LIVE — see the item 6 section above.

## Production writes already applied — do not repeat
Both were run on 23 Sept with the owner's approval.

1. `supabase db push` applied 20260916000001_fta_agreements_read.
   Verified: policy `fta_agreements_read` now exists on
   public.fta_agreements, so Trade Deals reads the table instead of
   falling back to the built-in literal. `supabase migration list
   --linked` shows both migrations local AND remote — fully in sync.
2. The Meridian GSTIN was corrected in production with a targeted
   UPDATE, NOT by re-running the seed. Two reasons the seed was the
   wrong tool: its `v_email` is still the literal CHANGE_ME@example.com
   and it RAISEs if no account matches, so it cannot run as committed;
   and it DELETEs every shipment, claim and licence for the company
   before reinserting, which is far more than a one-column fix needs.
   Exactly one row had the bad value. Verified after: Meridian Tubes &
   Alloys now holds 27AAECM4512R1Z2, and it is the only company in the
   database with a GSTIN at all, so nothing else fails the new
   validator.

Both migrations are now stamped in .live-state.json via
`node scripts/live-state.mjs --record migration <file>`, so LIVE_STATE
no longer reports them as UNKNOWN. Do the same after any future
migration or function deploy or the ledger goes stale again.

## Note on the demo seed
supabase/seed_demo_meridian.sql still has `v_email :=
'CHANGE_ME@example.com'`. Anyone re-running it must set that to a real
signed-up account first. It is destructive-then-idempotent: it clears
that company's demo rows and rebuilds them.

## Also outstanding
- (Run 3) IGST/BRC forms now link a shipment. 1 BRC row stays unlinked
  by owner decision.
- SECURITY: CA linking — consent flow LIVE in Run 3c (table private,
  RPC-only, accepted-only reads). Production audit before it: 0 CA links.
- Hide GSP/REX where India's preferences are suspended.
- DONE (Run 9): fta_agreements EU row is 'No FTA' (data + code, LIVE).
- (Run 9) Checklist ticks are never saved: the checklist_progress upsert in
  src/App.tsx handleToggleChecklistItem is never awaited/then'd, so
  supabase-js never sends it. Fixing it also needs a decision on its
  onConflict 'company_id,shipment_id,country_code' (shipment_id is null
  there, so it would insert duplicates instead of updating).
- (Run 9) Supabase default privileges still give anon/authenticated ALL on
  any NEW public table: every new-table migration must set its own grants
  (as masters / invoices / ca_relationships do).
- (Run 9) Local stack drift: locally authenticated has table-level UPDATE on
  companies; production has only per-column UPDATE grants (22 columns).
- (Run 8) Constant-based figures still shown: see Run 8 FINDINGS 1-3.
- recovery-digest: DELETED in Run 3 (never deployed).
- api_keys table still exists in production with no code using it; drop it
  only by a deliberate migration if the owner wants.
- (Run 3) IGST/BRC/Licence 0-row update/delete now reported as failures.
- live-state.mjs prints "(1h ago)" for a bundle built a minute earlier.

## Working style
- Ask before writing to the production DB or deploying.
- Jev skill: use ONLY for genuine structured decisions; loading it cost
  26% of a session's usage. The model router is permanently on.
- Keep sessions short — >150k context is where the cost is.

## Release D-1 (3 Dec 2026): the shipment page at /shipments/<id> (Phase 4) - LIVE as index-N1g9dzoM.js, owner ok 3 Dec 2026

- For users: a shipment row opens its own page. Pipeline strip, collapsible stages (Order, Checks, Documents, Customs, Realisation), every tool opens inside its stage, Recoveries and Finance beside it, Records for this shipment with one-click link. Body text 16px. CBAM levy badge now reads "EUR n".
- Gates: tsc clean, 171 files / 4234 tests pass, check:tokens pass, ESLint ratchet b2071ad ok, build ok. B-4 zero guard added; mutation checks 1 to 9 in .planning/phases/04-d-shipment-page/NEXT-STEP.md.
- Commits: f50879c (guards), f1b30ac (patterns); HEAD f1b30ac. Phase verification (VERIFICATION.md) has not been run.
- Verify block: both hosts serve index-JMKR_y-T.css and index-N1g9dzoM.js, 18 of 18 files identical; /?demo and /?demo=brc 200 noindex; / 200; /cbam-check 200; deep link /shipments 200.
- Live checks (read-only, owner signed in to the DevTools browser, no Link clicked): open from list, pasted link + refresh + Back/Forward, strip jump, Records with Link list opened, Recoveries and Finance, FTA panel in Checks, window shipment MTA/EU/2603 shows both dates and no Overdue, 1440, 930 and 500 wide. 390 itself not checked (browser minimum 500).
- Owner go: "deploy" (3 Dec 2026). Owner ok: "ok" (3 Dec 2026). Q7 answered "several fine".
- Open: gate reasons not saved (backlog, compliance_gates); UK destination in embedded EU rules; Label check result line refreshes on toggle.

## Release D-2 (4 Dec 2026): Phase 3 navigation and routing goes live with HEAD 5f1f665 - LIVE as index-N1g9dzoM.js, owner ok 4 Dec 2026

- For users: the address bar decides the screen (flat URLs, Back, refresh and pasted links work); grouped sidebar (HOME, PIPELINE, CHECKS, RECOVERIES, UPDATES); Not found page; public pages stay public; /shipments deep link served by vercel.json rewrite.
- Gates: tsc clean, 171 files / 4234 tests pass, release.mjs prepare build ok. check:tokens and the ESLint ratchet were not rerun this session.
- Verify block: both hosts serve index-JMKR_y-T.css and index-N1g9dzoM.js, 18 of 18 identical; /?demo and /?demo=brc 200 noindex; / 200; /cbam-check 200; deep link /shipments 200.
- Live checks (read-only, owner signed in to the DevTools browser, 1440 wide): pasted /risk, sidebar groups, no CA Dashboard in an exporter account, click-through, Back, refresh on /shipments, unknown address shows Page not found, no console errors. Signed out: /shipments and /risk keep their address. Not checked: 390 and 930 signed in, sign-in return-to-link.
- Owner go: "deploy" (4 Dec 2026). Owner ok: "ok" (4 Dec 2026). Same bundle hash as D-1: the build already live matched HEAD.
- Open: D-06 /ca-dashboard stays reachable by address (owner to confirm); Phase 3 has no VERIFICATION.md.

## Release P-1 (9 Dec 2026) - credits shipped with billing off
Changed for users: Buy credits page (prices only, "not on sale yet"), landing shows credit prices, Team tab and invite links, viewers read-only, Locked cards ready but off. Billing off, every screen open.
Database: migrations 20261208000001..06 pushed (credit ledger, shipment charging and free grant, rate-limit fix, payments, recovery unlock + CA shipment, roles and invites). Production held 1 company / 1 user (demo only).
Functions deployed (12): compliance-ai, contract-review, document-ocr, document-review, hs-checklist, hs-lookup, hs-mismatch-check, label-vision, razorpay-create-link, razorpay-webhook, sanctions-check, whatsapp-alert. No Razorpay keys set.
Gates: tsc, vitest, check:tokens passed on 16054cf.
Verify: www and apex serve index-DklHiadG.js, byte compare 18 of 18 identical, headers ok, live-state 0 unknown / 0 stale. Signed-in check (read-only): dashboard figures unchanged, menu "Buy credits", no console errors.
Owner go: 9 Dec 2026. Owner ok: 9 Dec 2026.

## Release F-1 (13 Dec 2026) - collect once (Phase 8), LIVE, owner ok 13 Dec 2026
Changed for users: IGST and BRC rows appear from the shipping bill; BRC picks an invoice; tools open from a picked shipment; risk, checklist and alerts follow shipments; typed buyers offered into Masters; AA/EPCG export totals count only linked shipments.
Database: owner pushed 20261212000001..2. Backfill predicted 2 IGST + 2 BRC, actual 2 + 2 (1 company), no duplicates, policies and grants outside Phase 8 identical. No functions deployed.
Gates: vitest 4754, integration 128, tsc, tokens, eslint ratchet, check_*.sql, rollback tested locally. HEAD 69671fb.
Verify: www and apex serve index-C0WinsWC.js, byte compare 18 of 18, headers ok, live-state 0 unknown / 0 stale. Signed-in read-only check at 390/930/1440, no console errors (CA view not checked).
Way back: release.mjs rollback <url> first, then scripts/sql/rollback_phase8.sql with the owner's yes. Owner go: 13 Dec 2026. Owner ok: 13 Dec 2026.

## Release G-1 (14 Dec 2026) - missing stage data (Phase 9), LIVE, owner ok 14 Dec 2026
Changed for users: LEO, EGM and shipping bill entry on the shipment page; EDPMS closure by bank or declaration, reopen, printable declaration; Ready to close / Closed filters and bulk close; open now means not closed (home, CA home, alerts, risk, checklist). Billed shipments show Customs "In progress" until a LEO date is added.
Database: owner pushed 20261213000001 (columns, guard, ca_set_shipment_stage, change log). No backfill. No functions deployed.
Gates: vitest 4826, integration 128, tsc, tokens, eslint ratchet, check_*.sql (check_ca_consent needs four seeded users), rollback tested locally. HEAD c5757e2.
Verify: www and apex serve index-BB0kTfnj.js, byte compare 18 of 18, headers ok. Local click-through on 14 Dec (CA home not checked). Signed-in production check NOT run by Claude (Chrome extension not connected).
Backlog: dev-console warning mixing border/borderColor and background/backgroundColor on filter buttons.
Way back: release.mjs rollback <url> first, then scripts/sql/rollback_phase9.sql with the owner's yes (deletes typed LEO/EGM/closure). Owner go: 14 Dec 2026. Owner ok: 14 Dec 2026.

## Release G-1.1 (14 Dec 2026) - quick fixes from the live check, LIVE, owner ok 14 Dec 2026
Changed for users: only official publishers can raise an "Urgent" alert and self-declared drafts are hidden; filed or credited RoDTEP on a shipment shows no filing date; tab icon and onboarding load a 33 KB logo. Frontend only.
Gates: vitest 4831, tsc, tokens, eslint ratchet; both logic fixes mutation-checked. HEAD d1b42cb.
Verify: www and apex serve index-C_htieSz.js, byte compare 18 of 18, headers ok. Signed-in read-only check: Urgent 0, draft gone, MTA/UK/2604 filed line has no "file by".
Open: 97 alerts show "Review soon" (D-11, owner to decide); public/manifest.json still uses the 4 MB logo; filter-button styling warning.
Way back: release.mjs rollback <previous url>. Owner go: 14 Dec 2026. Owner ok: 14 Dec 2026.

## Release G-1.2 (15 Dec 2026) - emblem as app icon and logo, LIVE, owner ok 15 Dec 2026
Changed for users: square emblem icons for the installed app (fabd768); the emblem replaces the shield in the sidebar, landing page, sign-in pop-up and CBAM checker, and is the browser tab icon (5d3c9fe). Frontend only. PDFs and reports unchanged.
Gates: release.mjs prepare passed. Before the CBAM checker edit the full local run had 4 timing failures that passed when run alone; logo screens' tests passed after it.
Verify: www and apex serve index-CYM5I6CZ.js, byte compare 18 of 18, headers ok, /emblem.png 200. Signed-in live check of the sidebar NOT run by Claude (browser tab closed).
Way back: release.mjs rollback <previous url>. Owner ok: 15 Dec 2026.
