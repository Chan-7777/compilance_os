// ============================================================================
// What a tool is given from a picked shipment (Phase 8, D-05 to D-08).
//
// The shipment page is the one place the exporter's facts are collected; a tool starts from
// them. For each value a tool asks for there are three outcomes: exactly one option (ready),
// several (the person chooses: nothing is ever picked silently) or none (with the reason).
// Amounts stay in each invoice's own currency and carry the invoice number as their source;
// nothing here converts or adds across currencies. Pure: no database, no React.
// ============================================================================

import { invoiceTotals, type InvoiceDocument } from './invoice-documents'

/** The shipment columns the derivation reads. */
export interface ToolShipmentFacts {
  id: string
  name: string
  product: string | null
  country: string | null
  buyer_name: string | null
  hs_code: string | null
}

/** A shipment still in progress: not yet delivered. The one rule for "open" (research A2). */
export const isOpenShipment = (s: { status: string | null }): boolean => s.status !== 'delivered'

export type ToolNeed = 'amount' | 'hs' | 'buyerCountry'

export const NO_INVOICE_YET = 'No invoice yet'

export interface AmountOption {
  invoiceId: string
  invoiceNumber: string | null
  /** Sum of the invoice's line amounts, in the invoice's own currency. */
  amount: number
  currency: string
  /** Where the figure comes from, as printed beside it: "Invoice INV-12". */
  source: string
}

export type Needed<T> =
  | { state: 'ready'; value: T }
  | { state: 'choose'; options: T[] }
  | { state: 'none'; reason: string }

export interface ToolInput {
  product: string
  destination: string
  buyerName: string | null
  /** Every option there is, whether or not the tool asked for it. */
  choices: { hs: string[]; amount: AmountOption[]; buyerCountry: string[] }
  hs?: Needed<string>
  amount?: Needed<AmountOption>
  buyerCountry?: Needed<string>
  /** The worst of the values asked for: none, else choose, else ready. */
  state: 'ready' | 'choose' | 'none'
}

/** Only issued commercial invoices describe what shipped: the rule the line figures use. */
function counting(invoices: InvoiceDocument[]): InvoiceDocument[] {
  return invoices.filter(d => d.invoice.kind === 'commercial' && d.invoice.status === 'issued')
}

function distinct(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => typeof v === 'string' && v.trim() !== ''))]
}

function needed<T>(options: T[], none: string): Needed<T> {
  if (options.length === 0) return { state: 'none', reason: none }
  if (options.length === 1) return { state: 'ready', value: options[0] }
  return { state: 'choose', options }
}

function overall(parts: (Needed<unknown> | undefined)[]): ToolInput['state'] {
  const states = parts.filter((p): p is Needed<unknown> => p !== undefined).map(p => p.state)
  if (states.includes('none')) return 'none'
  if (states.includes('choose')) return 'choose'
  return 'ready'
}

export function deriveToolInput(
  shipment: ToolShipmentFacts,
  invoices: InvoiceDocument[],
  needs: readonly ToolNeed[],
): ToolInput {
  const docs = counting(invoices)

  const amountChoices = docs.map((d): AmountOption => ({
    invoiceId: d.invoice.id,
    invoiceNumber: d.invoice.invoiceNumber,
    amount: invoiceTotals(d).amount,
    currency: d.invoice.currency,
    source: d.invoice.invoiceNumber ? `Invoice ${d.invoice.invoiceNumber}` : 'Issued invoice',
  }))

  const lineHs = distinct(docs.flatMap(d => d.lines.map(l => l.hsCode)))
  const hsChoices = lineHs.length > 0 ? lineHs : distinct([shipment.hs_code])

  const invoiceCountries = distinct(docs.map(d => d.invoice.buyerCountry))
  const countryChoices = invoiceCountries.length > 0 ? invoiceCountries : distinct([shipment.country])

  const out: ToolInput = {
    product: shipment.product ?? '',
    destination: shipment.country ?? '',
    buyerName: shipment.buyer_name,
    choices: { hs: hsChoices, amount: amountChoices, buyerCountry: countryChoices },
    state: 'ready',
  }
  if (needs.includes('amount')) out.amount = needed(amountChoices, NO_INVOICE_YET)
  if (needs.includes('hs')) out.hs = needed(hsChoices, 'No HS code yet')
  if (needs.includes('buyerCountry')) out.buyerCountry = needed(countryChoices, 'No buyer country yet')
  out.state = overall([out.amount, out.hs, out.buyerCountry])
  return out
}

/** What the person chose for each value that had several options: the invoice id, or the HS code or country itself. */
export type ToolChoices = Partial<Record<ToolNeed, string>>

function resolve<T>(n: Needed<T> | undefined, pick: string | undefined, key: (o: T) => string): Needed<T> | undefined {
  if (!n || n.state !== 'choose' || pick === undefined) return n
  const hit = n.options.find(o => key(o) === pick)
  return hit === undefined ? n : { state: 'ready', value: hit }
}

/** The input with each choice applied; a choice that is not one of the options changes nothing. */
export function withChoices(input: ToolInput, picks: ToolChoices): ToolInput {
  const amount = resolve(input.amount, picks.amount, o => o.invoiceId)
  const hs = resolve(input.hs, picks.hs, o => o)
  const buyerCountry = resolve(input.buyerCountry, picks.buyerCountry, o => o)
  const out: ToolInput = { ...input }
  if (amount) out.amount = amount
  if (hs) out.hs = hs
  if (buyerCountry) out.buyerCountry = buyerCountry
  out.state = overall([out.amount, out.hs, out.buyerCountry])
  return out
}
