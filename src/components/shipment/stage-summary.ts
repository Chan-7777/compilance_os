// ============================================================================
// Collapsed stage summaries (Phase 4, plan 04-07, D-04)
//
// Pure: one line per stage, from the shipment, the recorded records and, for
// Checks, the gate result held in memory. Text follows the UI-SPEC Copywriting
// Contract; Checks follows Q1 and Q11 (a reload keeps only the stored status,
// never invented reasons). A record that is still loading prints the en dash,
// a failed read says so, and nothing here is a tick without a recorded fact.
// ============================================================================

import { describeShipment } from '@/components/views/ShipmentsList.helpers'
import { formatDate } from '@/lib/date'
import { PENDING } from '@/lib/glyphs'
import { formatMoney } from '@/lib/money'
import { checksLine } from './ChecksStage'
import { RECORD_LOAD_ERROR } from './records'
import { recoveriesFor } from './recoveries'
import type { StageKey, StageResult } from './stage-status'
import type { ShipmentRecords } from './useShipmentRecords'
import type { CompanyProfile, GateCheckResult, Shipment } from '@/types'

export interface SummaryContext {
  result: StageResult
  shipment: Shipment
  companyProfile: CompanyProfile
  records: ShipmentRecords
  /** The gate result of a run in this visit, when there is one. */
  gateResult?: GateCheckResult
}

/**
 * "Payment due {date}." or, inside the 14 Nov 2025 to 4 Jun 2026 window with no AD-confirmed date, the
 * wording that asks for the bank (Q4). The date and the window come from recoveriesFor, which calls the
 * canonical realisation rule; nothing is worked out here.
 */
function unrealisedLine(records: ShipmentRecords): string {
  const { row, brc } = records
  if (row.state !== 'ready' || row.data === null || brc.state !== 'ready') {
    return 'Payment not realised yet. Recoveries shows the due date.'
  }
  const lines = recoveriesFor({ row: row.data, figures: null, invoices: [], igst: [], brc: brc.data }).buyerPayment
  if (lines.some((l) => l.unsettled && l.due?.dueSource === 'computed' && l.dates.alternateDue !== null)) {
    return 'Confirm with your AD bank. Both dates shown.'
  }
  const due = lines.find((l) => l.dates.dueDate)?.dates.dueDate
  return due ? `Payment due ${formatDate(due)}.` : 'Payment not realised yet. Recoveries shows the due date.'
}

export function stageSummary(key: StageKey, ctx: SummaryContext): string {
  const { shipment, companyProfile, records } = ctx
  switch (key) {
    case 'order': {
      const { productLabel, countryName } = describeShipment(shipment, companyProfile)
      const amount = shipment.shipmentValue ? `, ${formatMoney(shipment.shipmentValue, shipment.valueCurrency)}` : ''
      return `Saved. ${productLabel} to ${countryName}${amount}.`
    }
    case 'checks':
      return checksLine(shipment, ctx.gateResult)
    case 'docs': {
      if (records.invoices.state === 'loading') return PENDING
      if (records.invoices.state === 'failed') return RECORD_LOAD_ERROR.invoices
      const doc = records.invoices.data.find((d) => d.invoice.status === 'draft' || d.invoice.status === 'issued')
      if (!doc) return 'No invoice linked.'
      const number = doc.invoice.invoiceNumber ?? 'unnumbered draft'
      return `Invoice ${number}, ${doc.invoice.status === 'draft' ? 'Draft' : 'Issued'}.`
    }
    case 'customs': {
      if (!shipment.shippingBillNo || shipment.shippingBillNo.trim() === '') return 'No shipping bill recorded.'
      // Q2: the date shows only when the shipment date came from the shipping-bill import.
      const row = records.row
      const leo = shipment.leoDate ? `LEO ${formatDate(shipment.leoDate)}.` : 'LEO not recorded.'
      if (row.state !== 'ready') return `Shipping bill ${shipment.shippingBillNo}. ${leo}`
      const imported = row.data?.date_source === 'shipping_bill'
      return `Shipping bill ${shipment.shippingBillNo}, ${imported ? formatDate(shipment.date) : 'SB date not recorded'}. ${leo}`
    }
    case 'shipped':
      if (!shipment.egmDate) return 'No EGM recorded.'
      return `EGM ${formatDate(shipment.egmDate)}${shipment.egmNo ? ` (no. ${shipment.egmNo})` : ''}.`
    case 'closure':
      return shipment.edpmsClosedOn ? `Closed ${formatDate(shipment.edpmsClosedOn)}.` : 'Not closed.'
    case 'realisation': {
      if (records.brc.state === 'loading') return PENDING
      if (records.brc.state === 'failed') return RECORD_LOAD_ERROR.brc
      if (records.brc.data.length === 0) return 'No BRC record.'
      const realised = records.brc.data.find((r) => r.status === 'realized')
      if (!realised) return unrealisedLine(records)
      const amount = realised.realized_amount !== null
        ? ` ${formatMoney(realised.realized_amount, realised.realized_currency ?? realised.invoice_currency)}`
        : ''
      const date = realised.realization_date ? ` on ${formatDate(realised.realization_date)}` : ''
      return `Realised${amount}${date}.`
    }
  }
}
