// ============================================================================
// BRC / FIRC Tracker — Bank Realization Certificate & Foreign Inward Remittance
// Required for RoDTEP claims and AD code compliance
// ============================================================================

import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { formatMoney, totalsByCurrency } from '@/lib/money'
import {
  realisationDue,
  realisationStatus,
  BASIS_SOURCE_LABEL,
  type RealisationDue,
  type RealisationState,
} from '@/lib/brc'
import { Banner } from '@/components/Banner'
import { ShipmentPicker, useCompanyShipments, type ShipmentOption } from './ShipmentPicker'
import { colors, spacing, borderRadius, shadow, fontSize, fontWeight, transition } from '@theme/index'

type DocType = 'brc' | 'firc'
type BRCStatus = 'pending' | 'partial' | 'realized' | 'overdue'

interface BRCRecord {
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

const STATUS_STYLE: Record<BRCStatus, React.CSSProperties> = {
  pending:  { backgroundColor: colors.surfaces.neutralBg,  color: colors.surfaces.neutralText },
  partial:  { backgroundColor: colors.surfaces.warningBg,  color: colors.surfaces.warningText },
  realized: { backgroundColor: colors.surfaces.successBg,  color: colors.surfaces.successText },
  overdue:  { backgroundColor: colors.surfaces.dangerBg,   color: colors.surfaces.dangerText },
}

const STATUS_LABELS: Record<BRCStatus, string> = {
  pending: 'Pending', partial: 'Partial', realized: 'Realized', overdue: 'Overdue',
}

const fmtCurrency = (n: number | null, currency = 'USD') => {
  if (n == null) return '—'
  if (currency === 'INR' || currency === '₹') {
    if (n >= 100_000) return `₹${(n / 100_000).toFixed(2)} L`
    return `₹${Math.round(n).toLocaleString('en-IN')}`
  }
  return `${currency} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const fmtDate = (d: string | null) => {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

// The period runs from the linked shipment's date; with no shipment (or one
// not in the list) it is estimated from the invoice date and labelled so.
const deadlineFor = (r: BRCRecord, shipments: ShipmentOption[]): { due: RealisationDue | null; state: RealisationState } => {
  const shipment = r.shipment_id ? shipments.find(s => s.id === r.shipment_id) : undefined
  const due = realisationDue({
    invoiceDate: r.invoice_date,
    invoiceCurrency: r.invoice_currency,
    settlementCurrency: r.realized_currency,
    shipmentDate: shipment?.date ?? null,
    shipmentDateSource: shipment?.date_source ?? null,
    adExtendedDueDate: r.ad_extended_due_date,
    adConfirmedDueDate: r.ad_confirmed_due_date,
  })
  return { due, state: realisationStatus(due, r.status === 'realized') }
}

const DUE_SOURCE_NOTE: Record<RealisationDue['dueSource'], string | null> = {
  computed: null, ad_extended: 'extended by AD bank', ad_confirmed: 'confirmed by AD bank',
}

const BLANK_FORM = {
  shipment_id: '',
  document_type: 'brc' as DocType,
  document_no: '',
  invoice_no: '',
  invoice_date: '',
  invoice_amount: '',
  invoice_currency: 'USD',
  realized_amount: '',
  realized_currency: 'INR',
  realization_date: '',
  bank_name: '',
  ad_code: '',
  status: 'pending' as BRCStatus,
  notes: '',
  ad_extended_due_date: '',
  ad_confirmed_due_date: '',
}

export function BRCFIRCTracker({ companyId }: { companyId: string | null }) {
  const [records, setRecords]       = useState<BRCRecord[]>([])
  const [loading, setLoading]       = useState(true)
  const [showForm, setShowForm]     = useState(false)
  const [saving, setSaving]         = useState(false)
  const [form, setForm]             = useState(BLANK_FORM)
  const [editId, setEditId]         = useState<string | null>(null)
  const [error, setError]           = useState<string | null>(null)
  const [loadError, setLoadError]   = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { shipments, loadFailed: shipmentsFailed, loading: shipmentsLoading } = useCompanyShipments(companyId)

  // Only the newest load may write state: a response that arrives after the
  // company changed, the view unmounted or Retry was pressed again is ignored.
  const loadSeq = useRef(0)

  // The company comes from App's profile. A failed load shows an error with
  // Retry, never "No BRC / FIRC records yet" and zero totals. Stats read "–"
  // until a load succeeds. The database error goes to the console only.
  const loadRecords = useCallback(async (cid: string) => {
    const seq = ++loadSeq.current
    setLoading(true)
    setLoadError(null)
    const { data, error } = await supabase
      .from('brc_firc_records')
      .select('*')
      .eq('company_id', cid)
      .order('invoice_date', { ascending: false })
    if (seq !== loadSeq.current) return
    if (error || !data) {
      console.error('brc_firc_records load failed', error)
      setLoadError("Couldn't load your BRC / FIRC records.")
      setLoading(false)
      return
    }
    // The deadline is worked out per row at render time (it needs the linked
    // shipment's date). Overdue is computed, never typed: a row saved as
    // 'overdue' by the old form is shown, counted and re-saved as pending.
    setRecords((data as BRCRecord[]).map(r => (r.status === 'overdue' ? { ...r, status: 'pending' } : r)))
    setLoading(false)
  }, [])

  useEffect(() => {
    const seq = loadSeq
    if (companyId) loadRecords(companyId)
    return () => { seq.current++ }
  }, [companyId, loadRecords])

  const handleSave = async () => {
    if (!companyId) return
    if (!form.invoice_amount || !form.invoice_date) {
      setError('Invoice Amount and Invoice Date are required.')
      return
    }
    setSaving(true)
    setError(null)
    const payload = {
      company_id: companyId,
      shipment_id: form.shipment_id || null,
      document_type: form.document_type,
      document_no: form.document_no.trim() || null,
      invoice_no: form.invoice_no.trim() || null,
      invoice_date: form.invoice_date || null,
      invoice_amount: parseFloat(form.invoice_amount),
      invoice_currency: form.invoice_currency,
      realized_amount: form.realized_amount ? parseFloat(form.realized_amount) : null,
      realized_currency: form.realized_currency || 'INR',
      realization_date: form.realization_date || null,
      bank_name: form.bank_name.trim() || null,
      ad_code: form.ad_code.trim() || null,
      status: form.status,
      notes: form.notes.trim() || null,
      ad_extended_due_date: form.ad_extended_due_date || null,
      ad_confirmed_due_date: form.ad_confirmed_due_date || null,
    }
    // A failed write keeps the form open with what was typed.
    // RLS filters an update/delete instead of refusing it: no error, 0 rows.
    const { data: written, error: writeError } = editId
      ? await supabase.from('brc_firc_records').update(payload).eq('id', editId).select('id')
      : await supabase.from('brc_firc_records').insert(payload)
    setSaving(false)
    if (writeError || (editId && !written?.length)) {
      setError('Could not save this record. Nothing was changed; try again.')
      return
    }
    setShowForm(false)
    setEditId(null)
    setForm(BLANK_FORM)
    loadRecords(companyId)
  }

  const handleEdit = (r: BRCRecord) => {
    setForm({
      shipment_id: r.shipment_id ?? '',
      document_type: r.document_type,
      document_no: r.document_no ?? '',
      invoice_no: r.invoice_no ?? '',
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
    })
    setEditId(r.id)
    setShowForm(true)
    setError(null)
  }

  // Choosing a shipment fills only empty fields. Amount and currency move
  // together: a typed amount keeps its own currency.
  const pickShipment = (s: ShipmentOption | null) => setForm(f => {
    const fill = !f.invoice_amount && s?.shipment_value != null
    return {
      ...f,
      shipment_id: s?.id ?? '',
      invoice_amount: fill ? String(s.shipment_value) : f.invoice_amount,
      invoice_currency: fill ? (s.value_currency || f.invoice_currency) : f.invoice_currency,
    }
  })

  const handleDelete = async (id: string) => {
    if (!companyId || !window.confirm('Delete this record?')) return
    setDeleteError(null)
    const { data: deleted, error: writeError } = await supabase.from('brc_firc_records').delete().eq('id', id).select('id')
    if (writeError || !deleted?.length) {
      setDeleteError('Could not delete this record. It is still saved; try again.')
      return
    }
    loadRecords(companyId)
  }

  // One total per currency. Rows are never converted to add them up: there is
  // no dated rate per row, and src/lib/fx.ts is not one.
  const invoiced = totalsByCurrency(records, r => r.invoice_amount, r => r.invoice_currency)
  const realizedRecords = records.filter(r => r.status === 'realized')
  // A realised row with no amount recorded is counted, not filled in from the
  // (foreign-currency) invoice amount.
  const realized = totalsByCurrency(realizedRecords, r => r.realized_amount, r => r.realized_currency ?? 'INR')
  const fmtTotals = (ts: { currency: string; total: number }[], empty: string) =>
    ts.length === 0 ? [empty] : ts.map(t => (t.currency ? fmtCurrency(t.total, t.currency) : formatMoney(t.total, null)))
  const pendingCount   = records.filter(r => r.status === 'pending' || r.status === 'partial').length
  const deadlines = new Map(records.map(r => [r.id, deadlineFor(r, shipments)]))
  const stateOf = (r: BRCRecord) => deadlines.get(r.id)!.state.status
  const overdueCount = records.filter(r => stateOf(r) === 'overdue' || stateOf(r) === 'advance_or_lc_only').length
  const restrictedCount = records.filter(r => stateOf(r) === 'advance_or_lc_only').length
  const confirmCount = records.filter(r => stateOf(r) === 'confirm_with_ad').length

  const card: React.CSSProperties = {
    backgroundColor: colors.surface, borderRadius: borderRadius.lg,
    padding: spacing.lg, boxShadow: shadow.sm, border: `1px solid ${colors.border}`,
  }
  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '8px 10px', border: `1px solid ${colors.border}`,
    borderRadius: borderRadius.md, fontSize: fontSize.sm, color: colors.text,
    fontFamily: 'inherit', backgroundColor: colors.surface, outline: 'none', boxSizing: 'border-box',
  }
  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: fontSize.xs, fontWeight: fontWeight.medium,
    color: colors.textMuted, marginBottom: '4px',
  }

  if (!companyId || loadError) {
    return (
      <div style={{ padding: spacing.lg, maxWidth: '1100px', margin: '0 auto' }}>
        <h2 style={{ fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.text, margin: `0 0 ${spacing.lg}` }}>
          BRC / FIRC Tracker
        </h2>
        {loadError
          ? <Banner kind="error" text={loadError} onRetry={() => { if (companyId) loadRecords(companyId) }} />
          : <div style={{ ...card, color: colors.textMuted, fontSize: fontSize.sm }}>Sign in and complete your company profile to track bank realisation.</div>}
      </div>
    )
  }

  return (
    <div style={{ padding: spacing.lg, maxWidth: '1100px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg }}>
        <div>
          <h2 style={{ fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.text, margin: 0 }}>
            BRC / FIRC Tracker
          </h2>
          <p style={{ fontSize: fontSize.sm, color: colors.textMuted, margin: '4px 0 0' }}>
            Track bank realization of export invoices. Required for RoDTEP claims and AD code compliance.
          </p>
        </div>
        <button
          onClick={() => { setShowForm(true); setEditId(null); setForm(BLANK_FORM); setError(null) }}
          style={{
            backgroundColor: colors.accent, color: colors.white, border: 'none',
            borderRadius: borderRadius.md, padding: '9px 16px', fontSize: fontSize.sm,
            fontWeight: fontWeight.semibold, cursor: 'pointer', transition: `background ${transition.fast}`,
          }}
          onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = colors.accentHover }}
          onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = colors.accent }}
        >
          + Add Record
        </button>
      </div>

      {/* Stats row */}
      <div className="stats-4">
        {[
          { label: 'Total Invoiced',   waiting: loading, value: fmtTotals(invoiced.totals, '—'), sub: `${records.length} invoices`, accent: colors.text },
          { label: 'Realized',         waiting: loading, value: fmtTotals(realized.totals, '₹0'), sub: `${realizedRecords.length} realized${realized.missingAmount > 0 ? ` · ${realized.missingAmount} with no amount recorded` : ''}`, accent: colors.status.success },
          { label: 'Pending / Partial',waiting: loading, value: [String(pendingCount)], sub: 'awaiting realization', accent: colors.status.pending },
          // The deadline needs each row's linked shipment, so it waits for both loads.
          { label: 'Past realisation deadline', waiting: loading || shipmentsLoading, value: [String(overdueCount)],
            sub: [
              overdueCount > 0 ? 'action required' : 'none overdue',
              confirmCount > 0 ? `${confirmCount} to confirm with your AD bank` : null,
            ].filter(Boolean).join(' · '),
            accent: overdueCount > 0 ? colors.risk.high : colors.status.success },
        ].map(s => (
          <div key={s.label} style={card}>
            <div style={{ fontSize: fontSize.xs, color: colors.textMuted, fontWeight: fontWeight.medium, marginBottom: '6px' }}>{s.label}</div>
            {(s.waiting ? ['–'] : s.value).map(v => (
              <div key={v} style={{ fontSize: !s.waiting && s.value.length > 1 ? fontSize.lg : fontSize['2xl'], fontWeight: fontWeight.bold, color: s.waiting ? colors.textMuted : s.accent }}>{v}</div>
            ))}
            <div style={{ fontSize: fontSize.xs, color: colors.textSubtle, marginTop: '2px', minHeight: '1em' }}>{s.waiting ? '' : s.sub}</div>
          </div>
        ))}
      </div>

      {/* Form */}
      {showForm && (
        <div style={{ ...card, marginBottom: spacing.lg }}>
          <h3 style={{ fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text, margin: `0 0 ${spacing.md}` }}>
            {editId ? 'Edit Record' : 'Add BRC / FIRC Record'}
          </h3>
          {error && (
            <div role="alert" style={{ backgroundColor: colors.surfaces.dangerBg, color: colors.surfaces.dangerText, padding: '8px 12px', borderRadius: borderRadius.md, fontSize: fontSize.sm, marginBottom: spacing.md }}>
              {error}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: spacing.md }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <ShipmentPicker id="brc-shipment" value={form.shipment_id} shipments={shipments}
                loadFailed={shipmentsFailed} onChange={pickShipment} labelStyle={labelStyle} inputStyle={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Document Type</label>
              <select style={inputStyle} value={form.document_type}
                onChange={e => setForm(f => ({ ...f, document_type: e.target.value as DocType }))}>
                <option value="brc">BRC (Bank Realization Certificate)</option>
                <option value="firc">FIRC (Foreign Inward Remittance)</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>Document / BRC No</label>
              <input style={inputStyle} placeholder="Bank-issued reference number" value={form.document_no}
                onChange={e => setForm(f => ({ ...f, document_no: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Invoice No</label>
              <input style={inputStyle} placeholder="Your export invoice number" value={form.invoice_no}
                onChange={e => setForm(f => ({ ...f, invoice_no: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Invoice Date *</label>
              <input type="date" style={inputStyle} value={form.invoice_date}
                onChange={e => setForm(f => ({ ...f, invoice_date: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Invoice Amount *</label>
              <input type="number" step="0.01" style={inputStyle} placeholder="0.00" value={form.invoice_amount}
                onChange={e => setForm(f => ({ ...f, invoice_amount: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Invoice Currency</label>
              <select style={inputStyle} value={form.invoice_currency}
                onChange={e => setForm(f => ({ ...f, invoice_currency: e.target.value }))}>
                {/* A shipment's currency (e.g. INR) joins the list rather than showing as USD. */}
                {[...new Set(['USD', 'EUR', 'GBP', 'AED', 'JPY', 'AUD', 'SGD', form.invoice_currency])].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Realized Amount (INR)</label>
              <input type="number" step="0.01" style={inputStyle} placeholder="Amount received in INR" value={form.realized_amount}
                onChange={e => setForm(f => ({ ...f, realized_amount: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Realization Date</label>
              <input type="date" style={inputStyle} value={form.realization_date}
                onChange={e => setForm(f => ({ ...f, realization_date: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Status</label>
              <select style={inputStyle} value={form.status}
                onChange={e => setForm(f => ({ ...f, status: e.target.value as BRCStatus }))}>
                <option value="pending">Pending</option>
                <option value="partial">Partial</option>
                <option value="realized">Fully Realized</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>Bank Name</label>
              <input style={inputStyle} placeholder="e.g. HDFC Bank, SBI" value={form.bank_name}
                onChange={e => setForm(f => ({ ...f, bank_name: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>AD Code</label>
              <input style={inputStyle} placeholder="Authorized Dealer code" value={form.ad_code}
                onChange={e => setForm(f => ({ ...f, ad_code: e.target.value }))} />
            </div>
            <div>
              <label htmlFor="brc-ad-extended" style={labelStyle}>AD bank extension: new due date</label>
              <input id="brc-ad-extended" type="date" style={inputStyle} value={form.ad_extended_due_date}
                onChange={e => setForm(f => ({ ...f, ad_extended_due_date: e.target.value }))} />
            </div>
            <div>
              <label htmlFor="brc-ad-confirmed" style={labelStyle}>Due date confirmed by AD bank</label>
              <input id="brc-ad-confirmed" type="date" style={inputStyle} value={form.ad_confirmed_due_date}
                onChange={e => setForm(f => ({ ...f, ad_confirmed_due_date: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Notes</label>
              <input style={inputStyle} placeholder="Optional notes…" value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: spacing.sm, marginTop: spacing.md, justifyContent: 'flex-end' }}>
            <button onClick={() => { setShowForm(false); setEditId(null); setError(null) }}
              style={{ padding: '8px 16px', border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, backgroundColor: 'transparent', color: colors.textMuted, fontSize: fontSize.sm, cursor: 'pointer', fontFamily: 'inherit' }}>
              Cancel
            </button>
            <button onClick={handleSave} disabled={saving}
              style={{ padding: '8px 16px', backgroundColor: colors.accent, color: colors.white, border: 'none', borderRadius: borderRadius.md, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1, fontFamily: 'inherit' }}>
              {saving ? 'Saving…' : editId ? 'Save Changes' : 'Add Record'}
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      {deleteError && <div role="alert" style={{ backgroundColor: colors.surfaces.dangerBg, color: colors.surfaces.dangerText, padding: '8px 12px', borderRadius: borderRadius.md, fontSize: fontSize.sm, marginBottom: spacing.md }}>{deleteError}</div>}
      <div style={{ ...card, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: spacing.xl, textAlign: 'center', color: colors.textMuted, fontSize: fontSize.sm }}>Loading records…</div>
        ) : records.length === 0 ? (
          <div style={{ padding: `${spacing.xl} ${spacing.lg}`, textAlign: 'center' }}>
            <div style={{ fontSize: '2rem', marginBottom: spacing.sm }}>🏦</div>
            <div style={{ fontWeight: fontWeight.semibold, color: colors.text, marginBottom: '4px' }}>No BRC / FIRC records yet</div>
            <div style={{ fontSize: fontSize.sm, color: colors.textMuted }}>Add export invoices to track bank realization. Invoices past their realisation deadline are flagged automatically.</div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fontSize.sm }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${colors.border}` }}>
                  {['Type', 'Invoice No', 'Invoice Date', 'Invoice Amt', 'Realise by', 'Bank / AD code', 'Realized Amt', 'Status', 'Actions'].map(h => (
                    <th key={h} style={{ padding: '10px 12px', textAlign: 'left', fontWeight: fontWeight.semibold, color: colors.textMuted, fontSize: fontSize.xs, whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map((r, i) => (
                  <tr key={r.id} style={{ borderBottom: `1px solid ${colors.border}`, backgroundColor: i % 2 === 1 ? colors.background : 'transparent' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{ fontSize: fontSize.xs, fontWeight: fontWeight.semibold, textTransform: 'uppercase', color: r.document_type === 'firc' ? colors.surfaces.infoText : colors.textMuted, backgroundColor: r.document_type === 'firc' ? colors.surfaces.infoBg : colors.surfaces.neutralBg, padding: '2px 7px', borderRadius: borderRadius.full }}>
                        {r.document_type.toUpperCase()}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', color: colors.text, fontWeight: fontWeight.medium }}>{r.invoice_no || r.document_no || '—'}</td>
                    <td style={{ padding: '10px 12px', color: colors.textMuted, whiteSpace: 'nowrap' }}>{fmtDate(r.invoice_date)}</td>
                    <td style={{ padding: '10px 12px', color: colors.text, whiteSpace: 'nowrap' }}>{fmtCurrency(r.invoice_amount, r.invoice_currency)}</td>
                    <td style={{ padding: '10px 12px', minWidth: '110px' }}><RealiseBy {...deadlines.get(r.id)!} /></td>
                    <td style={{ padding: '10px 12px', color: colors.textMuted }}>
                      {!r.bank_name && !r.ad_code && '—'}
                      {r.bank_name && <div>{r.bank_name}</div>}
                      {r.ad_code && <div style={{ fontSize: fontSize.xs, fontFamily: 'monospace' }}>{r.ad_code}</div>}
                    </td>
                    <td style={{ padding: '10px 12px', color: r.status === 'realized' ? colors.status.success : colors.textMuted, fontWeight: r.status === 'realized' ? fontWeight.semibold : fontWeight.normal, whiteSpace: 'nowrap' }}>
                      <div>{fmtCurrency(r.realized_amount, r.realized_currency ?? 'INR')}</div>
                      {r.realization_date && <div style={{ fontSize: fontSize.xs, fontWeight: fontWeight.normal, color: colors.textSubtle, marginTop: '2px' }}>{fmtDate(r.realization_date)}</div>}
                    </td>
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                      <span style={{ ...STATUS_STYLE[r.status], padding: '2px 8px', borderRadius: borderRadius.full, fontSize: fontSize.xs, fontWeight: fontWeight.semibold }}>
                        {STATUS_LABELS[r.status]}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                      <button className="tap-44" onClick={() => handleEdit(r)} style={{ marginRight: '8px', background: 'none', border: 'none', color: colors.accent, fontSize: fontSize.xs, cursor: 'pointer', fontWeight: fontWeight.medium, padding: 0, fontFamily: 'inherit' }}>Edit</button>
                      <button className="tap-44" onClick={() => handleDelete(r.id)} style={{ background: 'none', border: 'none', color: colors.risk.high, fontSize: fontSize.xs, cursor: 'pointer', fontWeight: fontWeight.medium, padding: 0, fontFamily: 'inherit' }}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ marginTop: spacing.md, padding: '10px 14px', backgroundColor: colors.surfaces.warningBg, borderRadius: borderRadius.md, fontSize: fontSize.xs, color: colors.surfaces.warningText, border: `1px solid #FCD34D` }}>
        <strong>Note:</strong> For exports from 1 Oct 2026, proceeds must be realised within 9 months of shipment (12 months where invoiced or settled in rupees), under FEMA 23(R)/2026-RB as amended on 22 Sep 2026. Earlier exports keep the period in force when they were shipped. For exports between 14 Nov 2025 and 4 Jun 2026 the period is not settled, so both dates are shown until your AD bank confirms the due date. Your AD bank can extend the period; enter its new date on the record.
        {restrictedCount > 0 && <> If proceeds stay unrealised more than one year past the due date, further exports may be made only against full advance payment or an irrevocable letter of credit.</>}
      </div>
    </div>
  )
}

function RealiseBy({ due, state }: { due: RealisationDue | null; state: RealisationState }) {
  if (!due) return <span style={{ color: colors.textMuted }}>—</span>
  const sub: React.CSSProperties = { fontSize: fontSize.xs, color: colors.textSubtle, marginTop: '2px' }
  const chip = (text: string, style: React.CSSProperties) => (
    <span style={{ ...style, display: 'inline-block', marginTop: '4px', padding: '2px 8px', borderRadius: borderRadius.full, fontSize: fontSize.xs, fontWeight: fontWeight.semibold, whiteSpace: 'normal' }}>{text}</span>
  )
  // Two candidate dates ("A or B") may wrap onto two lines at "or" so the column
  // can be narrow; each date keeps its own spaces non-breaking so it never
  // splits mid-date. One date stays on one line.
  const twoDates = due.needsAdConfirmation && due.dueSource === 'computed' && due.alternateDue
  const noBreak = (d: string) => d.replace(/ /g, '\xa0')
  const when = twoDates
    ? `${noBreak(fmtDate(due.alternateDue))} or ${noBreak(fmtDate(due.computedDue))}`
    : fmtDate(due.dueDate)
  const days = state.daysToDue ?? 0
  return (
    <div>
      <div style={{ color: colors.text, whiteSpace: twoDates ? 'normal' : 'nowrap' }}>{when}</div>
      <div style={sub}>{[BASIS_SOURCE_LABEL[due.basisSource], DUE_SOURCE_NOTE[due.dueSource]].filter(Boolean).join(' · ')}</div>
      {state.status === 'confirm_with_ad' && chip('Confirm with your AD bank', STATUS_STYLE.partial)}
      {state.status === 'on_track' && days <= 30 && chip(days === 0 ? 'Due today' : `${days} day${days === 1 ? '' : 's'} left`, STATUS_STYLE.partial)}
      {state.status === 'overdue' && chip(`Overdue · ${-days} day${days === -1 ? '' : 's'}`, STATUS_STYLE.overdue)}
      {state.status === 'advance_or_lc_only' && chip('Overdue over 1 year: further exports only against full advance or irrevocable LC', STATUS_STYLE.overdue)}
    </div>
  )
}
