// ============================================================================
// RoDTEP claims on file: which are open, which are filing-ready, and the
// unclaimed rupee figure. The Dashboard, RoDTEP Recovery and the CA dashboard
// all read the figure from here, so the three screens cannot disagree.
//
// Rules:
// - A claim needs a shipping bill.
// - Open = unclaimed or rejected. A rejected claim is money not yet received,
//   so it stays in the open total, shown with its status.
// - Filing-ready = unclaimed only (a rejected claim needs rectifying first),
//   a scheduled rate (never the 0.5% default), and an export date inside the
//   notified window (RODTEP_NOTIFIED_UNTIL).
// - Entitlement is unchanged: per invoice line when the shipment has an issued
//   commercial invoice, else shipment value x cached rate, converted on the
//   shipment date.
// ============================================================================

import type { RodtepMatchType, RodtepClaimStatus, ShipmentLineFigures } from './api'
import { formatDate } from './date'
import { convertToINR } from './fx'
import { NBSP } from './glyphs'
import { isRodtepNotified, rodtepRateDate, RODTEP_NOTIFIED_UNTIL } from './rodtep'
import { filingReadyInr, type LinesRodtep } from './shipment-lines'

export interface RawClaimShipment {
  id: string
  date: string
  leo_date?: string | null
  shipping_bill_no: string | null
  hs_code: string | null
  shipment_value: number | string | null
  value_currency: string | null
  rodtep_rate: number | string | null
  rodtep_match_type: RodtepMatchType | null
  rodtep_claimed: boolean | null
  rodtep_claim_status: RodtepClaimStatus | null
}

export type ClaimRow<T extends RawClaimShipment> = Omit<T, 'rodtep_claim_status'> & {
  rodtep_claim_status: RodtepClaimStatus
  entitlement?: number
  line_rodtep?: LinesRodtep | null
}

type Figures = Map<string, Pick<ShipmentLineFigures, 'primaryHs' | 'rodtep'>>

function num(v: number | string | null): number | null {
  if (v == null) return null
  const n = typeof v === 'number' ? v : parseFloat(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Rows that can carry a claim, with status and entitlement resolved. Rows
 * with no shipping bill are dropped; so are single-HS rows with no HS code
 * or value.
 */
export function buildClaimRows<T extends RawClaimShipment>(rows: T[], figures: Figures): ClaimRow<T>[] {
  return rows.flatMap((s): ClaimRow<T>[] => {
    if (!s.shipping_bill_no) return []
    const status: RodtepClaimStatus = s.rodtep_claim_status ?? (s.rodtep_claimed ? 'filed' : 'unclaimed')
    const f = figures.get(s.id)
    if (f) {
      return [{
        ...s,
        hs_code: f.primaryHs ?? s.hs_code,
        rodtep_claim_status: status,
        entitlement: f.rodtep.amountInr ?? undefined,
        line_rodtep: f.rodtep,
      }]
    }
    const value = num(s.shipment_value)
    if (s.hs_code == null || value == null) return []
    const rate = num(s.rodtep_rate) ?? 0
    const inr = convertToINR(value, s.value_currency ?? undefined, s.date)
    return [{
      ...s,
      rodtep_claim_status: status,
      entitlement: rate > 0 ? Math.round(inr * (rate / 100)) : undefined,
    }]
  })
}

/** Export dated after the notified window: no rate to claim against. */
export function isNotCovered(date: string): boolean {
  return !isRodtepNotified(date)
}

function isOpen(r: ClaimRow<RawClaimShipment>): boolean {
  return (r.rodtep_claim_status === 'unclaimed' || r.rodtep_claim_status === 'rejected') && r.entitlement !== undefined
}

/** The part of a row's entitlement that may go in a claim file. */
export function filingReadyAmountInr(row: ClaimRow<RawClaimShipment>): number {
  return row.line_rodtep ? filingReadyInr(row.line_rodtep) : (row.entitlement ?? 0)
}

export function isFilingReady(row: ClaimRow<RawClaimShipment>): boolean {
  if (row.rodtep_claim_status !== 'unclaimed' || row.entitlement === undefined) return false
  if (isNotCovered(rodtepRateDate(row))) return false
  // Per-line shipments are judged by their lines' own rate matches, never the
  // shipment-level match type (which describes the single-HS lookup).
  return row.line_rodtep ? filingReadyAmountInr(row) > 0 : row.rodtep_match_type !== 'default'
}

export function summariseClaims<R extends ClaimRow<RawClaimShipment>>(rows: R[]) {
  const open = rows.filter(isOpen)
  const filingReady = open.filter(isFilingReady)
  return {
    open,
    filingReady,
    totalOpenInr: open.reduce((sum, r) => sum + (r.entitlement ?? 0), 0),
    totalFilingReadyInr: filingReady.reduce((sum, r) => sum + filingReadyAmountInr(r), 0),
  }
}

/** The Dashboard's and CA dashboard's figure: RoDTEP Recovery's open total. */
export function unclaimedRodtepInr(rows: RawClaimShipment[], figures: Figures): { totalInr: number; count: number } {
  const { open, totalOpenInr } = summariseClaims(buildClaimRows(rows, figures))
  return { totalInr: totalOpenInr, count: open.length }
}

/**
 * Estimated e-scrip date: one year from the SHIPMENT date. The rule counts one
 * year from scroll generation, which the app does not record, so this is an
 * early estimate. Calculation unchanged from the old getDeadline. The text prints
 * the date in the one display format with no-break spaces; `date` stays YYYY-MM-DD
 * for machine use.
 */
export function deadlineLabel(shipmentDate: string, now: Date = new Date()) {
  const d = new Date(shipmentDate)
  d.setFullYear(d.getFullYear() + 1)
  const date = d.toISOString().slice(0, 10)
  const daysLeft = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  const passed = daysLeft < 0
  const shown = formatDate(date).replace(/ /g, NBSP)
  return {
    date,
    daysLeft,
    passed,
    text: passed ? `est. date passed (~${shown}, from shipment date)` : `file by ~${shown} (est. from shipment date)`,
    title:
      'Estimated as one year from the shipment date. The e-scrip is due within one year of the Customs scroll ' +
      'being generated, which is later and is not recorded here. Secondary sources (unconfirmed) say that if no ' +
      'e-scrip is created in that year, Customs creates one automatically.',
  }
}

export const NOT_COVERED_NOTE = `Not covered: no notified rate after ${RODTEP_NOTIFIED_UNTIL} (DGFT may extend the scheme)`
