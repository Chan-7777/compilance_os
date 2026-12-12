// BRC / FIRC view model (Release B-1 pilot). Pure types and functions shared by
// the pilot view and, in Release B-2, by the live container. No JSX and no
// database, API or views-folder import: this file must stay safe for the public
// ?demo=brc page (D-13, T-02-13). Deadlines still come from src/lib/brc.ts,
// unchanged; money goes through src/lib/money.ts and is never converted or
// summed across currencies (DS-02).

import {
  realisationDue,
  realisationStatus,
  type RealisationDue,
  type RealisationState,
} from '@/lib/brc'
import { formatDate, localToday } from '@/lib/date'
import { invoiceDocumentFromRows, invoiceTotals, type InvoiceDocument } from '@/lib/invoice-documents'
import { formatMoneyCompact, totalsByCurrency } from '@/lib/money'
import { NO_VALUE } from '@/lib/glyphs'

export type DocType = 'brc' | 'firc'
export type BRCStatus = 'pending' | 'partial' | 'realized' | 'overdue'

/**
 * The invoice a record is linked to, read with the list (Phase 8, D-04). The
 * total is the sum of that invoice's lines, null when it has none; it is shown
 * labelled as coming from the invoice, never copied into the record.
 */
export interface BRCLinkedInvoice {
  number: string | null
  date: string | null
  currency: string | null
  total: number | null
}

/** One choice in the invoice picker: an invoice of the chosen shipment. */
export interface BRCInvoiceOption {
  id: string
  number: string | null
  date: string | null
  currency: string
  total: number | null
}

export interface BRCRecord {
  id: string
  shipment_id: string | null
  /** The invoice picked from the shipment's own invoices; null on an older record. */
  invoice_id?: string | null
  /** The linked invoice as the list read it; absent when none is linked. */
  invoice?: BRCLinkedInvoice | null
  document_type: DocType
  document_no: string | null
  invoice_no: string | null
  invoice_date: string | null
  /** Null on the placeholder row the database creates (Phase 8, D-03): no amount yet, never 0. */
  invoice_amount: number | null
  invoice_currency: string | null
  realized_amount: number | null
  realized_currency: string | null
  realization_date: string | null
  bank_name: string | null
  ad_code: string | null
  status: BRCStatus
  notes: string | null
  ad_extended_due_date: string | null
  ad_confirmed_due_date: string | null
  created_at: string
}

export interface BRCShipment {
  id: string
  name: string
  date: string
  shipping_bill_no: string | null
  shipment_value: number | null
  value_currency: string | null
  /** Where `date` came from: a shipping-bill import or typed in. */
  date_source: 'shipping_bill' | 'entered' | null
}

// ---- Regulatory wording (HR-9, HR-10) --------------------------------------
// Copied character for character from src/components/views/BRCFIRCTracker.tsx,
// without its "Note:" prefix. A test compares them with the live file, so a
// drift in either fails. Release B-2 moves the note out of the tracker and
// rewrites that comparison on purpose.
export const REALISATION_NOTE =
  'For exports from 1 Oct 2026, proceeds must be realised within 9 months of shipment (12 months where invoiced or settled in rupees), under FEMA 23(R)/2026-RB as amended on 22 Sep 2026. Earlier exports keep the period in force when they were shipped. For exports between 14 Nov 2025 and 4 Jun 2026 the period is not settled, so both dates are shown until your AD bank confirms the due date. Your AD bank can extend the period; enter its new date on the record.'

export const RESTRICTED_NOTE =
  'If proceeds stay unrealised more than one year past the due date, further exports may be made only against full advance payment or an irrevocable letter of credit.'

// ---- Status and deadlines ---------------------------------------------------

/** Overdue is computed, never typed: a row saved as 'overdue' is shown and counted as pending. */
export function normaliseStatus(status: BRCStatus): BRCStatus {
  return status === 'overdue' ? 'pending' : status
}

// localToday now lives in src/lib/date.ts (one local "today" for every screen);
// re-exported so every current import from this file keeps working.
export { localToday }

export interface Deadline {
  due: RealisationDue | null
  state: RealisationState
}

/**
 * The period runs from the linked shipment's date; with no shipment (or one not
 * in the list) it is estimated from the invoice date and labelled so.
 */
export function deadlineFor(
  record: BRCRecord,
  shipments: BRCShipment[],
  asOf: string | Date = localToday(),
): Deadline {
  const shipment = record.shipment_id ? shipments.find(s => s.id === record.shipment_id) : undefined
  const due = realisationDue({
    invoiceDate: record.invoice_date,
    invoiceCurrency: record.invoice_currency,
    // CR-01, owner decision cr01-a (2026-11-05): the invoice currency alone
    // decides between the 9 and 12 month period. record.realized_currency is
    // 'INR' on every saved row (form and database default; the form has no
    // settlement-currency field), so passing it on would read every USD or EUR
    // invoice dated on or after 1 Oct 2026 as "settled in rupees" and give it
    // 12 months instead of 9. Pass the settlement currency here once a real
    // "settled in INR" field exists. The rule itself stays in src/lib/brc.ts.
    settlementCurrency: null,
    shipmentDate: shipment?.date ?? null,
    shipmentDateSource: shipment?.date_source ?? null,
    adExtendedDueDate: record.ad_extended_due_date,
    adConfirmedDueDate: record.ad_confirmed_due_date,
  })
  return { due, state: realisationStatus(due, record.status === 'realized', asOf) }
}

export interface DeadlineBadge {
  text: string
  tone: 'warning' | 'danger'
}

/**
 * The one deadline badge for a row, chosen by the realisation state (EP-03).
 * Realised rows, unknown rows and rows more than 30 days out have none.
 */
export function deadlineBadge(state: RealisationState): DeadlineBadge | null {
  const days = state.daysToDue ?? 0
  switch (state.status) {
    case 'confirm_with_ad':
      return { text: 'Confirm with your AD bank', tone: 'warning' }
    case 'on_track':
      if (days > 30) return null
      return { text: days === 0 ? 'Due today' : `${days} day${days === 1 ? '' : 's'} left`, tone: 'warning' }
    case 'overdue':
      return { text: `Overdue · ${-days} day${days === -1 ? '' : 's'}`, tone: 'danger' }
    case 'advance_or_lc_only':
      return {
        text: 'Overdue over 1 year: further exports only against full advance or irrevocable LC',
        tone: 'danger',
      }
    default:
      return null
  }
}

/**
 * What names a record in a list or a confirmation: the linked invoice's number,
 * else an older typed invoice no, else its document no.
 */
export function recordLabel(record: BRCRecord): string | null {
  return record.invoice?.number || record.invoice_no || record.document_no || null
}

// ---- Invoice picker (Phase 8, D-04) -----------------------------------------

/** An invoice document as a picker option. A total needs at least one line. */
export function toInvoiceOption(doc: InvoiceDocument): BRCInvoiceOption {
  return {
    id: doc.invoice.id,
    number: doc.invoice.invoiceNumber,
    date: doc.invoice.invoiceDate,
    currency: doc.invoice.currency,
    total: doc.lines.length > 0 ? invoiceTotals(doc).amount : null,
  }
}

/** The shipment's invoices a record may link to: cancelled ones are void and left out. */
export function usableInvoiceOptions(docs: InvoiceDocument[]): BRCInvoiceOption[] {
  return docs.filter(d => d.invoice.status !== 'cancelled').map(toInvoiceOption)
}

/** "INV-12 · 8 Aug 2026 · EUR"; a draft with no number yet reads "Draft invoice". */
export function invoiceOptionLabel(o: BRCInvoiceOption): string {
  return [o.number ?? 'Draft invoice', o.date ? formatDate(o.date.slice(0, 10)) : null, o.currency]
    .filter(Boolean)
    .join(' · ')
}

/** The invoice joined to a list row (invoice:invoices(...)), as the record carries it. */
export function linkedInvoiceFromJoin(raw: unknown): BRCLinkedInvoice | null {
  if (!raw || typeof raw !== 'object') return null
  const j = raw as {
    invoice_number?: string | null
    invoice_date?: string | null
    currency?: string | null
    invoice_line_items?: { amount: number | string | null }[] | null
  }
  const lines = j.invoice_line_items ?? []
  const doc = invoiceDocumentFromRows(
    { id: '', currency: j.currency },
    lines.map((l, i) => ({ line_no: i + 1, amount: l.amount })),
  )
  return {
    number: j.invoice_number ?? null,
    date: j.invoice_date ?? null,
    currency: j.currency ?? null,
    total: lines.length > 0 ? invoiceTotals(doc).amount : null,
  }
}

/** The amount a row shows and where it came from. */
export interface InvoicedFigure {
  amount: number | null
  currency: string | null
  /** "from invoice INV-12" when the figure is the linked invoice's total, else null. */
  source: string | null
}

/**
 * The row's own amount; else the linked invoice's total, labelled as coming from
 * that invoice; else nothing (null, which the screen words "No data yet"). The
 * invoice total is read at display time and never stored on the record (D-03).
 */
export function invoicedFigure(r: BRCRecord): InvoicedFigure {
  if (r.invoice_amount != null) return { amount: r.invoice_amount, currency: r.invoice_currency, source: null }
  const inv = r.invoice
  if (inv && inv.total != null) {
    return {
      amount: inv.total,
      currency: inv.currency ?? r.invoice_currency,
      source: inv.number ? `from invoice ${inv.number}` : 'from the linked invoice',
    }
  }
  return { amount: null, currency: r.invoice_currency, source: null }
}

// ---- Stat strip ---------------------------------------------------------------

export interface StatSub {
  text: string
  /** The view turns a tone into an icon; the word is always in the text. */
  tone?: 'success' | 'danger'
}

export interface BRCStat {
  label: string
  values: string[]
  waiting: boolean
  sub?: StatSub
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** One printed line per currency, in the order totalsByCurrency gives (alphabetical). */
function lines(totals: { currency: string; total: number }[]): string[] {
  return totals.length === 0 ? [NO_VALUE] : totals.map(t => formatMoneyCompact(t.total, t.currency))
}

/**
 * The four stat cells. A waiting cell carries no values and no sub-line, so a
 * zero or "none overdue" can never come from a load that has not finished. The
 * deadline cell also waits for the shipments (its dates depend on them).
 */
export function brcStats(
  records: BRCRecord[],
  shipments: BRCShipment[],
  wait: { loading: boolean; shipmentsLoading: boolean },
  asOf: string | Date = localToday(),
): BRCStat[] {
  // A row saved as 'overdue' is pending (overdue is computed, never typed), so a
  // caller that passes the raw rows cannot make one drop out of every count (IN-12).
  const rows = records.map(r => (r.status === 'overdue' ? { ...r, status: normaliseStatus(r.status) } : r))
  const invoiced = totalsByCurrency(rows, r => r.invoice_amount, r => r.invoice_currency)
  const realisedRows = rows.filter(r => r.status === 'realized')
  // A realised row with no amount is counted, not filled in from the
  // (foreign-currency) invoice amount.
  const realised = totalsByCurrency(realisedRows, r => r.realized_amount, r => r.realized_currency ?? 'INR')
  const pending = rows.filter(r => r.status === 'pending' || r.status === 'partial').length

  const stateOf = (r: BRCRecord) => deadlineFor(r, shipments, asOf).state.status
  const states = rows.map(stateOf)
  const overdue = states.filter(s => s === 'overdue' || s === 'advance_or_lc_only').length
  const confirm = states.filter(s => s === 'confirm_with_ad').length

  const make = (label: string, waiting: boolean, values: string[], sub: StatSub): BRCStat =>
    waiting ? { label, values: [], waiting: true } : { label, values, waiting: false, sub }

  return [
    make('Total invoiced', wait.loading, lines(invoiced.totals), {
      text: `${plural(rows.length, 'invoice', 'invoices')}${invoiced.missingAmount > 0 ? ` · ${invoiced.missingAmount} with no amount recorded` : ''}`,
    }),
    // IN-05, owner decision in05-a (2026-11-05): the figure adds only rows marked
    // fully realised, so the label says so. A part-realised amount is not in it.
    make('Fully realised', wait.loading, lines(realised.totals), {
      text: `${realisedRows.length} realised${realised.missingAmount > 0 ? ` · ${realised.missingAmount} with no amount recorded` : ''}`,
    }),
    make('Pending / partial', wait.loading, [String(pending)], { text: 'awaiting realisation' }),
    make('Past realisation deadline', wait.loading || wait.shipmentsLoading, [String(overdue)], {
      text: [
        overdue > 0 ? 'action required' : 'none overdue',
        confirm > 0 ? `${confirm} to confirm with your AD bank` : null,
      ].filter(Boolean).join(' · '),
      tone: overdue > 0 ? 'danger' : 'success',
    }),
  ]
}

// ---- Linked shipment --------------------------------------------------------

/** The calendar day of a date or timestamp string, as YYYY-MM-DD. */
function calendarDay(value: string): string {
  return value.slice(0, 10)
}

/** Name, ship date in the house format ("8 Oct 2026", DS-03) and shipping bill. */
export function shipmentOptionLabel(s: BRCShipment): string {
  return [s.name, s.date ? formatDate(calendarDay(s.date)) : null, s.shipping_bill_no ? `SB ${s.shipping_bill_no}` : null]
    .filter(Boolean)
    .join(' · ')
}

// ---- Form and save payload ---------------------------------------------------
// These follow the live tracker (BRCFIRCTracker.tsx handleSave, handleEdit,
// pickShipment) rule for rule, so Release B-2 can hand BRCRecordInput to the
// database unchanged. The payload carries no company id: the container adds it.

export interface BRCForm {
  shipment_id: string
  /** The chosen invoice's id, '' when none. */
  invoice_id: string
  document_type: DocType
  document_no: string
  /**
   * An invoice no typed before invoices could be picked. Shown read-only as "Not
   * linked" and never written back: the form has no typed invoice number (D-04).
   */
  legacy_invoice_no: string
  /** ISO YYYY-MM-DD or ''. */
  invoice_date: string
  invoice_amount: string
  invoice_currency: string
  realized_amount: string
  realized_currency: string
  realization_date: string
  bank_name: string
  ad_code: string
  status: BRCStatus
  notes: string
  ad_extended_due_date: string
  ad_confirmed_due_date: string
}

export const BLANK_FORM: BRCForm = {
  shipment_id: '',
  invoice_id: '',
  document_type: 'brc',
  document_no: '',
  legacy_invoice_no: '',
  invoice_date: '',
  invoice_amount: '',
  invoice_currency: 'USD',
  realized_amount: '',
  realized_currency: 'INR',
  realization_date: '',
  bank_name: '',
  ad_code: '',
  status: 'pending',
  notes: '',
  ad_extended_due_date: '',
  ad_confirmed_due_date: '',
}

export interface BRCRecordInput {
  shipment_id: string | null
  invoice_id: string | null
  document_type: DocType
  document_no: string | null
  invoice_date: string | null
  /** Null when none is typed: the row reads "No data yet", never 0 (D-03). */
  invoice_amount: number | null
  invoice_currency: string
  realized_amount: number | null
  realized_currency: string
  realization_date: string | null
  bank_name: string | null
  ad_code: string | null
  status: BRCStatus
  notes: string | null
  ad_extended_due_date: string | null
  ad_confirmed_due_date: string | null
}

/** Edit fill: dates sliced to the day, numbers to strings, nulls to ''. */
export function formFromRecord(r: BRCRecord): BRCForm {
  return {
    shipment_id: r.shipment_id ?? '',
    invoice_id: r.invoice_id ?? '',
    document_type: r.document_type,
    document_no: r.document_no ?? '',
    legacy_invoice_no: r.invoice_no ?? '',
    invoice_date: r.invoice_date?.slice(0, 10) ?? '',
    invoice_amount: r.invoice_amount?.toString() ?? '',
    invoice_currency: r.invoice_currency ?? 'USD',
    realized_amount: r.realized_amount?.toString() ?? '',
    realized_currency: r.realized_currency ?? 'INR',
    realization_date: r.realization_date?.slice(0, 10) ?? '',
    bank_name: r.bank_name ?? '',
    ad_code: r.ad_code ?? '',
    status: r.status,
    notes: r.notes ?? '',
    ad_extended_due_date: r.ad_extended_due_date?.slice(0, 10) ?? '',
    ad_confirmed_due_date: r.ad_confirmed_due_date?.slice(0, 10) ?? '',
  }
}

/** The save payload: trimmed text or null, parseFloat amounts, realised currency INR by default. */
export function toRecordInput(f: BRCForm): BRCRecordInput {
  return {
    shipment_id: f.shipment_id || null,
    invoice_id: f.invoice_id || null,
    document_type: f.document_type,
    document_no: f.document_no.trim() || null,
    invoice_date: f.invoice_date || null,
    invoice_amount: f.invoice_amount.trim() ? parseFloat(f.invoice_amount) : null,
    invoice_currency: f.invoice_currency,
    realized_amount: f.realized_amount ? parseFloat(f.realized_amount) : null,
    realized_currency: f.realized_currency || 'INR',
    realization_date: f.realization_date || null,
    bank_name: f.bank_name.trim() || null,
    ad_code: f.ad_code.trim() || null,
    status: f.status,
    notes: f.notes.trim() || null,
    ad_extended_due_date: f.ad_extended_due_date || null,
    ad_confirmed_due_date: f.ad_confirmed_due_date || null,
  }
}

export interface FormErrors {
  invoice_amount?: string
}

/**
 * Only what the system cannot know is asked for (D-03, OQ4): the realisation date
 * and the BRC/FIRC number are typed when the bank issues them, and none of the form
 * is required to save a pending record. An amount that is typed must be above zero.
 */
export function validateForm(f: BRCForm): FormErrors {
  const errors: FormErrors = {}
  if (f.invoice_amount.trim()) {
    const amount = parseFloat(f.invoice_amount)
    // An invoice amount of zero or less is not an invoice (IN-12).
    if (!Number.isFinite(amount) || amount <= 0) {
      errors.invoice_amount = 'Enter an amount above zero, or leave it empty.'
    }
  }
  return errors
}

/**
 * Choosing a shipment fills only empty fields. Amount and currency move
 * together: a typed amount keeps its own currency.
 */
export function pickShipment(f: BRCForm, s: BRCShipment | null): BRCForm {
  const fill = !f.invoice_amount && s !== null && s.shipment_value != null
  return {
    ...f,
    shipment_id: s?.id ?? '',
    // An invoice belongs to one shipment: another shipment drops the chosen one.
    invoice_id: (s?.id ?? '') === f.shipment_id ? f.invoice_id : '',
    invoice_amount: fill ? String(s.shipment_value) : f.invoice_amount,
    invoice_currency: fill ? (s.value_currency || f.invoice_currency) : f.invoice_currency,
  }
}

/**
 * Choosing an invoice sets the link and fills an empty invoice date. The currency
 * moves only with an empty amount, as in pickShipment. The amount is never copied
 * from the invoice (D-03): its total is shown beside the row, labelled as the
 * invoice's. null clears the link.
 */
export function pickInvoice(f: BRCForm, o: BRCInvoiceOption | null): BRCForm {
  if (!o) return { ...f, invoice_id: '' }
  return {
    ...f,
    invoice_id: o.id,
    invoice_date: f.invoice_date || o.date?.slice(0, 10) || '',
    invoice_currency: !f.invoice_amount && o.currency ? o.currency : f.invoice_currency,
  }
}
