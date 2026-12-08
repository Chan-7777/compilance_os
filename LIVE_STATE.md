# What is live right now

Generated 8 Dec 2026, 3:46 pm by `node scripts/live-state.mjs`. Do not edit by hand - rerun it.

This repo has three independent release paths and none of them is `git push`.
The frontend ships when someone runs `vercel --prod` **from their working tree**,
so uncommitted files can be live and committed files can be absent. Edge functions
and migrations ship one at a time, by hand. Anything this file cannot verify is
marked UNKNOWN rather than assumed.

## Features

What each change actually is, and whether it reached production. A feature
counts as live only when every part of it is - UI shipped but migration
never run reads NOT LIVE, because to a user it does not work.

| Status | Feature | What it does |
|---|---|---|
| **PARTLY UNKNOWN** | Onboarding keeps the answers it collects | Company profile writes onboarded_at and trade_role, and the gate closes as well as opens, so the modal stops reappearing on every reload. |
| **LIVE** | Paywall off for demos | Gating is behind VITE_ENFORCE_PAYWALL, so every screen is reachable unless that env var is set to 'true'. |
| **LIVE** | Alerts are relevant and readable | Feed HTML and double-escaped entities are stripped, duplicates dropped, and only product-relevant items stay critical. |
| **LIVE** | Sidebar logo is not a 4 MB PNG | Inline shield SVG plus wordmark, replacing the white-boxed logo.png. |
| **MISSING** | Dashboard shows real unclaimed RoDTEP | Dashboard prefers the figure computed from actual shipping bills over the turnover-band estimate, and captions which one it used. |
| **LIVE** | Trade agreement status comes from the database | fta_agreements overlays the built-in table at runtime, and the screen shows how old the data is. |
| **LIVE** | CBAM emissions use EU default values | climatiq-emissions looks up the CBAM default for the HS code's CN prefix instead of failing, and the panel appears once rather than per market. |
| **LIVE** | DGFT Certificate of Origin - Phase 1 | Maps a shipment onto the DGFT CoO payload, validates it before submission, and carries the reference maps. No live DGFT call yet. |
| **LIVE** | Demo seed for Meridian Tubes & Alloys | Re-runnable seed with 8 shipments, IGST claims, BRC/FIRC and licences, for demoing to a real exporter. |

**Onboarding keeps the answers it collects - PARTLY UNKNOWN**

- `migration 20260910000001_onboarding_completion.sql` - unknown: not recorded as applied
- `migration 20260915000001_companies_update_policy.sql` - unknown: not recorded as applied

**Dashboard shows real unclaimed RoDTEP - MISSING**

- `src/App.tsx` - missing: marker "rodtepUnclaimed" not in file
- `src/components/views/Dashboard.tsx` - missing: marker "rodtepUnclaimed" not in file

## Frontend

| | |
|---|---|
| Live bundle built | 8 Dec 2026, 3:41 pm (1h ago) |
| Deployment | https://compilance-c6hjl6iwm-chandans-projects-8e0b4ca0.vercel.app |
| Checked via | vercel cli |
| Source files changed since | **0** |

No source file has changed since the last production deploy.

## Edge functions

Deploy status comes from the ledger in `.live-state.json`, stamped by
`node scripts/live-state.mjs --record function <name>` right after each
`supabase functions deploy`. A function never stamped shows as UNKNOWN.

| Function | Code last changed | Last recorded deploy | Status |
|---|---|---|---|
| `climatiq-emissions` | 83d ago | 75d ago | live |
| `compliance-ai` | 5d ago | 68d ago | STALE - local code is newer |
| `contract-review` | 5d ago | 75d ago | STALE - local code is newer |
| `customs-filing` | 40d ago | 40d ago | live |
| `document-ocr` | 5d ago | 75d ago | STALE - local code is newer |
| `document-review` | 5d ago | 75d ago | STALE - local code is newer |
| `fetch-regulatory-feeds` | 266d ago | 75d ago | live |
| `hs-checklist` | 5d ago | 75d ago | STALE - local code is newer |
| `hs-lookup` | 265d ago | 75d ago | live |
| `hs-mismatch-check` | 5d ago | 75d ago | STALE - local code is newer |
| `label-vision` | 259d ago | 75d ago | live |
| `razorpay-create-link` | 40d ago | 40d ago | live |
| `razorpay-webhook` | 180d ago | 75d ago | live |
| `regulatory-alerts` | 266d ago | 75d ago | live |
| `sanctions-check` | 180d ago | 70d ago | live |
| `treds-financing` | 88d ago | 70d ago | live |
| `whatsapp-alert` | 88d ago | 70d ago | live |
| `whatsapp-vendor-outreach` | 283d ago | 75d ago | live |
| `zonos-classify` | 284d ago | 75d ago | live |
| `zonos-landed-cost` | 284d ago | 75d ago | live |

## Migrations

| File | In git | Recorded as applied |
|---|---|---|
| `20260101000000_baseline_prod_schema.sql` | yes | 23 Sept 2026, 8:55 am |
| `20260916000001_fta_agreements_read.sql` | yes | 23 Sept 2026, 8:55 am |
| `20260923000001_invoices.sql` | yes | 23 Sept 2026, 9:19 am |
| `20260923000002_invoice_documents.sql` | yes | 23 Sept 2026, 11:27 am |
| `20260923000003_invoice_freight_insurance.sql` | yes | 23 Sept 2026, 1:31 pm |
| `20260924000001_masters.sql` | yes | 23 Sept 2026, 8:45 pm |
| `20260924000002_invoice_number_per_gstin.sql` | yes | 23 Sept 2026, 9:18 pm |
| `20260929000001_ca_relationships_contain.sql` | yes | 29 Sept 2026, 5:24 pm |
| `20260929000002_ca_consent.sql` | yes | 29 Sept 2026, 6:25 pm |
| `20260930000001_rodtep_rates_validity.sql` | yes | UNKNOWN |
| `20261001000001_rodtep_rates_read_only.sql` | yes | UNKNOWN |
| `20261006000001_revoke_truncate_and_unused_writes.sql` | yes | 6 Oct 2026, 4:09 pm |
| `20261009000001_realisation_dates.sql` | yes | UNKNOWN |
| `20261027000001_checklist_progress_nulls_not_distinct.sql` | yes | 28 Oct 2026, 8:38 am |
| `20261207000001_ca_scope_and_role.sql` | yes | 8 Dec 2026, 2:55 pm |
| `20261207000002_ca_recovery_writes.sql` | yes | 8 Dec 2026, 2:55 pm |
| `20261207000003_ca_review.sql` | yes | 8 Dec 2026, 2:55 pm |

To check what the database really has, run this in the Supabase SQL editor:

```sql
select version, name from supabase_migrations.schema_migrations order by version;
```

Loose `supabase/*.sql` files are not tracked here at all - they were pasted in by hand.

## Uncommitted work

Branch `recover-untracked-edge-functions` at `89d55e2` - fix(06-10): let an owner or admin change the account role in Settings (1h ago).

**8 source file(s) exist only on this machine.** If this disk dies, production cannot be rebuilt.

- `M supabase/functions/compliance-ai/index.ts`
- `M supabase/functions/contract-review/index.ts`
- `M supabase/functions/document-ocr/index.ts`
- `M supabase/functions/document-review/index.ts`
- `M supabase/functions/hs-checklist/index.ts`
- `M supabase/functions/hs-mismatch-check/index.ts`
- `?? scripts/projections-model.mjs`
- `?? supabase/.branches/`
