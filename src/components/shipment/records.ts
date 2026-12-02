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
  'rodtep_rate, rodtep_match_type, rodtep_claimed, rodtep_claim_status, gate_status'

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
    const map = await fetchShipmentLineFigures([{ id: row.id, date: row.date }])
    return map.get(row.id) ?? null
  } catch (e) {
    return failed('figures', e)
  }
}
