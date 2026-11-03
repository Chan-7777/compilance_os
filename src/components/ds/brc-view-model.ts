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
import { formatMoneyCompact, totalsByCurrency } from '@/lib/money'
import { NO_VALUE } from '@/lib/glyphs'

export type DocType = 'brc' | 'firc'
export type BRCStatus = 'pending' | 'partial' | 'realized' | 'overdue'

export interface BRCRecord {
  id: string
  shipment_id: string | null
  document_type: DocType
  document_no: string | null
  invoice_no: string | null
  invoice_date: string | null
  invoice_amount: number
  invoice_currency: string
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
  asOf: string | Date = new Date(),
): Deadline {
  const shipment = record.shipment_id ? shipments.find(s => s.id === record.shipment_id) : undefined
  const due = realisationDue({
    invoiceDate: record.invoice_date,
    invoiceCurrency: record.invoice_currency,
    settlementCurrency: record.realized_currency,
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

/** What names a record in a list or a confirmation: its invoice no, else its document no. */
export function recordLabel(record: BRCRecord): string | null {
  return record.invoice_no || record.document_no || null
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
  asOf: string | Date = new Date(),
): BRCStat[] {
  const invoiced = totalsByCurrency(records, r => r.invoice_amount, r => r.invoice_currency)
  const realisedRows = records.filter(r => r.status === 'realized')
  // A realised row with no amount is counted, not filled in from the
  // (foreign-currency) invoice amount.
  const realised = totalsByCurrency(realisedRows, r => r.realized_amount, r => r.realized_currency ?? 'INR')
  const pending = records.filter(r => r.status === 'pending' || r.status === 'partial').length

  const stateOf = (r: BRCRecord) => deadlineFor(r, shipments, asOf).state.status
  const states = records.map(stateOf)
  const overdue = states.filter(s => s === 'overdue' || s === 'advance_or_lc_only').length
  const confirm = states.filter(s => s === 'confirm_with_ad').length

  const make = (label: string, waiting: boolean, values: string[], sub: StatSub): BRCStat =>
    waiting ? { label, values: [], waiting: true } : { label, values, waiting: false, sub }

  return [
    make('Total invoiced', wait.loading, lines(invoiced.totals), {
      text: plural(records.length, 'invoice', 'invoices'),
    }),
    make('Realised', wait.loading, lines(realised.totals), {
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

export function shipmentOptionLabel(s: BRCShipment): string {
  return [s.name, s.date?.slice(0, 10), s.shipping_bill_no ? `SB ${s.shipping_bill_no}` : null]
    .filter(Boolean)
    .join(' · ')
}

// ---- Save payload -----------------------------------------------------------
// BRCRecordInput is the payload the live tracker writes (BRCFIRCTracker.tsx
// handleSave, minus company_id). Task 2 adds the form type and the functions
// that build it; the type is declared here so the view's props are complete.

export interface BRCRecordInput {
  shipment_id: string | null
  document_type: DocType
  document_no: string | null
  invoice_no: string | null
  invoice_date: string | null
  invoice_amount: number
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
