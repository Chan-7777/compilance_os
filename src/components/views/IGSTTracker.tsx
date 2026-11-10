// ============================================================================
// IGST Refunds — track shipping bills, refund status, and credited amounts
//
// The screen is built from the design-system components (PageShell, PageHeader,
// StatStrip, DataTable with phone cards, ConfirmDialog). The queries, the payload
// and the 0-row checks are unchanged from the screen this replaced.
// ============================================================================

import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { formatMoneyCompact } from '@/lib/money'
import { PAGE_TITLES } from '@/components/page-titles'
import { ShipmentPicker, useCompanyShipments, type ShipmentOption } from './ShipmentPicker'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DataTable, type CardSpec, type DataColumn } from '@/components/ds/DataTable'
import { ConfirmDialog } from '@/components/ds/Dialog'
import { EmptyState } from '@/components/ds/EmptyState'
import { DsIcon } from '@/components/ds/icons'
import { DateText, Money, Num } from '@/components/ds/Num'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { StateLoading } from '@/components/ds/Skeleton'
import { StatStrip, type StatItem } from '@/components/ds/StatStrip'
import { statusTone } from '@/components/ds/status-tone'
import { colors, spacing, borderRadius, shadow, fontSize, fontWeight } from '@theme/index'

type RefundStatus = 'filed' | 'under_processing' | 'sanctioned' | 'credited' | 'deficiency_memo'

interface IGSTClaim {
  id: string
  shipment_id: string | null
  shipping_bill_no: string
  shipping_bill_date: string
  port_code: string | null
  hs_code: string | null
  invoice_value: number
  igst_paid: number
  arn_no: string | null
  refund_status: RefundStatus
  refund_amount: number | null
  credited_date: string | null
  notes: string | null
  created_at: string
}

const STATUS_LABELS: Record<RefundStatus, string> = {
  filed: 'Filed',
  under_processing: 'Processing',
  sanctioned: 'Sanctioned',
  credited: 'Credited',
  deficiency_memo: 'Deficiency',
}

const TITLE = PAGE_TITLES['igst-tracker']
const DESCRIPTION = 'Track each IGST refund from filing on the GST portal to credit in your bank.'
const ADD_LABEL = 'Add IGST claim'
const NO_COMPANY = 'Sign in and complete your company profile to track IGST refunds.'
const LOAD_FAILED = "Couldn't load your IGST claims."
const DELETE_FAILED = 'Could not delete this claim. It is still saved; try again.'
const EMPTY_TITLE = 'No IGST claims yet'
const EMPTY_BODY = 'Add your shipping bills to track IGST refunds from the GST portal.'
// The refund timelines are regulatory wording: only the look of this note changed (HR-9, HR-10).
const TIP =
  'Tip: Log your ARN number from the GST portal after filing. Refunds typically credit within 60 days of the shipping bill date. If a Deficiency Memo is issued, correct and re-file within 90 days to avoid lapsing.'

// Stat figures are whole rupees in lakh / crore form; the table shows the full amount.
const compact = (n: number) => formatMoneyCompact(n, 'INR', { maximumFractionDigits: 0 })

const BLANK_FORM = {
  shipment_id: '',
  shipping_bill_no: '',
  shipping_bill_date: '',
  port_code: '',
  hs_code: '',
  invoice_value: '',
  igst_paid: '',
  arn_no: '',
  refund_status: 'filed' as RefundStatus,
  refund_amount: '',
  credited_date: '',
  notes: '',
}

// The refund cell: the recorded refund, else the amount paid once credited, else nothing.
function refundCell(c: IGSTClaim): ReactNode {
  if (c.refund_amount) return <Money amount={c.refund_amount} currency="INR" />
  if (c.refund_status === 'credited') return <Money amount={c.igst_paid} currency="INR" />
  return null
}

const statusBadge = (c: IGSTClaim): ReactNode => (
  <Badge variant={statusTone(c.refund_status)}>{STATUS_LABELS[c.refund_status]}</Badge>
)

const idCell = (value: string | null): ReactNode =>
  value ? (
    <span className="ds-id" title={value} style={{ maxWidth: '120px' }}>
      {value}
    </span>
  ) : null

const hsCell = (c: IGSTClaim): ReactNode => (c.hs_code ? <Num>{c.hs_code}</Num> : null)

export function IGSTTracker({ companyId }: { companyId: string | null }) {
  const [claims, setClaims]       = useState<IGSTClaim[]>([])
  const [loading, setLoading]     = useState(true)
  const [showForm, setShowForm]   = useState(false)
  const [saving, setSaving]       = useState(false)
  const [form, setForm]           = useState(BLANK_FORM)
  const [editId, setEditId]       = useState<string | null>(null)
  const [error, setError]         = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<IGSTClaim | null>(null)
  const [deleting, setDeleting]   = useState(false)
  // One delete in flight: a ref, so a second click in the same tick is ignored too.
  const deletingRef = useRef(false)
  const { shipments, loadFailed: shipmentsFailed } = useCompanyShipments(companyId)

  // Only the newest load may write state: a response that arrives after the
  // company changed, the view unmounted or Retry was pressed again is ignored.
  const loadSeq = useRef(0)

  // The company comes from App's profile. A failed load shows an error with
  // Retry, never "No IGST claims yet" (or, as before, "Loading claims…" forever).
  // Stats read "–" until a load succeeds. The database error goes to the
  // console only; the screen shows a fixed message.
  const loadClaims = useCallback(async (cid: string) => {
    const seq = ++loadSeq.current
    setLoading(true)
    setLoadError(null)
    const { data, error } = await supabase
      .from('igst_claims')
      .select('*')
      .eq('company_id', cid)
      .order('shipping_bill_date', { ascending: false })
    if (seq !== loadSeq.current) return
    if (error || !data) {
      console.error('igst_claims load failed', error)
      setLoadError(LOAD_FAILED)
    } else setClaims(data as IGSTClaim[])
    setLoading(false)
  }, [])

  useEffect(() => {
    const seq = loadSeq
    if (companyId) loadClaims(companyId)
    return () => { seq.current++ }
  }, [companyId, loadClaims])

  const handleSave = async () => {
    if (!companyId) return
    if (!form.shipping_bill_no.trim() || !form.shipping_bill_date || !form.igst_paid) {
      setError('Shipping Bill No, Date, and IGST Paid are required.')
      return
    }
    setSaving(true)
    setError(null)
    const payload = {
      company_id: companyId,
      shipment_id: form.shipment_id || null,
      shipping_bill_no: form.shipping_bill_no.trim(),
      shipping_bill_date: form.shipping_bill_date,
      port_code: form.port_code.trim() || null,
      hs_code: form.hs_code.trim() || null,
      invoice_value: parseFloat(form.invoice_value) || 0,
      igst_paid: parseFloat(form.igst_paid),
      arn_no: form.arn_no.trim() || null,
      refund_status: form.refund_status,
      refund_amount: form.refund_amount ? parseFloat(form.refund_amount) : null,
      credited_date: form.credited_date || null,
      notes: form.notes.trim() || null,
      updated_at: new Date().toISOString(),
    }
    // A failed write keeps the form open with what was typed.
    // RLS filters an update/delete instead of refusing it: no error, 0 rows.
    const { data: written, error: writeError } = editId
      ? await supabase.from('igst_claims').update(payload).eq('id', editId).select('id')
      : await supabase.from('igst_claims').insert(payload)
    setSaving(false)
    if (writeError || (editId && !written?.length)) {
      setError('Could not save this claim. Nothing was changed; try again.')
      return
    }
    setShowForm(false)
    setEditId(null)
    setForm(BLANK_FORM)
    loadClaims(companyId)
  }

  const handleEdit = (c: IGSTClaim) => {
    setForm({
      shipment_id: c.shipment_id ?? '',
      shipping_bill_no: c.shipping_bill_no,
      shipping_bill_date: c.shipping_bill_date.slice(0, 10),
      port_code: c.port_code ?? '',
      hs_code: c.hs_code ?? '',
      invoice_value: c.invoice_value?.toString() ?? '',
      igst_paid: c.igst_paid?.toString() ?? '',
      arn_no: c.arn_no ?? '',
      refund_status: c.refund_status,
      refund_amount: c.refund_amount?.toString() ?? '',
      credited_date: c.credited_date?.slice(0, 10) ?? '',
      notes: c.notes ?? '',
    })
    setEditId(c.id)
    setShowForm(true)
    setError(null)
  }

  // Choosing a shipment fills only empty fields. Invoice Value is rupees, so a
  // foreign-currency shipment value is never copied into it.
  const pickShipment = (s: ShipmentOption | null) => setForm(f => ({
    ...f,
    shipment_id: s?.id ?? '',
    shipping_bill_no: f.shipping_bill_no || s?.shipping_bill_no || '',
    hs_code: f.hs_code || s?.hs_code || '',
    invoice_value: f.invoice_value
      || (s?.value_currency === 'INR' && s.shipment_value != null ? String(s.shipment_value) : ''),
  }))

  // Delete asks first in the ds dialog. RLS filters a delete instead of refusing
  // it, so the write selects 'id' and a result with no rows counts as a failure.
  const confirmDelete = async () => {
    if (!companyId || !pendingDelete || deletingRef.current) return
    deletingRef.current = true
    setDeleting(true)
    setDeleteError(null)
    const id = pendingDelete.id
    const { data: deleted, error: writeError } = await supabase.from('igst_claims').delete().eq('id', id).select('id')
    deletingRef.current = false
    setDeleting(false)
    setPendingDelete(null)
    if (writeError || !deleted?.length) {
      console.error('igst_claims delete failed', writeError)
      setDeleteError(DELETE_FAILED)
      return
    }
    // The claim open in the form is gone: close the form rather than leave it editing a ghost.
    if (editId === id) {
      setShowForm(false)
      setEditId(null)
      setForm(BLANK_FORM)
      setError(null)
    }
    loadClaims(companyId)
  }

  // Summary stats
  const totalPaid      = claims.reduce((s, c) => s + Number(c.igst_paid), 0)
  const totalPending   = claims.filter(c => !['credited'].includes(c.refund_status)).reduce((s, c) => s + Number(c.igst_paid), 0)
  const totalSanctioned= claims.filter(c => c.refund_status === 'sanctioned').reduce((s, c) => s + Number(c.refund_amount ?? c.igst_paid), 0)
  const totalCredited  = claims.filter(c => c.refund_status === 'credited').reduce((s, c) => s + Number(c.refund_amount ?? c.igst_paid), 0)

  // While claims load every stat waits: the strip prints the en dash, never ₹0.
  const stats: StatItem[] = [
    { label: 'Total IGST paid', values: [compact(totalPaid)], sub: `${claims.length} bills` },
    { label: 'Pending refund', values: [compact(totalPending)], sub: `${claims.filter(c => c.refund_status !== 'credited').length} pending` },
    { label: 'Sanctioned', values: [compact(totalSanctioned)], sub: `${claims.filter(c => c.refund_status === 'sanctioned').length} orders` },
    { label: 'Credited to bank', values: [compact(totalCredited)], sub: `${claims.filter(c => c.refund_status === 'credited').length} claims` },
  ].map(s => ({ ...s, waiting: loading }))

  const rowActions = (c: IGSTClaim): ReactNode => (
    <>
      <Button variant="ghost" size="sm" write aria-label={`Edit SB ${c.shipping_bill_no}`} onClick={() => handleEdit(c)}>
        Edit
      </Button>
      <Button variant="ghost" size="sm" write aria-label={`Delete SB ${c.shipping_bill_no}`} onClick={() => setPendingDelete(c)}>
        Delete
      </Button>
    </>
  )

  // Ledger columns in the order of the old table; rows keep the query order.
  const columns: DataColumn<IGSTClaim>[] = [
    { key: 'sb_no', header: 'SB no', nowrap: true, render: c => idCell(c.shipping_bill_no) },
    { key: 'sb_date', header: 'SB date', nowrap: true, render: c => <DateText value={c.shipping_bill_date} /> },
    { key: 'port', header: 'Port', nowrap: true, render: c => c.port_code },
    { key: 'hs_code', header: 'HS code', nowrap: true, render: hsCell },
    { key: 'invoice_value', header: 'Invoice value', align: 'right', nowrap: true, render: c => <Money amount={c.invoice_value} currency="INR" /> },
    { key: 'igst_paid', header: 'IGST paid', align: 'right', nowrap: true, render: c => <Money amount={c.igst_paid} currency="INR" /> },
    { key: 'arn_no', header: 'ARN no', nowrap: true, render: c => idCell(c.arn_no) },
    { key: 'status', header: 'Status', nowrap: true, render: statusBadge },
    { key: 'refund', header: 'Refund amount', align: 'right', nowrap: true, render: refundCell },
    { key: 'actions', header: 'Actions', nowrap: true, stickyEnd: true, render: rowActions },
  ]

  const card: CardSpec<IGSTClaim> = {
    title: c => c.shipping_bill_no,
    titleText: c => c.shipping_bill_no,
    status: statusBadge,
    lines: [
      { label: 'SB date', render: c => <DateText value={c.shipping_bill_date} /> },
      { label: 'Port', render: c => c.port_code },
      { label: 'HS code', render: hsCell },
      { label: 'Invoice value', render: c => <Money amount={c.invoice_value} currency="INR" /> },
      { label: 'IGST paid', render: c => <Money amount={c.igst_paid} currency="INR" /> },
      { label: 'ARN no', render: c => idCell(c.arn_no) },
      { label: 'Refund amount', render: refundCell },
    ],
    actions: rowActions,
  }

  const addAction = (
    <Button
      variant="primary"
      write
      leftIcon={<DsIcon icon={Plus} size={16} />}
      onClick={() => { setShowForm(true); setEditId(null); setForm(BLANK_FORM); setError(null) }}
    >
      {ADD_LABEL}
    </Button>
  )

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '8px 10px',
    border: `1px solid ${colors.border}`, borderRadius: borderRadius.md,
    fontSize: fontSize.sm, color: colors.text, fontFamily: 'inherit',
    backgroundColor: colors.surface, outline: 'none', boxSizing: 'border-box',
  }

  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: fontSize.xs, fontWeight: fontWeight.medium,
    color: colors.textMuted, marginBottom: '4px',
  }

  // No company: nothing to load, so only the header and the sign-in note.
  if (!companyId) {
    return (
      <PageShell>
        <PageHeader title={TITLE} subtitle={DESCRIPTION} />
        <Banner kind="info" text={NO_COMPANY} />
      </PageShell>
    )
  }

  // A failed load shows the error and Retry, never an empty state or zeros.
  if (loadError) {
    return (
      <PageShell>
        <PageHeader title={TITLE} subtitle={DESCRIPTION} />
        <Banner kind="error" text={loadError} onRetry={() => loadClaims(companyId)} retryLabel="Retry loading" />
      </PageShell>
    )
  }

  return (
    <PageShell>
      <PageHeader title={TITLE} subtitle={DESCRIPTION} action={addAction} />
      {deleteError && <Banner kind="error" text={deleteError} />}
      <div style={{ marginBottom: ds.spacing.lg }}>
        <StatStrip stats={stats} label="IGST totals" />
      </div>

      {/* Add / Edit Form */}
      {showForm && (
        <div style={{
          backgroundColor: colors.surface, borderRadius: borderRadius.lg, padding: spacing.lg,
          boxShadow: shadow.sm, border: `1px solid ${colors.border}`, marginBottom: spacing.lg,
        }}>
          <h3 style={{ fontSize: fontSize.base, fontWeight: fontWeight.semibold, color: colors.text, margin: `0 0 ${spacing.md}` }}>
            {editId ? 'Edit Claim' : 'Add IGST Claim'}
          </h3>
          {error && (
            <div role="alert" style={{ backgroundColor: colors.surfaces.dangerBg, color: colors.surfaces.dangerText, padding: '8px 12px', borderRadius: borderRadius.md, fontSize: fontSize.sm, marginBottom: spacing.md }}>
              {error}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: spacing.md }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <ShipmentPicker id="igst-shipment" value={form.shipment_id} shipments={shipments}
                loadFailed={shipmentsFailed} onChange={pickShipment} labelStyle={labelStyle} inputStyle={inputStyle} />
            </div>
            {/* Row 1 */}
            <div>
              <label style={labelStyle}>Shipping Bill No *</label>
              <input style={inputStyle} placeholder="e.g. 1234567" value={form.shipping_bill_no}
                onChange={e => setForm(f => ({ ...f, shipping_bill_no: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Shipping Bill Date *</label>
              <input type="date" style={inputStyle} value={form.shipping_bill_date}
                onChange={e => setForm(f => ({ ...f, shipping_bill_date: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Port Code</label>
              <input style={inputStyle} placeholder="e.g. INMUN1" value={form.port_code}
                onChange={e => setForm(f => ({ ...f, port_code: e.target.value }))} />
            </div>
            {/* Row 2 */}
            <div>
              <label style={labelStyle}>HS Code</label>
              <input style={inputStyle} placeholder="e.g. 72081000" value={form.hs_code}
                onChange={e => setForm(f => ({ ...f, hs_code: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Invoice Value (₹)</label>
              <input type="number" style={inputStyle} placeholder="0.00" value={form.invoice_value}
                onChange={e => setForm(f => ({ ...f, invoice_value: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>IGST Paid (₹) *</label>
              <input type="number" style={inputStyle} placeholder="0.00" value={form.igst_paid}
                onChange={e => setForm(f => ({ ...f, igst_paid: e.target.value }))} />
            </div>
            {/* Row 3 */}
            <div>
              <label style={labelStyle}>ARN No (GST Portal)</label>
              <input style={inputStyle} placeholder="AA0000000000000" value={form.arn_no}
                onChange={e => setForm(f => ({ ...f, arn_no: e.target.value }))} />
            </div>
            <div>
              <label style={labelStyle}>Status</label>
              <select style={inputStyle} value={form.refund_status}
                onChange={e => setForm(f => ({ ...f, refund_status: e.target.value as RefundStatus }))}>
                <option value="filed">Filed</option>
                <option value="under_processing">Under Processing</option>
                <option value="sanctioned">Sanctioned</option>
                <option value="credited">Credited to Bank</option>
                <option value="deficiency_memo">Deficiency Memo</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>Refund Amount (₹)</label>
              <input type="number" style={inputStyle} placeholder="Actual refund if different" value={form.refund_amount}
                onChange={e => setForm(f => ({ ...f, refund_amount: e.target.value }))} />
            </div>
            {/* Row 4 */}
            <div>
              <label style={labelStyle}>Credited Date</label>
              <input type="date" style={inputStyle} value={form.credited_date}
                onChange={e => setForm(f => ({ ...f, credited_date: e.target.value }))} />
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <label style={labelStyle}>Notes</label>
              <input style={inputStyle} placeholder="Optional notes..." value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: spacing.sm, marginTop: spacing.md, justifyContent: 'flex-end' }}>
            <button
              onClick={() => { setShowForm(false); setEditId(null); setError(null) }}
              style={{ padding: '8px 16px', border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, backgroundColor: 'transparent', color: colors.textMuted, fontSize: fontSize.sm, cursor: 'pointer', fontFamily: 'inherit' }}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              style={{ padding: '8px 16px', backgroundColor: colors.accent, color: colors.white, border: 'none', borderRadius: borderRadius.md, fontSize: fontSize.sm, fontWeight: fontWeight.semibold, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1, fontFamily: 'inherit' }}
            >
              {saving ? 'Saving…' : editId ? 'Save Changes' : 'Add Claim'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <StateLoading />
      ) : claims.length === 0 ? (
        <EmptyState
          title={EMPTY_TITLE}
          description={EMPTY_BODY}
          actionLabel={ADD_LABEL}
          actionVariant="secondary"
          actionWrite
          onAction={() => { setShowForm(true); setEditId(null); setForm(BLANK_FORM); setError(null) }}
        />
      ) : (
        <DataTable label="IGST claims" columns={columns} rows={claims} rowKey={c => c.id} card={card} />
      )}

      <div style={{ marginTop: ds.spacing.md }}>
        <Banner kind="info" text={TIP} />
      </div>
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this claim?"
        body={`This removes SB ${pendingDelete?.shipping_bill_no ?? ''} from your IGST list. It can't be undone.`}
        confirmLabel="Delete claim"
        keepLabel="Keep claim"
        pending={deleting}
        onConfirm={confirmDelete}
        onKeep={() => setPendingDelete(null)}
      />
    </PageShell>
  )
}
