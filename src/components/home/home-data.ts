// ============================================================================
// Company-wide reads for the exporter home (Phase 5, plan 05-01)
//
// Selects only, each filtered by company_id (RLS applies as well). A failed
// read throws a fixed sentence; the real error goes to the log.
// ============================================================================

import { supabase } from '@/lib/supabase'
import { loadReviewData, NO_REVIEW, REVIEW_LOAD_ERROR, type ReviewData } from '@/lib/ca-review'
import { fetchShipmentLineFigures, type ShipmentLineFigures } from '@/lib/api'
import { invoiceDocumentFromRows, type InvoiceDocument } from '@/lib/invoice-documents'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import type { AALicense, EPCGLicense } from '@/lib/licences'
import type { IgstClaimRow, ShipmentRow } from '@/components/shipment/records'

export type HomeSource = 'shipments' | 'invoices' | 'igst' | 'brc' | 'aa' | 'epcg' | 'review'

export interface HomeShipmentRow extends ShipmentRow {
  status: string | null
  sanctions_risk: 'clear' | 'flag' | 'block' | null
}

export interface HomeShipments {
  rows: HomeShipmentRow[]
  figures: Map<string, ShipmentLineFigures>
}

export const HOME_LOAD_ERROR: Record<HomeSource, string> = {
  shipments: "Couldn't load your shipments.",
  invoices: "Couldn't load invoices.",
  igst: "Couldn't load IGST claims.",
  brc: "Couldn't load BRC records.",
  // The sentences AA & EPCG uses.
  aa: "Couldn't load your AA licences.",
  epcg: "Couldn't load your EPCG licences.",
  review: REVIEW_LOAD_ERROR,
}

const HOME_SHIPMENT_COLUMNS =
  'id, name, date, date_source, shipping_bill_no, hs_code, shipment_value, value_currency, ' +
  'rodtep_rate, rodtep_match_type, rodtep_claimed, rodtep_claim_status, gate_status, status, sanctions_risk, ' +
  'leo_date, egm_date, egm_no, edpms_closed_on, edpms_closed_how, sb_value_inr'

function failed(source: HomeSource, error: unknown): never {
  console.error(`home: ${source} load failed`, error)
  throw new Error(HOME_LOAD_ERROR[source])
}

export async function loadHomeShipments(companyId: string | null): Promise<HomeShipments> {
  if (!companyId) return { rows: [], figures: new Map() }
  const { data, error } = await supabase
    .from('shipments').select(HOME_SHIPMENT_COLUMNS).eq('company_id', companyId)
    .order('created_at', { ascending: false })
  if (error || !data) failed('shipments', error)
  const rows = data as unknown as HomeShipmentRow[]
  // Same fallback as RoDTEP Recovery, so the two screens show one figure.
  const figures = await fetchShipmentLineFigures(rows.map((s) => ({ id: s.id, date: s.date, leo_date: s.leo_date })))
    .catch(() => new Map<string, ShipmentLineFigures>())
  return { rows, figures }
}

export async function loadHomeInvoices(companyId: string | null): Promise<InvoiceDocument[]> {
  if (!companyId) return []
  const inv = await supabase
    .from('invoices').select('*').eq('company_id', companyId).order('created_at', { ascending: false })
  if (inv.error || !inv.data) failed('invoices', inv.error)
  const rows = inv.data as Record<string, unknown>[]
  const lines: Record<string, unknown>[] = []
  const ids = rows.map((r) => String(r.id))
  for (let i = 0; i < ids.length; i += 100) {
    const res = await supabase.from('invoice_line_items').select('*').in('invoice_id', ids.slice(i, i + 100))
    if (res.error || !res.data) failed('invoices', res.error)
    lines.push(...(res.data as Record<string, unknown>[]))
  }
  return rows.map((r) => invoiceDocumentFromRows(r, lines.filter((l) => l.invoice_id === r.id)))
}

export async function loadHomeIgst(companyId: string | null): Promise<IgstClaimRow[]> {
  if (!companyId) return []
  const { data, error } = await supabase.from('igst_claims').select('*').eq('company_id', companyId)
  if (error || !data) failed('igst', error)
  return data as unknown as IgstClaimRow[]
}

async function loadLicences<T>(source: 'aa' | 'epcg', companyId: string | null): Promise<T[]> {
  if (!companyId) return []
  const { data, error } = await supabase
    .from(`${source}_licenses`).select('*').eq('company_id', companyId)
    .order('validity_date', { ascending: true })
  if (error || !data) failed(source, error)
  return data as unknown as T[]
}

export const loadHomeAa = (companyId: string | null) => loadLicences<AALicense>('aa', companyId)
export const loadHomeEpcg = (companyId: string | null) => loadLicences<EPCGLicense>('epcg', companyId)

export async function loadHomeBrc(companyId: string | null): Promise<BRCRecord[]> {
  if (!companyId) return []
  const { data, error } = await supabase
    .from('brc_firc_records').select('*').eq('company_id', companyId)
    .order('created_at', { ascending: false })
  if (error || !data) failed('brc', error)
  return data as unknown as BRCRecord[]
}

/** What accountants said, for the exporter's own list. */
export async function loadHomeReview(companyId: string | null): Promise<ReviewData> {
  if (!companyId) return { review: NO_REVIEW, items: [] }
  return loadReviewData(companyId, 'exporter')
}
