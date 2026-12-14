// ============================================================================
// Recoveries for one shipment (Phase 4, plan 04-04, D-11, SHIP-03)
//
// One pure function that gives the shipment page its three money statements:
// RoDTEP, IGST refund and buyer payment. It only CALLS the canonical functions
// and adds no arithmetic of its own:
//   - realisationDue / realisationStatus (src/lib/brc.ts): the due dates and the
//     status, including the 14 Nov 2025 to 4 Jun 2026 window where the law is
//     unsettled and the status is confirm_with_ad, never overdue, until the AD
//     bank's confirmed date is recorded;
//   - deadlineFor, deadlineBadge, normaliseStatus (brc-view-model.ts): a BRC
//     record's deadline and badge;
//   - buildClaimRows, deadlineLabel, isNotCovered, NOT_COVERED_NOTE
//     (rodtep-claims.ts): the RoDTEP figure and its estimated filing date;
//   - invoiceTotals (invoice-documents.ts): the invoiced amount;
//   - igstClaimFigure (igst-figures.ts): the IGST figure.
// It never adds months, never compares days, never subtracts amounts and never
// converts or sums across currencies (Q5): each amount carries its own currency
// as recorded, and there is no "outstanding" figure.
// A missing source is null or an empty list, never a zero.
// No React, no database.
// ============================================================================

import { realisationDue, realisationStatus, type RealisationDue, type RealisationState } from '@/lib/brc'
import {
  deadlineBadge,
  deadlineFor,
  normaliseStatus,
  type BRCRecord,
  type BRCShipment,
  type BRCStatus,
  type DeadlineBadge,
} from '@/components/ds/brc-view-model'
import { localToday } from '@/lib/date'
import { fxIsEstimate } from '@/lib/fx'
import { igstClaimFigure, isNotFiledYet, type IgstFigure, type RefundStatus } from '@/lib/igst-figures'
import { invoiceTotals, type InvoiceDocument } from '@/lib/invoice-documents'
import { buildClaimRows, deadlineLabel, isNotCovered, NOT_COVERED_NOTE } from '@/lib/rodtep-claims'
import { rodtepRateDate } from '@/lib/rodtep'
import type { RodtepClaimStatus, RodtepMatchType, ShipmentLineFigures } from '@/lib/api'
import type { IgstClaimRow, ShipmentRow } from './records'

export interface RecoveriesInput {
  row: ShipmentRow
  /** Per-invoice-line figures when the shipment has an issued commercial invoice, else null. */
  figures: ShipmentLineFigures | null
  /** Newest first (the loader orders them). */
  invoices: InvoiceDocument[]
  igst: IgstClaimRow[]
  /** Newest first (the loader orders them). */
  brc: BRCRecord[]
}

// ---- RoDTEP -----------------------------------------------------------------

export type RodtepDeadline =
  | { kind: 'estimate'; date: string; daysLeft: number; passed: boolean; text: string; title: string }
  | { kind: 'not_covered'; note: string }
  /** Filed or credited: there is nothing left to file. */
  | { kind: 'none' }

export type RodtepRecovery =
  | { kind: 'no_data' }
  | {
      kind: 'claim'
      /** The entitlement in rupees, an estimate; null when it cannot be worked out. */
      amountInr: number | null
      status: RodtepClaimStatus
      /** What RoDTEP Recovery uses to label the figure as an estimate. */
      estimate: {
        /** True while no CBIC-notified rate table covers the shipment date. */
        fxEstimated: boolean
        /** The single-HS rate match; null for a per-line shipment. */
        matchType: RodtepMatchType | null
        /** Invoice lines behind the figure; null for a single-HS shipment. */
        lineCount: number | null
        /** False when some line has no figure, so the total is a floor; null for a single-HS shipment. */
        linesComplete: boolean | null
      }
      deadline: RodtepDeadline
    }

// ---- IGST -------------------------------------------------------------------

export interface IgstRecovery {
  id: string
  amountInr: number | null
  basis: IgstFigure['basis']
  status: RefundStatus
  creditedDate: string | null
  /** An auto row with no ARN yet: shown as "Not filed yet", never as Filed (D-03). */
  notFiledYet: boolean
}

// ---- Buyer payment ----------------------------------------------------------

export interface MoneyAsRecorded {
  /** null when not recorded. */
  amount: number | null
  /** The currency the amount was recorded in; null when unknown. */
  currency: string | null
}

export interface BuyerPaymentLine {
  /** The BRC / FIRC record behind the line; null for the line computed from the shipment alone. */
  recordId: string | null
  source: 'brc' | 'shipment'
  /** The record's saved status with a stored 'overdue' read as pending; null for a shipment-only line. */
  recordStatus: BRCStatus | null
  invoiced: MoneyAsRecorded
  /** Only once the record is realised, in the currency it was realised in. */
  realised: MoneyAsRecorded | null
  due: RealisationDue | null
  state: RealisationState
  badge: DeadlineBadge | null
  /** The 14 Nov 2025 to 4 Jun 2026 window with no AD-confirmed date: both dates are shown. */
  unsettled: boolean
  dates: { computedDue: string | null; alternateDue: string | null; dueDate: string | null }
}

export interface Recoveries {
  rodtep: RodtepRecovery
  igst: IgstRecovery[]
  buyerPayment: BuyerPaymentLine[]
}

function rodtepFor(row: ShipmentRow, figures: ShipmentLineFigures | null, now: Date): RodtepRecovery {
  const claim = buildClaimRows([row], figures ? new Map([[row.id, figures]]) : new Map())[0]
  // No shipping bill (or nothing to compute from): the claim builder drops the row.
  if (!claim) return { kind: 'no_data' }
  const status = claim.rodtep_claim_status
  const deadline: RodtepDeadline = status === 'filed' || status === 'credited'
    ? { kind: 'none' }
    : isNotCovered(rodtepRateDate(row))
      ? { kind: 'not_covered', note: NOT_COVERED_NOTE }
      : { kind: 'estimate', ...deadlineLabel(row.date, now) }
  return {
    kind: 'claim',
    amountInr: claim.entitlement ?? null,
    status: claim.rodtep_claim_status,
    estimate: {
      fxEstimated: fxIsEstimate(row.date),
      matchType: claim.line_rodtep ? null : row.rodtep_match_type,
      lineCount: claim.line_rodtep ? claim.line_rodtep.lines.length : null,
      linesComplete: claim.line_rodtep ? claim.line_rodtep.complete : null,
    },
    deadline,
  }
}

/** Exported so the IGST group can read its own source alone (04-06): it needs no shipment row. */
export function igstFor(claims: IgstClaimRow[]): IgstRecovery[] {
  // created_at is an ISO timestamp, so a text compare orders it; newest first.
  return [...claims]
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
    .map((c): IgstRecovery => {
      const { amount, basis } = igstClaimFigure(c)
      return {
        id: c.id, amountInr: amount, basis, status: c.refund_status, creditedDate: c.credited_date,
        notFiledYet: isNotFiledYet(c),
      }
    })
}

function datesOf(due: RealisationDue | null): BuyerPaymentLine['dates'] {
  return { computedDue: due?.computedDue ?? null, alternateDue: due?.alternateDue ?? null, dueDate: due?.dueDate ?? null }
}

function buyerPaymentFor(input: RecoveriesInput, today: string): BuyerPaymentLine[] {
  const { row, invoices, brc } = input

  if (brc.length === 0) {
    // No BRC record: the same two functions deadlineFor wraps, called directly, with
    // the period running from the shipment date. The invoice currency only matters
    // for exports from 1 Oct 2026 (12 months where invoiced in rupees). Owner
    // decision cr01-a: settlementCurrency stays null.
    // Plan discretion: the currency is the newest non-cancelled linked invoice's,
    // else the shipment's own value currency, else none.
    const invoice = invoices.find((d) => d.invoice.status !== 'cancelled') ?? null
    const due = realisationDue({
      invoiceDate: null,
      invoiceCurrency: invoice?.invoice.currency ?? row.value_currency ?? null,
      settlementCurrency: null,
      shipmentDate: row.date,
      shipmentDateSource: row.date_source,
    })
    const state = realisationStatus(due, false, today)
    return [
      {
        recordId: null,
        source: 'shipment',
        recordStatus: null,
        // An invoice with no lines has no total to show: null, not 0.
        invoiced: {
          amount: invoice && invoice.lines.length > 0 ? invoiceTotals(invoice).amount : null,
          currency: invoice?.invoice.currency ?? null,
        },
        realised: null,
        due,
        state,
        badge: deadlineBadge(state),
        unsettled: due?.needsAdConfirmation ?? false,
        dates: datesOf(due),
      },
    ]
  }

  // The shipment as the BRC screen sees it, so deadlineFor counts from its date.
  const shipment: BRCShipment = {
    id: row.id,
    name: row.name,
    date: row.date,
    shipping_bill_no: row.shipping_bill_no,
    shipment_value: row.shipment_value == null ? null : Number(row.shipment_value),
    value_currency: row.value_currency,
    date_source: row.date_source,
  }
  // The newest non-cancelled invoice, the same one the no-BRC branch reads. A BRC
  // row with no amount (the auto placeholder) falls back to its total, so the
  // buyer-payment figure does not shrink once every billed shipment has a row.
  const invoice = invoices.find((d) => d.invoice.status !== 'cancelled') ?? null
  const invoiceFallback = (record: BRCRecord): MoneyAsRecorded => {
    if (invoice && invoice.lines.length > 0) {
      return { amount: invoiceTotals(invoice).amount, currency: invoice.invoice.currency ?? null }
    }
    return { amount: null, currency: record.invoice_currency }
  }
  return brc.map((record): BuyerPaymentLine => {
    const { due, state } = deadlineFor(record, [shipment], today)
    return {
      recordId: record.id,
      source: 'brc',
      recordStatus: normaliseStatus(record.status),
      invoiced:
        record.invoice_amount == null
          ? invoiceFallback(record)
          : { amount: record.invoice_amount, currency: record.invoice_currency },
      realised:
        record.status === 'realized'
          ? { amount: record.realized_amount, currency: record.realized_currency }
          : null,
      due,
      state,
      badge: deadlineBadge(state),
      unsettled: due?.needsAdConfirmation ?? false,
      dates: datesOf(due),
    }
  })
}

/**
 * The shipment's RoDTEP, IGST and buyer-payment figures. `today` is the local
 * calendar day as YYYY-MM-DD (localToday), so between 00:00 and 05:30 IST the
 * status is not read a day behind; `now` only feeds the RoDTEP filing estimate.
 */
export function recoveriesFor(
  input: RecoveriesInput,
  today: string = localToday(),
  now: Date = new Date(),
): Recoveries {
  return {
    rodtep: rodtepFor(input.row, input.figures, now),
    igst: igstFor(input.igst),
    buyerPayment: buyerPaymentFor(input, today),
  }
}
