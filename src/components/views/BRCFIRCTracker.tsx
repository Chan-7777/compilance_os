// ============================================================================
// BRC / FIRC Tracker — Bank Realization Certificate & Foreign Inward Remittance
// Required for RoDTEP claims and AD code compliance
//
// The screen itself is the design-system view (components/ds/BRCFIRCView). This
// file is its container: it loads and writes brc_firc_records, loads the
// company's shipments, and hands the view plain props. Everything the exporter
// sees, and every deadline rule, lives in the view and its view model.
// ============================================================================

import { EnteredBy } from '@/components/ca/EnteredBy'
import { useCaChanges } from '@/components/ca/useCaChanges'
import { NOT_SAVED, requireWritten } from '@/lib/ca-write'
import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { BRCFIRCView } from '@/components/ds/BRCFIRCView'
import { linkedInvoiceFromJoin, usableInvoiceOptions, type BRCRecord, type BRCRecordInput } from '@/components/ds/brc-view-model'
import { loadInvoicesFor } from '@/components/shipment/records'
import { useCompanyShipments } from './ShipmentPicker'

// The invoice picker's source: the chosen shipment's own invoices, cancelled ones
// left out. Defined once so the form is not told to reload on every render.
async function loadInvoiceOptions(shipmentId: string) {
  return usableInvoiceOptions(await loadInvoicesFor(shipmentId))
}

export function BRCFIRCTracker({ companyId, canDelete = true }: { companyId: string | null; canDelete?: boolean }) {
  const [records, setRecords] = useState<BRCRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const { shipments, loadFailed: shipmentsFailed, loading: shipmentsLoading } = useCompanyShipments(companyId)

  // Only the newest load may write state: a response that arrives after the
  // company changed, the view unmounted or Retry was pressed again is ignored.
  const loadSeq = useRef(0)

  // The company comes from App's profile. A failed load shows an error with
  // Retry, never "No BRC / FIRC records yet" and zero totals. The database
  // error goes to the console only.
  const loadRecords = useCallback(async (cid: string) => {
    const seq = ++loadSeq.current
    setLoading(true)
    setLoadFailed(false)
    const { data, error } = await supabase
      .from('brc_firc_records')
      // The linked invoice's number, date, currency and line amounts come with the
      // row (D-04): its total is shown labelled as the invoice's, never copied in.
      .select('*, invoice:invoices(invoice_number, invoice_date, currency, invoice_line_items(amount))')
      .eq('company_id', cid)
      .order('invoice_date', { ascending: false })
    if (seq !== loadSeq.current) return
    if (error || !data) {
      console.error('brc_firc_records load failed', error)
      setLoadFailed(true)
      setLoading(false)
      return
    }
    setRecords((data as unknown as (BRCRecord & { invoice?: unknown })[]).map(r => ({
      ...r,
      invoice: linkedInvoiceFromJoin(r.invoice),
    })))
    setLoading(false)
  }, [])

  useEffect(() => {
    const seq = loadSeq
    if (companyId) loadRecords(companyId)
    return () => { seq.current++ }
  }, [companyId, loadRecords])

  // A failed write keeps the form open with what was typed (the view does that
  // when this returns false). RLS filters an update or delete instead of
  // refusing it: no error, 0 rows. So each one selects 'id' and counts the rows.
  const handleSave = useCallback(async (input: BRCRecordInput, editId: string | null): Promise<boolean | string> => {
    if (!companyId) return false
    const payload = { company_id: companyId, ...input }
    try {
      requireWritten(editId
        ? await supabase.from('brc_firc_records').update(payload).eq('id', editId).select('id')
        : await supabase.from('brc_firc_records').insert(payload).select('id'))
    } catch (error) {
      console.error('brc_firc_records save failed', error)
      return (error as Error).message === NOT_SAVED ? NOT_SAVED : false
    }
    loadRecords(companyId)
    return true
  }, [companyId, loadRecords])

  const handleDelete = useCallback(async (id: string): Promise<boolean> => {
    if (!companyId) return false
    const { data: deleted, error } = await supabase.from('brc_firc_records').delete().eq('id', id).select('id')
    if (error || !deleted?.length) {
      console.error('brc_firc_records delete failed', error)
      return false
    }
    loadRecords(companyId)
    return true
  }, [companyId, loadRecords])

  const history = useCaChanges(companyId, 'brc_firc_records', records)

  return (
    <BRCFIRCView
      status={!companyId ? 'no-company' : loadFailed ? 'error' : loading ? 'loading' : 'ready'}
      records={records}
      shipments={shipments}
      shipmentsStatus={shipmentsLoading ? 'loading' : shipmentsFailed ? 'error' : 'ready'}
      loadInvoices={loadInvoiceOptions}
      onRetryLoad={() => { if (companyId) loadRecords(companyId) }}
      onSave={handleSave}
      onDelete={handleDelete}
      canDelete={canDelete}
      rowNote={id => <EnteredBy entries={history.get(id)} />}
    />
  )
}
