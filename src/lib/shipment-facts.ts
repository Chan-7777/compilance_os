// ============================================================================
// Shipment facts: what the shipment's own issued commercial invoice says.
//
// One loader shared by every screen that needs invoice facts for a shipment
// (HS mismatch check now; ICEGATE filing and emissions weight next). Values come
// from the invoice as recorded: a missing value is null, never a default, and
// nothing is converted. A shipment with no issued commercial invoice has no facts.
// ============================================================================

import { supabase } from './supabase'
import { getHSProduct } from '@/data/hs-product-db'
import type { Shipment } from '@/types'

export interface ShipmentFactLine {
  lineNo: number
  description: string
  hsCode: string
  amount: number | null
  netWeightKg: number | null
  grossWeightKg: number | null
  packageCount: number | null
  packageKind: string | null
}

export interface ShipmentFacts {
  invoiceNumber: string | null
  currency: string | null
  fxRateInr: number | null
  fxRateDate: string | null
  buyerName: string | null
  portOfLoading: string | null
  portOfDischarge: string | null
  destinationCountry: string | null
  paymentTerms: string | null
  incoterm: string | null
  freightAmount: number | null
  insuranceAmount: number | null
  lines: ShipmentFactLine[]
}

const INVOICE_COLUMNS =
  'invoice_number, invoice_date, currency, fx_rate_inr, fx_rate_date, buyer_name, port_of_loading, port_of_discharge, ' +
  'destination_country, payment_terms, incoterm, freight_amount, insurance_amount, ' +
  'invoice_line_items(line_no, description, hs_code, amount, net_weight_kg, gross_weight_kg, package_count, package_kind)'

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

/**
 * Facts from the shipment's most recent issued commercial invoice (by invoice date),
 * or null when it has none. Throws when the read fails, so a caller can tell "no
 * invoice" from "could not look".
 */
export async function loadShipmentFacts(shipmentId: string): Promise<ShipmentFacts | null> {
  const { data, error } = await supabase
    .from('invoices')
    .select(INVOICE_COLUMNS)
    .eq('shipment_id', shipmentId)
    .eq('kind', 'commercial')
    .eq('status', 'issued')
    .order('invoice_date', { ascending: false, nullsFirst: false })
    .limit(1)
  if (error) throw new Error(error.message)

  const row = ((data ?? []) as unknown as Array<Record<string, unknown>>)[0]
  if (!row) return null

  const rawLines = (row.invoice_line_items ?? []) as Array<Record<string, unknown>>
  const lines = rawLines
    .map((l): ShipmentFactLine => ({
      lineNo: Number(l.line_no),
      description: String(l.description ?? ''),
      hsCode: String(l.hs_code ?? ''),
      amount: num(l.amount),
      netWeightKg: num(l.net_weight_kg),
      grossWeightKg: num(l.gross_weight_kg),
      packageCount: num(l.package_count),
      packageKind: text(l.package_kind),
    }))
    .sort((a, b) => a.lineNo - b.lineNo)

  return {
    invoiceNumber: text(row.invoice_number),
    currency: text(row.currency),
    fxRateInr: num(row.fx_rate_inr),
    fxRateDate: text(row.fx_rate_date),
    buyerName: text(row.buyer_name),
    portOfLoading: text(row.port_of_loading),
    portOfDischarge: text(row.port_of_discharge),
    destinationCountry: text(row.destination_country),
    paymentTerms: text(row.payment_terms),
    incoterm: text(row.incoterm),
    freightAmount: num(row.freight_amount),
    insuranceAmount: num(row.insurance_amount),
    lines,
  }
}

const digits = (hs: string | null | undefined) => (hs ?? '').replace(/\D/g, '')

/**
 * Two HS codes name the same code when their digits are equal, or when both have at
 * least 4 digits and one digit string starts with the other (6 vs 8 digits).
 * Punctuation is ignored; a code with no digits matches nothing.
 */
export function sameHsCode(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = digits(a)
  const y = digits(b)
  if (!x || !y) return false
  if (x === y) return true
  return x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))
}

/**
 * A real product description for the shipment's HS code: the invoice line for that
 * HS code, else the first invoice line, else the HS product name. Null when none of
 * these exist; callers must not invent one (and must never send the category id).
 */
export function productDescriptionFor(
  shipment: Pick<Shipment, 'hsCode'>,
  facts: ShipmentFacts | null,
): string | null {
  const described = (facts?.lines ?? []).filter(l => l.description.trim())
  const wanted = digits(shipment.hsCode)

  if (described.length > 0) {
    // Same code, then the same code at a different precision (6 vs 8 digits).
    const exact = wanted ? described.find(l => digits(l.hsCode) === wanted) : undefined
    const related = described.find(l => sameHsCode(l.hsCode, shipment.hsCode))
    return (exact ?? related ?? described[0]).description.trim()
  }

  const name = shipment.hsCode ? getHSProduct(shipment.hsCode.trim())?.name : undefined
  return name && name.trim() ? name.trim() : null
}

// ── Net weight per HS code ───────────────────────────────────────────────────
// One per-HS weight rule shared by the Gate and the CBAM estimator. Each invoice
// line counts for at most one HS code, so no kilogram is counted twice. A gap
// (no matching line, or a matching line without a positive net weight) is "not on
// file", never a smaller total. Nothing is derived from the shipment's value.

/** The distinct HS codes on the invoice lines (digits-distinct, as written), in line order. */
export function invoiceHsCodes(facts: ShipmentFacts | null): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const l of facts?.lines ?? []) {
    const d = digits(l.hsCode)
    if (!d || seen.has(d)) continue
    seen.add(d)
    out.push(l.hsCode)
  }
  return out
}

export interface HsWeight {
  hsCode: string
  /** The invoice lines attributed to this code. */
  lines: ShipmentFactLine[]
  /** Summed net weight of those lines; null when there are none or any lacks a positive net weight. */
  kg: number | null
}

/**
 * Net weight per HS code. Each invoice line goes to at most one code: the first code
 * whose digits equal the line's, else the first code at another precision. A line
 * with no HS digits goes to no code. One entry per given code, in the given order.
 */
export function hsLineWeights(facts: ShipmentFacts | null, hsCodes: string[]): HsWeight[] {
  const entries: HsWeight[] = hsCodes.map(hsCode => ({ hsCode, lines: [], kg: null }))
  for (const line of facts?.lines ?? []) {
    if (!digits(line.hsCode)) continue
    const target =
      entries.find(e => digits(e.hsCode) && digits(e.hsCode) === digits(line.hsCode)) ??
      entries.find(e => sameHsCode(e.hsCode, line.hsCode))
    target?.lines.push(line)
  }
  for (const e of entries) {
    if (e.lines.length === 0) continue
    let total = 0
    let complete = true
    for (const l of e.lines) {
      if (l.netWeightKg === null || !(l.netWeightKg > 0)) { complete = false; break }
      total += l.netWeightKg
    }
    e.kg = complete ? total : null
  }
  return entries
}
