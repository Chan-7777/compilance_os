// CA data entry (06-07, CA-07): the one write a CA makes through a function, the
// check that a write really happened, and the change history behind "Entered by".
// The database decides who may write (migration 20261207000002).
import { supabase } from '@/lib/supabase'
import { formatDate } from '@/lib/date'
import type { RodtepClaimStatus } from '@/lib/api'

export const NOT_SAVED = 'Not saved. You may not have permission.'

export type CaLogTable = 'igst_claims' | 'brc_firc_records' | 'aa_licenses' | 'epcg_licenses' | 'shipments'

export interface CaChange {
  id: string
  row_id: string
  ca_display_name: string | null
  op: string
  old: Record<string, unknown> | null
  new: Record<string, unknown> | null
  at: string
}

export async function setRodtepClaimAsCa(shipmentId: string, status: RodtepClaimStatus, note?: string): Promise<void> {
  const { error } = await supabase.rpc('ca_set_rodtep_claim', {
    p_shipment: shipmentId, p_status: status, p_note: note ?? null,
  })
  if (error) {
    console.error('ca_set_rodtep_claim failed', error)
    throw new Error("Couldn't save the claim status.")
  }
}

/** Row-level security filters an update to no rows with no error, so count them. */
export function requireWritten(result: { data: unknown; error: unknown }): void {
  const error = result.error as { code?: string } | null
  if (error && error.code !== '42501') throw error
  if (error || !(result.data as unknown[] | null)?.length) throw new Error(NOT_SAVED)
}

export async function loadCaChanges(
  companyId: string, table: CaLogTable, rowIds: string[],
): Promise<Map<string, CaChange[]>> {
  const out = new Map<string, CaChange[]>()
  for (let i = 0; i < rowIds.length; i += 100) {
    const { data, error } = await supabase
      .from('ca_change_log')
      .select('id, row_id, ca_display_name, op, old, new, at')
      .eq('client_company_id', companyId)
      .eq('table_name', table)
      .in('row_id', rowIds.slice(i, i + 100))
      .order('at', { ascending: false })
    if (error) {
      console.error('ca_change_log load failed', error)
      throw new Error("Couldn't load the change history.")
    }
    for (const c of (data ?? []) as CaChange[]) out.set(c.row_id, [...(out.get(c.row_id) ?? []), c])
  }
  return out
}

/** From the newest entry (the list is newest first), or null when there is none. */
export function enteredByLabel(entries: CaChange[] | undefined): string | null {
  const newest = entries?.[0]
  if (!newest) return null
  return `Entered by ${newest.ca_display_name ?? 'your accountant'}, ${formatDate(newest.at)}`
}

const BOOKKEEPING = new Set(['id', 'company_id', 'created_at', 'updated_at'])

export function historyLines(entry: CaChange): { field: string; old: unknown; new: unknown }[] {
  return Object.entries(entry.new ?? {})
    .map(([field, value]) => ({ field, old: entry.old?.[field] ?? null, new: value ?? null }))
    .filter(l => !BOOKKEEPING.has(l.field) && JSON.stringify(l.old) !== JSON.stringify(l.new))
}
