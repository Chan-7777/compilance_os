// ============================================================================
// Records for one shipment (Phase 4, plan 04-03, D-10)
//
// Reads only. Invoices, IGST claims and BRC records are matched by shipment_id
// and nothing else: never by shipping bill number, invoice number, amount or
// name. A failed read throws a fixed sentence; the real error goes to the log.
// ============================================================================

import { supabase } from '@/lib/supabase'
import { fetchShipmentLineFigures, type ShipmentLineFigures } from '@/lib/api'
import { invoiceDocumentFromRows, type InvoiceDocument } from '@/lib/invoice-documents'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import type { RawClaimShipment } from '@/lib/rodtep-claims'

export type RecordKind = 'row' | 'figures' | 'invoices' | 'igst' | 'brc'

export interface ShipmentRow extends RawClaimShipment {
  name: string
  date_source: 'entered' | 'shipping_bill' | null
  leo_date?: string | null
  egm_date?: string | null
  egm_no?: string | null
  edpms_closed_on?: string | null
  edpms_closed_how?: string | null
  edpms_closure_ref?: string | null
  sb_value_inr?: number | string | null
  gate_status: 'pending' | 'approved' | 'blocked' | null
}

export interface IgstClaimRow {
  id: string
  shipment_id: string | null
  shipping_bill_no: string | null
  shipping_bill_date: string | null
  port_code: string | null
  hs_code: string | null
  invoice_value: number | null
  igst_paid: number | null
  arn_no: string | null
  refund_status: 'filed' | 'under_processing' | 'sanctioned' | 'credited' | 'deficiency_memo'
  refund_amount: number | null
  credited_date: string | null
  notes: string | null
  created_at: string
  /** True for the placeholder the database creates when a shipping bill is saved (Phase 8, D-03). */
  auto_created?: boolean
}

export const RECORD_LOAD_ERROR: Record<RecordKind, string> = {
  row: "Couldn't load this shipment.",
  invoices: "Couldn't load invoices.",
  igst: "Couldn't load IGST claims.",
  brc: "Couldn't load BRC records.",
  figures: "Couldn't load this shipment's line figures.",
}

const ROW_COLUMNS =
  'id, name, date, date_source, shipping_bill_no, hs_code, shipment_value, value_currency, ' +
  'rodtep_rate, rodtep_match_type, rodtep_claimed, rodtep_claim_status, gate_status, ' +
  'leo_date, egm_date, egm_no, edpms_closed_on, edpms_closed_how, edpms_closure_ref, sb_value_inr'

/** Offline and demo shipments never reach the database. */
export function isOfflineShipmentId(id: string): boolean {
  return id.startsWith('local-') || id.startsWith('ship-')
}

function failed(kind: RecordKind, error: unknown): never {
  console.error(`shipment records: ${kind} load failed`, error)
  throw new Error(RECORD_LOAD_ERROR[kind])
}

export async function loadShipmentRow(id: string): Promise<ShipmentRow | null> {
  if (isOfflineShipmentId(id)) return null
  const { data, error } = await supabase.from('shipments').select(ROW_COLUMNS).eq('id', id).maybeSingle()
  if (error) failed('row', error)
  return (data as unknown as ShipmentRow | null) ?? null
}

export async function loadInvoicesFor(shipmentId: string): Promise<InvoiceDocument[]> {
  if (isOfflineShipmentId(shipmentId)) return []
  const inv = await supabase
    .from('invoices').select('*').eq('shipment_id', shipmentId).order('created_at', { ascending: false })
  if (inv.error || !inv.data) failed('invoices', inv.error)
  const rows = inv.data as Record<string, unknown>[]
  if (rows.length === 0) return []
  const lines = await supabase
    .from('invoice_line_items').select('*').in('invoice_id', rows.map((r) => String(r.id))).order('line_no')
  if (lines.error) failed('invoices', lines.error)
  const lineRows = (lines.data ?? []) as Record<string, unknown>[]
  return rows.map((r) => invoiceDocumentFromRows(r, lineRows.filter((l) => l.invoice_id === r.id)))
}

export async function loadIgstClaimsFor(shipmentId: string): Promise<IgstClaimRow[]> {
  if (isOfflineShipmentId(shipmentId)) return []
  const { data, error } = await supabase
    .from('igst_claims').select('*').eq('shipment_id', shipmentId).order('created_at', { ascending: false })
  if (error || !data) failed('igst', error)
  return data as IgstClaimRow[]
}

export async function loadBrcRecordsFor(shipmentId: string): Promise<BRCRecord[]> {
  if (isOfflineShipmentId(shipmentId)) return []
  const { data, error } = await supabase
    .from('brc_firc_records').select('*').eq('shipment_id', shipmentId).order('created_at', { ascending: false })
  if (error || !data) failed('brc', error)
  return data as BRCRecord[]
}

export async function loadLineFiguresFor(row: ShipmentRow): Promise<ShipmentLineFigures | null> {
  if (isOfflineShipmentId(row.id)) return null
  try {
    const map = await fetchShipmentLineFigures([{ id: row.id, date: row.date, leo_date: row.leo_date }])
    return map.get(row.id) ?? null
  } catch (e) {
    return failed('figures', e)
  }
}

// ---- Linking (plan 04-05, D-10) ---------------------------------------------
//
// One click links one unlinked record to this shipment by writing shipment_id
// and nothing else. RLS drops a non-matching UPDATE silently (no error, zero
// rows), so the write selects the id and a result of anything but one row is a
// failure. The update only touches rows whose shipment_id is still null.

export type LinkKind = 'invoices' | 'igst' | 'brc'

export const LINK_ERROR: Record<LinkKind, string> = {
  invoices: "Couldn't link the invoice. Nothing was changed. Try again.",
  igst: "Couldn't link the IGST claim. Nothing was changed. Try again.",
  brc: "Couldn't link the BRC record. Nothing was changed. Try again.",
}

const LINK_TABLE: Record<LinkKind, string> = {
  invoices: 'invoices',
  igst: 'igst_claims',
  brc: 'brc_firc_records',
}

export interface LinkCandidate {
  id: string
  identifier: string
  /** Null when the list for this kind carries no amount (invoices keep totals on their lines). */
  amount: number | null
  currency: string | null
  date: string | null
}

export async function linkRecord(kind: LinkKind, recordId: string, shipmentId: string): Promise<void> {
  if (isOfflineShipmentId(shipmentId)) throw new Error(LINK_ERROR[kind])
  const { data, error } = await supabase
    .from(LINK_TABLE[kind])
    .update({ shipment_id: shipmentId })
    .eq('id', recordId)
    .is('shipment_id', null)
    .select('id')
  if (error || !data || data.length !== 1) {
    console.error(`shipment records: ${kind} link failed`, error ?? `${data?.length ?? 0} rows written`)
    throw new Error(LINK_ERROR[kind])
  }
}

type Raw = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

const CANDIDATE_COLUMNS: Record<LinkKind, string> = {
  invoices: 'id, invoice_number, invoice_date, currency, created_at',
  igst: 'id, shipping_bill_no, arn_no, igst_paid, shipping_bill_date, created_at',
  brc: 'id, invoice_no, document_no, invoice_amount, invoice_currency, invoice_date, created_at',
}

function toCandidate(kind: LinkKind, r: Raw): LinkCandidate {
  const id = String(r.id)
  if (kind === 'invoices') {
    return { id, identifier: str(r.invoice_number) ?? 'Draft invoice', amount: null, currency: str(r.currency), date: str(r.invoice_date) }
  }
  if (kind === 'igst') {
    return { id, identifier: str(r.shipping_bill_no) ?? str(r.arn_no) ?? 'IGST claim', amount: num(r.igst_paid), currency: 'INR', date: str(r.shipping_bill_date) }
  }
  return { id, identifier: str(r.invoice_no) ?? str(r.document_no) ?? 'BRC record', amount: num(r.invoice_amount), currency: str(r.invoice_currency), date: str(r.invoice_date) }
}

/** The company's unlinked records of one kind, newest first. No amount, name or number filter, no ranking. */
export async function listLinkCandidates(kind: LinkKind, companyId: string): Promise<LinkCandidate[]> {
  const { data, error } = await supabase
    .from(LINK_TABLE[kind])
    .select(CANDIDATE_COLUMNS[kind])
    .eq('company_id', companyId)
    .is('shipment_id', null)
    .order('created_at', { ascending: false })
  if (error || !data) failed(kind, error)
  return (data as unknown as Raw[]).map((r) => toCandidate(kind, r))
}
