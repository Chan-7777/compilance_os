// ============================================================================
// IGST Refunds — track shipping bills, refund status, and credited amounts
//
// The screen is built from the design-system components (PageShell, PageHeader,
// StatStrip, DataTable with phone cards, FormPanel, ConfirmDialog). The queries,
// the payload and the 0-row checks are unchanged from the screen this replaced.
// ============================================================================

import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { formatMoneyCompact } from '@/lib/money'
import { plural } from '@/lib/plural'
import { PAGE_TITLES } from '@/components/page-titles'
import { ShipmentPicker, useCompanyShipments, type ShipmentOption } from './ShipmentPicker'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Banner, type SaveState } from '@/components/ds/Banner'
import { EnteredBy } from '@/components/ca/EnteredBy'
import { useCaChanges } from '@/components/ca/useCaChanges'
import { NOT_SAVED, requireWritten } from '@/lib/ca-write'
import { Button } from '@/components/ds/Button'
import { DataTable, type CardSpec, type DataColumn } from '@/components/ds/DataTable'
import { DateInput } from '@/components/ds/DateInput'
import { ConfirmDialog } from '@/components/ds/Dialog'
import { EmptyState } from '@/components/ds/EmptyState'
import { SelectField, TextField } from '@/components/ds/Field'
import { FormPanel } from '@/components/ds/FormPanel'
import { DsIcon } from '@/components/ds/icons'
import { DateText, Money, Num } from '@/components/ds/Num'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { StateLoading } from '@/components/ds/Skeleton'
import { StatStrip, type StatItem } from '@/components/ds/StatStrip'
import { statusTone } from '@/components/ds/status-tone'
import { IGST_NOT_FILED_LABEL, IGST_STATUS_LABEL, igstRefundShown, igstTotals, isNotFiledYet, type RefundStatus } from '@/lib/igst-figures'
import { FIGURE_NO_DATA } from '@/components/shipment/Figure'

interface IGSTClaim {
  id: string
  shipment_id: string | null
  shipping_bill_no: string
  shipping_bill_date: string
  port_code: string | null
  hs_code: string | null
  /** Null on the placeholder row the database creates when a shipping bill is saved (D-03). */
  invoice_value: number | null
  igst_paid: number | null
  arn_no: string | null
  refund_status: RefundStatus
  refund_amount: number | null
  credited_date: string | null
  notes: string | null
  created_at: string
  auto_created?: boolean
}

const TITLE = PAGE_TITLES['igst-tracker']
const DESCRIPTION = 'Track each IGST refund from filing on the GST portal to credit in your bank.'
const ADD_LABEL = 'Add IGST claim'
const NO_COMPANY = 'Sign in and complete your company profile to track IGST refunds.'
const LOAD_FAILED = "Couldn't load your IGST claims."
const DELETE_FAILED = 'Could not delete this claim. It is still saved; try again.'
const REQUIRED = 'Shipping bill no, date and IGST paid are required.'
// An auto row already carries its bill number and date; its amounts stay empty until the exporter has them.
const REQUIRED_AUTO = 'Shipping bill no and date are required.'
const EMPTY_TITLE = 'No IGST claims yet'
const EMPTY_BODY = 'Add your shipping bills to track IGST refunds from the GST portal.'
// The refund timelines are regulatory wording: only the look of this note changed (HR-9, HR-10).
const TIP =
  'Tip: Log your ARN number from the GST portal after filing. Refunds typically credit within 60 days of the shipping bill date. If a Deficiency Memo is issued, correct and re-file within 90 days to avoid lapsing.'

// Stat figures are whole rupees in lakh / crore form; the table shows the full amount.
// A total with no amount behind it is "No data yet", never ₹0 (Phase 8, D-03).
const compact = (n: number | null) =>
  n === null ? FIGURE_NO_DATA : formatMoneyCompact(n, 'INR', { maximumFractionDigits: 0 })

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
type IGSTForm = typeof BLANK_FORM

function formFromClaim(c: IGSTClaim): IGSTForm {
  return {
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
  }
}

// Choosing a shipment fills only empty fields. Invoice value is rupees, so a
// foreign-currency shipment value is never copied into it.
const withShipment = (f: IGSTForm, s: ShipmentOption | null): IGSTForm => ({
  ...f,
  shipment_id: s?.id ?? '',
  shipping_bill_no: f.shipping_bill_no || s?.shipping_bill_no || '',
  hs_code: f.hs_code || s?.hs_code || '',
  invoice_value: f.invoice_value
    || (s?.value_currency === 'INR' && s.shipment_value != null ? String(s.shipment_value) : ''),
})

// The refund cell: the recorded refund, else the amount paid once credited, else nothing.
function refundCell(c: IGSTClaim): ReactNode {
  const shown = igstRefundShown(c)
  return shown === null ? null : <Money amount={shown} currency="INR" />
}

// An auto row with no ARN is a placeholder: "Not filed yet", never "Filed" (D-03).
const statusBadge = (c: IGSTClaim): ReactNode =>
  isNotFiledYet(c)
    ? <Badge variant="neutral">{IGST_NOT_FILED_LABEL}</Badge>
    : <Badge variant={statusTone(c.refund_status)}>{IGST_STATUS_LABEL[c.refund_status]}</Badge>

// An empty amount is "No data yet", never ₹0 (D-03).
const amountCell = (n: number | null): ReactNode =>
  n === null ? <span style={{ color: ds.colors.textMuted }}>{FIGURE_NO_DATA}</span> : <Money amount={n} currency="INR" />

// An empty box is saved as empty, never as 0.
const amountOrNull = (v: string): number | null => (v.trim() === '' ? null : parseFloat(v))

const idCell = (value: string | null): ReactNode =>
  value ? (
    <span className="ds-id" title={value} style={{ maxWidth: '120px' }}>
      {value}
    </span>
  ) : null

const hsCell = (c: IGSTClaim): ReactNode => (c.hs_code ? <Num>{c.hs_code}</Num> : null)

// The date fields of the form, in form order. The key is also the suffix of the field's id.
type DateKey = 'shipping_bill_date' | 'credited_date'
const DATE_ORDER: DateKey[] = ['shipping_bill_date', 'credited_date']

interface IGSTFormPanelProps {
  title: string
  form: IGSTForm
  formError: string | null
  shipments: ShipmentOption[]
  shipmentsFailed: boolean
  saveState: SaveState
  failedText?: string
  onChange: (next: IGSTForm | ((f: IGSTForm) => IGSTForm)) => void
  onClearError: () => void
  onSave: () => void
  onDiscard: () => void
  /** Editing an auto row: IGST paid is not required, the exporter types the ARN first. */
  autoRow: boolean
}

/**
 * The IGST Add / Edit form: the fields of a claim inside the generic ds FormPanel,
 * which owns the inline panel, the phone sheet, the footer and the half-typed-date
 * guard. Mounted with a new key each time it opens, so every field starts from the
 * values it was opened with.
 */
function IGSTFormPanel({
  title, form, formError, shipments, shipmentsFailed, saveState, failedText, onChange, onClearError, onSave, onDiscard, autoRow,
}: IGSTFormPanelProps) {
  const set = <K extends keyof IGSTForm>(key: K, value: IGSTForm[K]) =>
    onChange(f => ({ ...f, [key]: value }))

  const text = (key: 'shipping_bill_no' | 'port_code' | 'hs_code' | 'arn_no' | 'notes' | 'invoice_value' | 'igst_paid' | 'refund_amount') => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      set(key, e.target.value)
      if (key === 'shipping_bill_no' || key === 'igst_paid') onClearError()
    },
  })
  const full: React.CSSProperties = { gridColumn: '1 / -1' }

  return (
    <FormPanel
      title={title}
      dateKeys={DATE_ORDER}
      saveLabel="Save claim"
      saveState={saveState}
      failedText={failedText}
      onSave={onSave}
      onDiscard={onDiscard}
    >
      {({ id, dateValidity, dateError }) => (
        <>
          {formError && (
            <div style={full}>
              <Banner kind="error" text={formError} />
            </div>
          )}
          <div style={full}>
            <ShipmentPicker
              id={id('shipment')}
              value={form.shipment_id}
              shipments={shipments}
              loadFailed={shipmentsFailed}
              onChange={s => onChange(f => withShipment(f, s))}
            />
          </div>
          <TextField id={id('shipping_bill_no')} label="Shipping bill no" required placeholder="e.g. 1234567" {...text('shipping_bill_no')} />
          <DateInput
            id={id('shipping_bill_date')}
            label="Shipping bill date"
            required
            value={form.shipping_bill_date}
            error={dateError('shipping_bill_date')}
            onValidityChange={dateValidity('shipping_bill_date')}
            onChange={iso => {
              set('shipping_bill_date', iso)
              onClearError()
            }}
          />
          <TextField id={id('port_code')} label="Port code" placeholder="e.g. INMUN1" {...text('port_code')} />
          <TextField id={id('hs_code')} label="HS code" placeholder="e.g. 72081000" {...text('hs_code')} />
          <TextField id={id('invoice_value')} label="Invoice value (₹)" type="number" step="0.01" placeholder="0.00" {...text('invoice_value')} />
          <TextField id={id('igst_paid')} label="IGST paid (₹)" type="number" step="0.01" required={!autoRow} placeholder="0.00" {...text('igst_paid')} />
          <TextField id={id('arn_no')} label="ARN no (GST portal)" placeholder="AA0000000000000" {...text('arn_no')} />
          <SelectField
            id={id('refund_status')}
            label="Status"
            value={form.refund_status}
            onChange={e => set('refund_status', e.target.value as RefundStatus)}
          >
            <option value="filed">Filed</option>
            <option value="under_processing">Under processing</option>
            <option value="sanctioned">Sanctioned</option>
            <option value="credited">Credited to bank</option>
            <option value="deficiency_memo">Deficiency memo</option>
          </SelectField>
          <TextField id={id('refund_amount')} label="Refund amount (₹)" type="number" step="0.01" placeholder="Actual refund if different" {...text('refund_amount')} />
          <DateInput
            id={id('credited_date')}
            label="Credited date"
            value={form.credited_date}
            error={dateError('credited_date')}
            onValidityChange={dateValidity('credited_date')}
            onChange={iso => set('credited_date', iso)}
          />
          <TextField id={id('notes')} label="Notes" placeholder="Optional notes…" {...text('notes')} />
        </>
      )}
    </FormPanel>
  )
}

export function IGSTTracker({ companyId, canDelete = true }: { companyId: string | null; canDelete?: boolean }) {
  const [claims, setClaims]       = useState<IGSTClaim[]>([])
  const [loading, setLoading]     = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const { shipments, loadFailed: shipmentsFailed } = useCompanyShipments(companyId)

  // Form state. `formKey` changes on every open so the panel starts fresh.
  const [open, setOpen]           = useState(false)
  const [formKey, setFormKey]     = useState(0)
  const [form, setForm]           = useState<IGSTForm>(BLANK_FORM)
  const [editId, setEditId]       = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [refused, setRefused] = useState(false)
  // One save in flight: a ref, so a second click in the same tick is ignored too.
  const savingRef = useRef(false)
  // The control that opened the form, so closing it gives focus back; the wrapper
  // around the header Add button is the fallback when that control is gone.
  const openerRef = useRef<HTMLElement | null>(null)
  const addRef = useRef<HTMLSpanElement>(null)
  const wasOpenRef = useRef(false)

  // Delete state. One delete in flight, same reason.
  const [pendingDelete, setPendingDelete] = useState<IGSTClaim | null>(null)
  const [deleting, setDeleting]   = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const deletingRef = useRef(false)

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

  const openForm = (next: IGSTForm, id: string | null, trigger: HTMLElement | null = null) => {
    if (savingRef.current) return
    const active = document.activeElement
    openerRef.current = trigger ?? (active instanceof HTMLElement && active !== document.body ? active : null)
    setForm(next)
    setEditId(id)
    setFormError(null)
    setSaveState('idle')
    setFormKey(k => k + 1)
    setOpen(true)
  }
  const openAdd = (trigger: HTMLElement | null = null) => openForm(BLANK_FORM, null, trigger)
  const openEdit = (c: IGSTClaim, trigger: HTMLElement | null = null) => openForm(formFromClaim(c), c.id, trigger)

  // When the form closes (saved, discarded, Escape, or its claim deleted) focus goes
  // back to the control that opened it, or to Add when that control is gone.
  useEffect(() => {
    if (wasOpenRef.current && !open) {
      const opener = openerRef.current
      const target = opener && opener.isConnected ? opener : addRef.current?.querySelector('button')
      target?.focus()
      openerRef.current = null
    }
    wasOpenRef.current = open
  }, [open])

  const closeForm = () => {
    setOpen(false)
    setForm(BLANK_FORM)
    setEditId(null)
    setFormError(null)
    setSaveState('idle')
  }
  const discard = () => {
    if (savingRef.current) return
    closeForm()
  }

  const handleSave = async () => {
    if (!companyId || savingRef.current) return
    // An auto row has no amounts yet, so IGST paid is only required on a claim typed by hand.
    const autoRow = !!editId && claims.find(c => c.id === editId)?.auto_created === true
    if (!form.shipping_bill_no.trim() || !form.shipping_bill_date || (!autoRow && !form.igst_paid)) {
      setFormError(autoRow ? REQUIRED_AUTO : REQUIRED)
      setSaveState('idle')
      return
    }
    savingRef.current = true
    setFormError(null)
    setDeleteError(null)
    setSaveState('saving')
    setRefused(false)
    const payload = {
      company_id: companyId,
      shipment_id: form.shipment_id || null,
      shipping_bill_no: form.shipping_bill_no.trim(),
      shipping_bill_date: form.shipping_bill_date,
      port_code: form.port_code.trim() || null,
      hs_code: form.hs_code.trim() || null,
      invoice_value: amountOrNull(form.invoice_value),
      igst_paid: amountOrNull(form.igst_paid),
      arn_no: form.arn_no.trim() || null,
      refund_status: form.refund_status,
      refund_amount: form.refund_amount ? parseFloat(form.refund_amount) : null,
      credited_date: form.credited_date || null,
      notes: form.notes.trim() || null,
      updated_at: new Date().toISOString(),
    }
    // A failed write keeps the form open with what was typed.
    // RLS filters an update/delete instead of refusing it: no error, 0 rows.
    let failed = false
    try {
      requireWritten(editId
        ? await supabase.from('igst_claims').update(payload).eq('id', editId).select('id')
        : await supabase.from('igst_claims').insert(payload).select('id'))
    } catch (error) {
      setRefused((error as Error).message === NOT_SAVED)
      console.error('igst_claims save failed', error)
      failed = true
    }
    savingRef.current = false
    if (failed) {
      // The form stays open with every typed value; Retry saving repeats the same input.
      setSaveState('failed')
      return
    }
    closeForm()
    loadClaims(companyId)
  }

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
    // The claim open in the form is gone: close the form, and send focus to Add,
    // since the control that opened it no longer exists.
    if (editId === id) {
      openerRef.current = null
      closeForm()
    }
    loadClaims(companyId)
  }

  // Summary stats
  const { paid: totalPaid, pending: totalPending, sanctioned: totalSanctioned, credited: totalCredited, noAmount } = igstTotals(claims)

  // While claims load every stat waits: the strip prints the en dash, never ₹0.
  const stats: StatItem[] = [
    {
      label: 'Total IGST paid',
      values: [compact(totalPaid)],
      sub: noAmount > 0 ? `${plural(claims.length, 'bill')}, ${noAmount} with no amount yet` : plural(claims.length, 'bill'),
    },
    { label: 'Pending refund', values: [compact(totalPending)], sub: `${claims.filter(c => c.refund_status !== 'credited' && !isNotFiledYet(c)).length} pending` },
    { label: 'Sanctioned', values: [compact(totalSanctioned)], sub: plural(claims.filter(c => c.refund_status === 'sanctioned').length, 'order') },
    { label: 'Credited to bank', values: [compact(totalCredited)], sub: plural(claims.filter(c => c.refund_status === 'credited').length, 'claim') },
  ].map(s => ({ ...s, waiting: loading }))

  const history = useCaChanges(companyId, 'igst_claims', claims)
  const enteredBy = (c: IGSTClaim) => <EnteredBy entries={history.get(c.id)} />

  const rowActions = (c: IGSTClaim): ReactNode => (
    <>
      <Button variant="ghost" size="sm" write aria-label={`Edit SB ${c.shipping_bill_no}`} onClick={e => openEdit(c, e.currentTarget)}>
        Edit
      </Button>
      {canDelete && (
        <Button variant="ghost" size="sm" write aria-label={`Delete SB ${c.shipping_bill_no}`} onClick={() => setPendingDelete(c)}>
          Delete
        </Button>
      )}
    </>
  )

  // Ledger columns in the order of the old table; rows keep the query order.
  const columns: DataColumn<IGSTClaim>[] = [
    { key: 'sb_no', header: 'SB no', nowrap: true, render: c => <>{idCell(c.shipping_bill_no)}{enteredBy(c)}</> },
    { key: 'sb_date', header: 'SB date', nowrap: true, render: c => <DateText value={c.shipping_bill_date} /> },
    { key: 'port', header: 'Port', nowrap: true, render: c => c.port_code },
    { key: 'hs_code', header: 'HS code', nowrap: true, render: hsCell },
    { key: 'invoice_value', header: 'Invoice value', align: 'right', nowrap: true, render: c => amountCell(c.invoice_value) },
    { key: 'igst_paid', header: 'IGST paid', align: 'right', nowrap: true, render: c => amountCell(c.igst_paid) },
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
      { label: 'Invoice value', render: c => amountCell(c.invoice_value) },
      { label: 'IGST paid', render: c => amountCell(c.igst_paid) },
      { label: 'ARN no', render: c => idCell(c.arn_no) },
      { label: 'Refund amount', render: refundCell },
    ],
    actions: c => <>{rowActions(c)}{enteredBy(c)}</>,
  }

  const addAction = (
    <span ref={addRef} style={{ display: 'contents' }}>
      <Button variant="primary" write leftIcon={<DsIcon icon={Plus} size={16} />} onClick={e => openAdd(e.currentTarget)}>
        {ADD_LABEL}
      </Button>
    </span>
  )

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

      {open && (
        <IGSTFormPanel
          key={formKey}
          title={editId ? 'Edit IGST claim' : 'Add IGST claim'}
          form={form}
          formError={formError}
          shipments={shipments}
          shipmentsFailed={shipmentsFailed}
          saveState={saveState}
          failedText={refused ? NOT_SAVED : undefined}
          onChange={setForm}
          onClearError={() => setFormError(null)}
          onSave={handleSave}
          onDiscard={discard}
          autoRow={!!editId && claims.find(c => c.id === editId)?.auto_created === true}
        />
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
          onAction={() => openAdd()}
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
