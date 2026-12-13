// ============================================================================
// Money waiting (Phase 5, plan 05-01, HOME-02). Pure.
//
// Every figure comes from a canonical function; nothing is converted, and
// amounts of different currencies are never added.
// ============================================================================

import { allLoaded, ready, type Loadable } from '@/components/shipment/loadable'
import { recoveriesFor, type BuyerPaymentLine } from '@/components/shipment/recoveries'
import { deadlineBadge, deadlineFor, recordLabel, type BRCRecord } from '@/components/ds/brc-view-model'
import { buildClaimRows, isNotCovered, summariseClaims, unclaimedRodtepInr } from '@/lib/rodtep-claims'
import { rodtepRateDate } from '@/lib/rodtep'
import { igstTotals, isNotFiledYet } from '@/lib/igst-figures'
import { totalsByCurrency, type CurrencyTotal } from '@/lib/money'
import { localToday } from '@/lib/date'
import type { InvoiceDocument } from '@/lib/invoice-documents'
import type { IgstClaimRow } from '@/components/shipment/records'
import type { HomeShipmentRow, HomeShipments } from './home-data'

export interface MoneySources {
  shipments: Loadable<HomeShipments>
  invoices: Loadable<InvoiceDocument[]>
  igst: Loadable<IgstClaimRow[]>
  brc: Loadable<BRCRecord[]>
}

export type RodtepWaiting =
  | { kind: 'no_bills' }
  | { kind: 'bills'; totalInr: number; count: number; notCoveredCount: number }

export interface MoneyWaitingFigures {
  rodtep: Loadable<RodtepWaiting>
  igst: Loadable<{ pendingInr: number | null; count: number }>
  buyer: Loadable<{ totals: CurrencyTotal[] }>
}

export interface HomeBuyerLine {
  shipmentId: string | null
  label: string | null
  invoiced: BuyerPaymentLine['invoiced']
  realised: BuyerPaymentLine['realised']
  state: BuyerPaymentLine['state']
  badge: BuyerPaymentLine['badge']
  unsettled: boolean
}

/**
 * Buyer-payment lines across the company. A shipment with neither a shipping
 * bill nor a BRC record has not been exported, so its period has not started.
 */
export function homeBuyerLines(
  rows: HomeShipmentRow[],
  invoices: InvoiceDocument[],
  brc: BRCRecord[],
  today: string = localToday(),
): HomeBuyerLine[] {
  const out: HomeBuyerLine[] = []
  const known = new Set(rows.map((r) => r.id))

  for (const row of rows) {
    const records = brc.filter((b) => b.shipment_id === row.id)
    if (!row.shipping_bill_no && records.length === 0) continue
    const { buyerPayment } = recoveriesFor(
      { row, figures: null, invoices: invoices.filter((d) => d.invoice.shipmentId === row.id), igst: [], brc: records },
      today,
    )
    for (const l of buyerPayment) {
      out.push({
        shipmentId: row.id, label: row.name, invoiced: l.invoiced, realised: l.realised,
        state: l.state, badge: l.badge, unsettled: l.unsettled,
      })
    }
  }

  // Records with no shipment (or one not in the list) still carry money owed.
  for (const record of brc) {
    if (record.shipment_id && known.has(record.shipment_id)) continue
    const { due, state } = deadlineFor(record, [], today)
    out.push({
      shipmentId: null,
      label: recordLabel(record),
      invoiced: { amount: record.invoice_amount, currency: record.invoice_currency },
      realised: record.status === 'realized'
        ? { amount: record.realized_amount, currency: record.realized_currency }
        : null,
      state,
      badge: deadlineBadge(state),
      unsettled: due?.needsAdConfirmation ?? false,
    })
  }
  return out
}

function map<T, U>(l: Loadable<T>, f: (data: T) => U): Loadable<U> {
  return l.state === 'ready' ? ready(f(l.data)) : l
}

export function moneyWaiting(sources: MoneySources, today: string = localToday()): MoneyWaitingFigures {
  const { shipments, invoices, igst, brc } = sources

  const rodtep = map(shipments, ({ rows, figures }): RodtepWaiting => {
    if (!rows.some((r) => r.shipping_bill_no)) return { kind: 'no_bills' }
    const { totalInr, count } = unclaimedRodtepInr(rows, figures)
    const notCoveredCount = summariseClaims(buildClaimRows(rows, figures)).open.filter((r) => isNotCovered(rodtepRateDate(r))).length
    return { kind: 'bills', totalInr, count, notCoveredCount }
  })

  const igstWaiting = map(igst, (claims) => ({
    // null (no data yet), never 0, when no claim has an amount; placeholders are not money pending.
    pendingInr: claims.length ? igstTotals(claims).pending : null,
    count: claims.filter((c) => c.refund_status !== 'credited' && !isNotFiledYet(c)).length,
  }))

  const buyer = map(
    allLoaded<[HomeShipments, InvoiceDocument[], BRCRecord[]]>(shipments, invoices, brc),
    ([s, inv, records]) => {
      const open = homeBuyerLines(s.rows, inv, records, today).filter((l) => l.realised === null)
      return { totals: totalsByCurrency(open, (l) => l.invoiced.amount, (l) => l.invoiced.currency).totals }
    },
  )

  return { rodtep, igst: igstWaiting, buyer }
}
