# ComplianceOS — UX Spec (agreed terms)

Agreed with the owner on 2026-10-08. This is the reference for every UI/UX
change. Rules marked "owner rule" came from the owner; regulatory values are
stored as config and must be sourced before release (see Open questions).

## 1. Principles

1. **One pipeline per shipment.** Every feature serves a stage. Nothing is removed.
2. **Collect once, use everywhere.** Data entered once is reused by every later
   stage. The user only types what the system cannot know.
3. **Easy, not complicated.** Fixes remove steps from the user's work; they do
   not add screens.
4. **Nothing pretends.** Every control works, failed saves say so, no claim the
   product cannot back.

## 2. Main track (one shipment)

```
Order → Checks → Documents → Customs → Shipped → Realisation → Closure
```

| Stage | Contains today |
|---|---|
| Order | Proforma, buyer/product masters |
| Checks | Sanctions/gate, HS mismatch, FTA, CBAM/EU, labels, contract review |
| Documents | Commercial invoice, packing list, document review |
| Customs | Shipping bill (SB import), LEO, ICEGATE payload |
| Shipped | EGM, transit |
| Realisation | Buyer payment due, BRC/FIRC, recoveries (below) |
| Closure | EDPMS entry marked off |

Rules (owner rules):
- **Checks decide which documents are required.** Documents never come before Checks.
- **Closure = EDPMS entry marked off**, not "buyer paid". Shipping bills up to
  ₹10 lakh can be closed by exporter declaration, individually or quarterly in bulk.

## 3. Side tracks (optional, never block the main track)

**Finance**
- Pre-shipment credit: available from Order (against LC / firm order).
- Post-shipment credit: available after Customs (against export bill).
- Packing credit is adjusted from export bill proceeds.
- Show compliance status next to each finance option; never lock finance behind Checks.

**Recoveries** (under Realisation, each tracked separately)
- Buyer payment
- RoDTEP / drawback
- IGST refund

## 4. Realisation deadline (owner rule; config, not code)

- 9 months from shipment date (goods) / invoice date (services).
- 12 months if invoiced or settled in INR.
- AD bank can extend → per-shipment extension field.
- Stored as **versioned config with an effective date** (current rule effective
  2026-10-01), never hardcoded.
- **Overdue alert:** unpaid more than 1 year past due date → warn that future
  exports are only against full advance or irrevocable LC.

## 5. Roles

Both roles are primary. Two home screens, **one shared shipment model and one
shared shipment detail screen**. Permissions decide what each role can edit or approve.

| | Exporter | CA / CHA |
|---|---|---|
| Home | Own shipments, action-first: next step per shipment | Client list → their shipments, sorted/filtered by what needs attention |
| Each row shows | Main-track stage, finance options, pending recoveries, EDPMS status | Docs awaiting review/sign-off, failed checks, realisation deadlines near, overdue receivables, open EDPMS |
| Data | Enters data | Reviews, comments, signs off; may enter data on a client's behalf |

- One exporter ↔ many CAs/CHAs; one CA/CHA ↔ many exporters.
- Role chosen at sign-up. A user with both roles can switch homes.
- Shipment detail opened by a CA = the exporter's screen + review/sign-off actions.

## 6. Screens

- **Exporter home** — shipments with stage, blocker and one next action; ₹ waiting in recoveries.
- **CA home** — clients × attention filters; click-through to shipment detail.
- **Shipment detail** — stages top to bottom; each existing tool lives inside its
  stage, pre-filled from the shipment; side tracks shown beside the main track.
- **Sidebar** — same screens, grouped by stage, in pipeline order.

## 7. Collect-once rules

- A shipment with an SB automatically gets its IGST refund row, RoDTEP row and
  realisation deadline. The user adds only what the system cannot know (ARN,
  realisation date, BRC/FIRC number).
- Tools open with the shipment's own HS, product, buyer and country; no global
  default product.
- AA/EPCG export obligations count from linked shipments.

## 8. Resolved (2026-10-08)

1. **Realisation period:** owner rule is correct. FEMA 23(R)/2026-RB Reg 5(1),
   amended by FEMA 23(R)/(1)/2026-RB (22 Sept 2026, gazetted 24 Sept), in force
   1 Oct 2026: 9 months / 12 months INR. Verified on rbi.org.in (Id=13277,
   footnotes 2–4: "Prior to substitution … fifteen months / eighteen months").
   `brc.ts` still encodes the pre-amendment 15/18 → fix as its own release.
2. **Reg 13 (verified):** advance/LC restriction applies only when proceeds stay
   unrealised beyond one year from the due date (or AD-extended date). UI shows
   "overdue" first; the advance/LC warning only after that year.
3. **RoDTEP:** extended to 31 Dec 2026, DGFT Notification 41/2026-27
   (30 Sept 2026). Verified on content.dgft.gov.in.
4. **Stage boundary:** LEO ends Customs; EGM belongs to Shipped.

## 9. Open questions

1. **Exports of 14 Nov 2025 – 4 Jun 2026.** RBI's text is silent. FEMA
   23(R)/(7)/2025-RB (gazetted 14 Nov 2025) changed 9→15 months; FEMA
   23(R)/(8)/2026-RB (5 Jun 2026) changed 15→9 months. Neither has a saving or
   transitional clause. Only secondary sources say this window keeps 15 months.
   Needs owner/lawyer decision.
