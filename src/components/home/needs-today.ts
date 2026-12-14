// ============================================================================
// "Needs you today" (Phase 5, plan 05-02, HOME-01). Pure.
//
// Deadline first (D-01): overdue and blocked rows, then fewest days left, then
// undated rows; a rupee amount only breaks ties and a foreign amount is never
// converted. The unsettled realisation window is one undated row (D-02).
// ============================================================================

import type { Loadable } from '@/components/shipment/loadable'
import { formatDate, localToday } from '@/lib/date'
import { plural } from '@/lib/plural'
import { buildClaimRows, deadlineLabel, summariseClaims } from '@/lib/rodtep-claims'
import {
  licenceDaysLeft, licenceValidityLabel, obligationPct, type AALicense, type EPCGLicense,
} from '@/lib/licences'
import type { ViewType } from '@/types'
import { isRealised, readyToClose } from '@/lib/edpms-closure'
import { homeBuyerLines, type MoneySources } from './home-money'
import { itemSignoffs, type ItemType, type ReviewData } from '@/lib/ca-review'

export interface NeedsSources extends MoneySources {
  aa: Loadable<AALicense[]>
  epcg: Loadable<EPCGLicense[]>
  review: Loadable<ReviewData>
}

export type NeedsSource = keyof NeedsSources

export type NeedsAction = { label: string; view: ViewType } | { label: string; shipmentId: string }

export interface NeedsRow {
  key: string
  kind: 'realisation' | 'rodtep' | 'licence' | 'igst' | 'gate' | 'invoice' | 'review' | 'closure'
  /** 0 overdue or blocked, 1 dated, 2 undated. */
  tier: 0 | 1 | 2
  daysLeft: number | null
  /** Only an amount recorded in rupees. */
  inrAmount: number | null
  sentence: string
  action: NeedsAction
}

const SOURCES: NeedsSource[] = ['shipments', 'invoices', 'igst', 'brc', 'aa', 'epcg', 'review']

const inr = (amount: unknown, currency: string | null | undefined = 'INR'): number | null => {
  if (amount === null || amount === undefined || currency !== 'INR') return null
  const n = Number(amount)
  return Number.isFinite(n) ? n : null
}

// Nulls sort after numbers in both keys.
const nullsLast = (a: number | null, b: number | null, compare: (x: number, y: number) => number) => {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
  return compare(a, b)
}

function realisationRows(sources: NeedsSources, today: string): NeedsRow[] {
  const { shipments, invoices, brc } = sources
  if (shipments.state !== 'ready' || invoices.state !== 'ready' || brc.state !== 'ready') return []

  const rows: NeedsRow[] = []
  const unsettled: NeedsAction[] = []
  homeBuyerLines(shipments.data.rows, invoices.data, brc.data, today).forEach((line, i) => {
    const action: NeedsAction = line.shipmentId
      ? { label: 'Open shipment', shipmentId: line.shipmentId }
      : { label: 'Open BRC / FIRC', view: 'brc-firc' }
    const { status, daysToDue } = line.state
    if (line.realised !== null || status === 'realised') return
    if (status === 'confirm_with_ad') {
      unsettled.push(action)
      return
    }
    if (!line.badge) return
    rows.push({
      key: `realisation:${line.shipmentId ?? 'unlinked'}:${i}`,
      kind: 'realisation',
      tier: status === 'on_track' ? 1 : 0,
      daysLeft: daysToDue,
      inrAmount: inr(line.invoiced.amount, line.invoiced.currency),
      sentence: `Buyer payment for ${line.label ?? 'a BRC record'}: ${line.badge.text}.`,
      action,
    })
  })

  if (unsettled.length) {
    rows.push({
      key: 'realisation:confirm',
      kind: 'realisation',
      tier: 2,
      daysLeft: null,
      inrAmount: null,
      sentence: `Confirm the due date with your AD bank for ${plural(unsettled.length, 'buyer payment', 'buyer payments')}.`,
      action: unsettled.length === 1 ? unsettled[0] : { label: 'Open BRC / FIRC', view: 'brc-firc' },
    })
  }
  return rows
}

function rodtepRows(sources: NeedsSources, now: Date): NeedsRow[] {
  if (sources.shipments.state !== 'ready') return []
  const { rows, figures } = sources.shipments.data
  const { filingReady, totalFilingReadyInr } = summariseClaims(buildClaimRows(rows, figures))
  if (!filingReady.length) return []
  const earliest = filingReady.map((r) => r.date).sort()[0]
  const label = deadlineLabel(earliest, now)
  return [{
    key: 'rodtep',
    kind: 'rodtep',
    // An estimate is never "overdue", even once it has passed.
    tier: 1,
    daysLeft: label.daysLeft,
    inrAmount: totalFilingReadyInr,
    sentence: `RoDTEP filing for ${plural(filingReady.length, 'shipping bill', 'shipping bills')}: ${label.text}.`,
    action: { label: 'Open RoDTEP Recovery', view: 'rodtep' },
  }]
}

function licenceRows(kind: 'aa' | 'epcg', licences: (AALicense | EPCGLicense)[], today: string): NeedsRow[] {
  const name = kind === 'aa' ? 'AA' : 'EPCG'
  return licences.flatMap((l): NeedsRow[] => {
    const open = l.status === 'active' || (kind === 'epcg' && l.status === 'extended')
    if (!open) return []
    const pct = obligationPct(l.export_fulfilled, l.export_obligation)
    if (pct >= 100) return []
    const days = licenceDaysLeft(l.validity_date, today)
    if (days >= 0 && licenceValidityLabel(kind, l.status, days).tone !== 'warning') return []
    const met = Number(l.export_obligation) > 0 ? `, export obligation ${pct}% met as entered` : ''
    const when = days < 0
      ? `validity ended ${formatDate(l.validity_date)}`
      : `valid till ${formatDate(l.validity_date)} (${plural(days, 'day', 'days')} left)`
    return [{
      key: `${kind}:${l.id}`,
      kind: 'licence',
      tier: days < 0 ? 0 : 1,
      daysLeft: days,
      inrAmount: inr(l.export_obligation),
      sentence: `${name} licence ${l.license_no}: ${when}${met}.`,
      action: { label: 'Open AA & EPCG', view: 'license-tracker' },
    }]
  })
}

function igstRows(sources: NeedsSources): NeedsRow[] {
  if (sources.igst.state !== 'ready') return []
  return sources.igst.data
    .filter((c) => c.refund_status === 'deficiency_memo')
    .map((c): NeedsRow => ({
      key: `igst:${c.id}`,
      kind: 'igst',
      tier: 0,
      daysLeft: null,
      inrAmount: inr(c.igst_paid),
      sentence: `IGST refund for shipping bill ${c.shipping_bill_no} is held on a deficiency memo.`,
      action: { label: 'Open IGST Refunds', view: 'igst-tracker' },
    }))
}

function gateRows(sources: NeedsSources): NeedsRow[] {
  if (sources.shipments.state !== 'ready') return []
  return sources.shipments.data.rows
    .filter((r) => r.gate_status === 'blocked')
    .map((r): NeedsRow => ({
      key: `gate:${r.id}`,
      kind: 'gate',
      tier: 0,
      daysLeft: null,
      inrAmount: inr(r.shipment_value, r.value_currency),
      sentence: `Compliance check blocked on ${r.name}.`,
      action: { label: 'Open shipment', shipmentId: r.id },
    }))
}

function invoiceRows(sources: NeedsSources): NeedsRow[] {
  if (sources.invoices.state !== 'ready') return []
  const unlinked = sources.invoices.data.filter((d) => !d.invoice.shipmentId && d.invoice.status !== 'cancelled')
  if (!unlinked.length) return []
  return [{
    key: 'invoices:unlinked',
    kind: 'invoice',
    tier: 2,
    daysLeft: null,
    inrAmount: null,
    sentence: unlinked.length === 1
      ? `Invoice ${unlinked[0].invoice.invoiceNumber} is not linked to a shipment.`
      : `${unlinked.length} invoices are not linked to a shipment.`,
    action: { label: 'Link invoice', view: 'invoices' },
  }]
}

/** Realised, billed and not yet marked closed (D-15). No deadline is stated. */
function closureRows(sources: NeedsSources): NeedsRow[] {
  if (sources.shipments.state !== 'ready' || sources.brc.state !== 'ready') return []
  const brc = sources.brc.data
  const ready = sources.shipments.data.rows.filter((r) => readyToClose(
    { shippingBillNo: r.shipping_bill_no ?? undefined, edpmsClosedOn: r.edpms_closed_on ?? undefined },
    isRealised(brc.filter((b) => b.shipment_id === r.id)),
  ))
  if (!ready.length) return []
  const one = ready.length === 1
  return [{
    key: 'closure',
    kind: 'closure',
    tier: 2,
    daysLeft: null,
    inrAmount: null,
    sentence: one
      ? `Buyer payment realised for shipping bill ${ready[0].shipping_bill_no}: once your bank closes the EDPMS entry, mark it closed.`
      : `Buyer payment realised for ${ready.length} shipping bills: once your bank closes the EDPMS entries, mark them closed.`,
    action: one ? { label: 'Open shipment', shipmentId: ready[0].id } : { label: 'Open Shipments', view: 'shipments' },
  }]
}

const REVIEW_VIEW: Record<ItemType, ViewType> = {
  invoice: 'invoices', igst: 'igst-tracker', brc: 'brc-firc', rodtep: 'rodtep', checklist: 'checklist',
}

/** A firm's latest word on an item is "needs fix" and the item is unchanged since (D-10). */
function reviewRows(sources: NeedsSources): NeedsRow[] {
  if (sources.review.state !== 'ready') return []
  const { items, review } = sources.review.data
  const firms = [...new Set(review.signoffs.map((s) => s.ca_company_id))]
  return items.flatMap((item) => firms.flatMap((firm): NeedsRow[] => {
    const latest = itemSignoffs(item, review.signoffs, firm)[0]
    if (!latest || latest.status !== 'needs_fix' || latest.changed_at) return []
    const comment = (latest.comment ?? '').replace(/\s+/g, ' ')
    const short = comment.length > 80 ? `${comment.slice(0, 80)}\u2026` : comment
    return [{
      key: `review:${firm}:${item.type}:${item.id}`,
      kind: 'review',
      tier: 0,
      daysLeft: null,
      inrAmount: null,
      sentence: `${latest.ca_display_name ?? 'Your accountant'} asked for a fix on ${item.label}: ${short}`,
      action: item.shipmentId
        ? { label: 'Open', shipmentId: item.shipmentId }
        : { label: 'Open', view: REVIEW_VIEW[item.type] },
    }]
  }))
}

export function needsToday(sources: NeedsSources, today: string = localToday(), now: Date = new Date()) {
  const rows = [
    ...realisationRows(sources, today),
    ...gateRows(sources),
    ...reviewRows(sources),
    ...igstRows(sources),
    ...(sources.aa.state === 'ready' ? licenceRows('aa', sources.aa.data, today) : []),
    ...(sources.epcg.state === 'ready' ? licenceRows('epcg', sources.epcg.data, today) : []),
    ...rodtepRows(sources, now),
    ...invoiceRows(sources),
    ...closureRows(sources),
  ]
  // Array.sort is stable, so rows equal on all three keep their input order.
  rows.sort((a, b) =>
    a.tier - b.tier ||
    nullsLast(a.daysLeft, b.daysLeft, (x, y) => x - y) ||
    nullsLast(a.inrAmount, b.inrAmount, (x, y) => y - x))

  return {
    rows,
    pending: SOURCES.some((s) => sources[s].state === 'loading'),
    failed: SOURCES.filter((s) => sources[s].state === 'failed'),
  }
}
