import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Plus } from 'lucide-react'
import { ds } from '@theme/ds'
import { BASIS_SOURCE_LABEL, type RealisationDue } from '@/lib/brc'
import { formatDate } from '@/lib/date'
import { NBSP, NO_VALUE, PENDING } from '@/lib/glyphs'
import { PAGE_TITLES } from '@/components/page-titles'
import { Badge } from './Badge'
import { Banner, type SaveState } from './Banner'
import { Button } from './Button'
import { DataChip } from './Chip'
import { DataTable, type CardSpec, type DataColumn } from './DataTable'
import { ConfirmDialog } from './Dialog'
import { DateInput } from './DateInput'
import { EmptyState } from './EmptyState'
import { SelectField, TextField } from './Field'
import { FormPanel } from './FormPanel'
import { DsIcon } from './icons'
import { DateText, Money, Num } from './Num'
import { PageHeader } from './PageHeader'
import { PageShell } from './PageShell'
import { StateLoading } from './Skeleton'
import { StatStrip, type StatItem } from './StatStrip'
import { statusTone } from './status-tone'
import {
  BLANK_FORM,
  REALISATION_NOTE,
  RESTRICTED_NOTE,
  brcStats,
  deadlineBadge,
  deadlineFor,
  localToday,
  formFromRecord,
  invoiceOptionLabel,
  invoicedFigure,
  normaliseStatus,
  pickInvoice,
  pickShipment,
  recordLabel,
  shipmentOptionLabel,
  toRecordInput,
  validateForm,
  type BRCForm,
  type BRCInvoiceOption,
  type BRCRecord,
  type BRCRecordInput,
  type BRCShipment,
  type BRCStatus,
  type Deadline,
  type DocType,
  type FormErrors,
  type StatSub,
} from './brc-view-model'

// The BRC / FIRC screen as a pure-props view (Release B-1 pilot, D-14). It owns
// UI state only; the data, the load status and the async writes arrive as props
// so the same view renders Meridian dummy data in ?demo=brc and, in Release B-2,
// the live tracker's records. It imports no database client, API module or
// views-folder file (D-13). Every control that changes data carries `write`, so
// Phase 7 can wrap the view in a read-only scope without editing it (DS-09).

export interface BRCFIRCViewProps {
  status: 'no-company' | 'loading' | 'error' | 'ready'
  records: BRCRecord[]
  shipments: BRCShipment[]
  shipmentsStatus: 'loading' | 'error' | 'ready'
  /**
   * The invoices of one shipment, for the invoice picker (D-04). The container
   * supplies it; this view reads no database. Without it the form has no picker.
   */
  loadInvoices?: (shipmentId: string) => Promise<BRCInvoiceOption[]>
  /** The day deadlines are measured from; today when absent. */
  asOf?: string
  onRetryLoad: () => void
  onSave: (input: BRCRecordInput, editId: string | null) => Promise<boolean | string>
  onDelete: (id: string) => Promise<boolean>
  /** False removes the Delete control (the accountant's view). Default true. */
  canDelete?: boolean
  /** Shown with a record, e.g. who entered it. */
  rowNote?: (id: string) => ReactNode
}

const TITLE = PAGE_TITLES['brc-firc']
const DESCRIPTION = 'Record each BRC or FIRC and see what is still waiting to be realised.'
const SHIPMENTS_FAILED =
  "Couldn't load your shipments. Realise by dates below are worked out from invoice dates and show no status until shipments load."
const ADD_LABEL = 'Add BRC / FIRC record'
const NOT_LINKED = 'Not linked'
const NO_DATA = 'No data yet'

const STATUS_LABEL: Record<BRCStatus, string> = {
  pending: 'Pending',
  partial: 'Partial',
  realized: 'Realised',
  overdue: 'Pending',
}

const DUE_SOURCE_NOTE: Record<RealisationDue['dueSource'], string | null> = {
  computed: null,
  ad_extended: 'extended by AD bank',
  ad_confirmed: 'confirmed by AD bank',
}

const CAPTION: React.CSSProperties = {
  marginTop: ds.spacing.xs,
  fontSize: ds.fontSize.caption,
  color: ds.colors.textMuted,
}

function subNode(sub: StatSub | undefined): ReactNode {
  if (!sub) return undefined
  if (!sub.tone) return sub.text
  const good = sub.tone === 'success'
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: ds.spacing.xs,
        color: good ? ds.colors.status.done.text : ds.colors.status.breach.text,
      }}
    >
      <DsIcon icon={good ? CircleCheck : CircleAlert} size={16} />
      {sub.text}
    </span>
  )
}

/** Two candidate dates may wrap at "or"; each date keeps its own spaces non-breaking. */
function RealiseByDates({ due }: { due: RealisationDue }) {
  const twoDates = due.needsAdConfirmation && due.dueSource === 'computed' && due.alternateDue
  if (!twoDates || !due.alternateDue) return <DateText value={due.dueDate} />
  const noBreak = (iso: string) => formatDate(iso).replace(/ /g, NBSP)
  return (
    <span style={{ fontFamily: ds.fontFamily.num, fontVariantNumeric: 'tabular-nums' }}>
      {`${noBreak(due.alternateDue)} or ${noBreak(due.computedDue)}`}
    </span>
  )
}

/**
 * The Realise by cell. A date that depends on the linked shipment is never stated
 * as fact before the shipments have loaded: while they load the cell is the
 * pending dash, and if they failed it shows the estimate from the invoice date
 * with no status badge (WR-03, UX-SPEC principle 4).
 */
function realiseBy(d: Deadline | undefined, shipmentsStatus: BRCFIRCViewProps['shipmentsStatus']): ReactNode {
  if (shipmentsStatus === 'loading') return <Num>{PENDING}</Num>
  if (!d || !d.due) return null
  const badge = shipmentsStatus === 'ready' ? deadlineBadge(d.state) : null
  const basis = [BASIS_SOURCE_LABEL[d.due.basisSource], DUE_SOURCE_NOTE[d.due.dueSource]]
    .filter(Boolean)
    .join(' · ')
  return (
    <div>
      <div>
        <RealiseByDates due={d.due} />
      </div>
      <div style={CAPTION}>{basis}</div>
      {badge && (
        <div style={{ marginTop: ds.spacing.xs }}>
          <Badge variant={badge.tone} wrap={badge.text.length > 30}>
            {badge.text}
          </Badge>
        </div>
      )}
    </div>
  )
}

function realisedAmount(r: BRCRecord): ReactNode {
  return (
    <div>
      <Money amount={r.realized_amount} currency={r.realized_currency ?? 'INR'} />
      {r.realization_date && (
        <div style={CAPTION}>
          <DateText value={r.realization_date} />
        </div>
      )}
    </div>
  )
}

/** The invoiced figure of a row: its own amount, else the linked invoice's total with its source, else No data yet. */
function invoicedAmount(r: BRCRecord): ReactNode {
  const f = invoicedFigure(r)
  if (f.amount === null) return <span style={{ color: ds.colors.textMuted }}>{NO_DATA}</span>
  return (
    <div>
      <Money amount={f.amount} currency={f.currency} />
      {f.source && <div style={CAPTION}>{f.source}</div>}
    </div>
  )
}

function bankAndCode(r: BRCRecord): ReactNode {
  if (!r.bank_name && !r.ad_code) return null
  return (
    <>
      {r.bank_name && <div>{r.bank_name}</div>}
      {r.ad_code && (
        <div style={CAPTION}>
          <Num>{r.ad_code}</Num>
        </div>
      )}
    </>
  )
}

function statusBadge(r: BRCRecord): ReactNode {
  return <Badge variant={statusTone(r.status)}>{STATUS_LABEL[r.status]}</Badge>
}

function typeChip(r: BRCRecord): ReactNode {
  return <DataChip>{r.document_type === 'firc' ? 'FIRC' : 'BRC'}</DataChip>
}

/** The invoices loaded for one shipment (the picker's source). */
interface InvoiceLoad {
  shipmentId: string
  status: 'loading' | 'error' | 'ready'
  options: BRCInvoiceOption[]
}

const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'JPY', 'AUD', 'SGD']

// The date fields of the form, in form order. The key is also the suffix of the field's id.
type DateKey = 'invoice_date' | 'realization_date' | 'ad_extended' | 'ad_confirmed'
const DATE_ORDER: DateKey[] = ['invoice_date', 'realization_date', 'ad_extended', 'ad_confirmed']

interface BRCFormPanelProps {
  title: string
  form: BRCForm
  errors: FormErrors
  shipments: BRCShipment[]
  shipmentsStatus: BRCFIRCViewProps['shipmentsStatus']
  loadInvoices?: BRCFIRCViewProps['loadInvoices']
  saveState: SaveState
  failedText?: string
  onChange: (next: BRCForm | ((f: BRCForm) => BRCForm)) => void
  onClearError: (key: keyof FormErrors) => void
  onSave: () => void
  onDiscard: () => void
}

/**
 * The BRC / FIRC Add / Edit form (UI-SPEC E3): the fields of the record inside the
 * generic ds FormPanel, which owns the inline panel, the phone sheet, the footer and
 * the half-typed-date guard. Mounted with a new key each time it opens, so every
 * field starts from the values it was opened with.
 */
function BRCFormPanel({
  title, form, errors, shipments, shipmentsStatus, loadInvoices, saveState, failedText, onChange, onClearError, onSave, onDiscard,
}: BRCFormPanelProps) {
  const set = <K extends keyof BRCForm>(key: K, value: BRCForm[K]) =>
    onChange(f => ({ ...f, [key]: value }))

  const text = (key: 'document_no' | 'bank_name' | 'ad_code' | 'notes') => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
  })

  // The chosen shipment's invoices, loaded when the shipment is chosen. A reply for
  // a shipment that is no longer chosen is dropped.
  // Exactly one invoice on a shipment the user has just chosen is selected for them;
  // two or more are left for the user to pick (D-08), and opening an existing record
  // never changes its link by itself.
  const [invoiceLoad, setInvoiceLoad] = useState<InvoiceLoad | null>(null)
  const autoPickFor = useRef<string | null>(null)
  useEffect(() => {
    const shipmentId = form.shipment_id
    if (!loadInvoices || !shipmentId) return
    let live = true
    setInvoiceLoad({ shipmentId, status: 'loading', options: [] })
    loadInvoices(shipmentId).then(
      options => {
        if (!live) return
        setInvoiceLoad({ shipmentId, status: 'ready', options })
        if (autoPickFor.current !== shipmentId) return
        autoPickFor.current = null
        const only = options.length === 1 ? options[0] : null
        if (only) onChange(f => (f.shipment_id === shipmentId && f.invoice_id === '' ? pickInvoice(f, only) : f))
      },
      () => { if (live) setInvoiceLoad({ shipmentId, status: 'error', options: [] }) },
    )
    return () => { live = false }
  }, [form.shipment_id, loadInvoices, onChange])
  const invoices = invoiceLoad && invoiceLoad.shipmentId === form.shipment_id ? invoiceLoad : null
  const invoiceOptions = invoices?.options ?? []
  const invoiceMissing = form.invoice_id !== '' && !invoiceOptions.some(o => o.id === form.invoice_id)
  const invoiceHint =
    form.shipment_id === '' ? 'Pick the shipment first'
    : !invoices || invoices.status === 'loading' ? "Loading this shipment's invoices…"
    : invoices.status === 'error' ? "Could not load this shipment's invoices. You can still save without a link."
    : invoiceOptions.length === 0 ? 'No invoices on this shipment yet'
    : undefined
  // Nothing to choose from: the picker is switched off (a failed load leaves it usable
  // so a linked record can still be saved as it is).
  const invoiceOff = invoices?.status !== 'error' && (invoiceHint !== undefined && !invoiceMissing)

  const missingLink = form.shipment_id !== '' && !shipments.some(s => s.id === form.shipment_id)
  const currencies = [...new Set([...CURRENCIES, form.invoice_currency])]
  const full: React.CSSProperties = { gridColumn: '1 / -1' }

  return (
    <FormPanel
      title={title}
      dateKeys={DATE_ORDER}
      saveState={saveState}
      failedText={failedText}
      onSave={onSave}
      onDiscard={onDiscard}
    >
      {({ id, dateValidity, dateError }) => (
        <>
          <div style={full}>
            <SelectField
              id={id('shipment')}
              label="Linked shipment"
              value={form.shipment_id}
              hint={shipmentsStatus === 'error' ? 'Could not load your shipments. You can still save without a link.' : undefined}
              onChange={e => {
                autoPickFor.current = e.target.value || null
                onChange(f => pickShipment(f, shipments.find(s => s.id === e.target.value) ?? null))
              }}
            >
              <option value="">No shipment</option>
              {/* A linked shipment missing from the list (deleted, or the load failed)
                  stays selected rather than silently becoming "No shipment". */}
              {missingLink && <option value={form.shipment_id}>Linked shipment (not in list)</option>}
              {shipments.map(s => (
                <option key={s.id} value={s.id}>
                  {shipmentOptionLabel(s)}
                </option>
              ))}
            </SelectField>
          </div>
          {loadInvoices && (
            <div style={full}>
              <SelectField
                id={id('invoice')}
                label="Linked invoice"
                value={form.invoice_id}
                hint={invoiceHint}
                disabled={invoiceOff}
                onChange={e => onChange(f => pickInvoice(f, invoiceOptions.find(o => o.id === e.target.value) ?? null))}
              >
                <option value="">No invoice chosen</option>
                {invoiceMissing && (
                  <option value={form.invoice_id}>
                    {invoices?.status === 'ready' ? 'Linked invoice (not in list)' : 'Linked invoice'}
                  </option>
                )}
                {invoiceOptions.map(o => (
                  <option key={o.id} value={o.id}>
                    {invoiceOptionLabel(o)}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
          {form.legacy_invoice_no && form.invoice_id === '' && (
            <div style={full}>
              <div style={{ fontSize: ds.fontSize.caption, fontWeight: 600, color: ds.colors.textMuted }}>
                Invoice no typed earlier
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: ds.spacing.sm }}>
                <Num>{form.legacy_invoice_no}</Num>
                <span style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{NOT_LINKED}</span>
              </div>
            </div>
          )}
          <SelectField
            id={id('document_type')}
            label="Document type"
            value={form.document_type}
            onChange={e => set('document_type', e.target.value as DocType)}
          >
            <option value="brc">BRC (Bank Realisation Certificate)</option>
            <option value="firc">FIRC (Foreign Inward Remittance Certificate)</option>
          </SelectField>
          <TextField id={id('document_no')} label="Document / BRC no" placeholder="Bank-issued reference number" {...text('document_no')} />
          <DateInput
            id={id('invoice_date')}
            label="Invoice date"
            value={form.invoice_date}
            error={dateError('invoice_date')}
            onValidityChange={dateValidity('invoice_date')}
            onChange={iso => set('invoice_date', iso)}
          />
          <TextField
            id={id('invoice_amount')}
            label="Invoice amount"
            type="number"
            step="0.01"
            placeholder="Optional"
            error={errors.invoice_amount}
            value={form.invoice_amount}
            onChange={e => {
              set('invoice_amount', e.target.value)
              onClearError('invoice_amount')
            }}
          />
          <SelectField
            id={id('invoice_currency')}
            label="Invoice currency"
            value={form.invoice_currency}
            onChange={e => set('invoice_currency', e.target.value)}
          >
            {/* A shipment's currency (for example INR) joins the list rather than showing as USD. */}
            {currencies.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </SelectField>
          <TextField
            id={id('realized_amount')}
            label="Realised amount (INR)"
            type="number"
            step="0.01"
            placeholder="Amount received in INR"
            value={form.realized_amount}
            onChange={e => set('realized_amount', e.target.value)}
          />
          <DateInput
            id={id('realization_date')}
            label="Realisation date"
            value={form.realization_date}
            error={dateError('realization_date')}
            onValidityChange={dateValidity('realization_date')}
            onChange={iso => set('realization_date', iso)}
          />
          <SelectField
            id={id('status')}
            label="Status"
            value={form.status}
            onChange={e => set('status', e.target.value as BRCStatus)}
          >
            <option value="pending">Pending</option>
            <option value="partial">Partial</option>
            <option value="realized">Fully realised</option>
          </SelectField>
          <TextField id={id('bank_name')} label="Bank name" placeholder="e.g. HDFC Bank, SBI" {...text('bank_name')} />
          <TextField id={id('ad_code')} label="AD code" placeholder="Authorized Dealer code" {...text('ad_code')} />
          <DateInput
            id={id('ad_extended')}
            label="AD bank extension: new due date"
            value={form.ad_extended_due_date}
            error={dateError('ad_extended')}
            onValidityChange={dateValidity('ad_extended')}
            onChange={iso => set('ad_extended_due_date', iso)}
          />
          <DateInput
            id={id('ad_confirmed')}
            label="Due date confirmed by AD bank"
            value={form.ad_confirmed_due_date}
            error={dateError('ad_confirmed')}
            onValidityChange={dateValidity('ad_confirmed')}
            onChange={iso => set('ad_confirmed_due_date', iso)}
          />
          <TextField id={id('notes')} label="Notes" placeholder="Optional notes…" {...text('notes')} />
        </>
      )}
    </FormPanel>
  )
}

const NO_COMPANY = 'Sign in and complete your company profile to track bank realisation.'
const LOAD_FAILED = "Couldn't load your BRC / FIRC records."
const DELETE_FAILED = 'Could not delete this record. It is still saved; try again.'
const EMPTY_TITLE = 'No BRC / FIRC records yet'
const EMPTY_BODY =
  'Add a record for each shipment your bank has certified. The tracker then shows what is still waiting to be realised.'

export function BRCFIRCView({
  status,
  records,
  shipments,
  shipmentsStatus,
  loadInvoices,
  asOf,
  onRetryLoad,
  onSave,
  onDelete,
  canDelete = true,
  rowNote,
}: BRCFIRCViewProps) {
  // One calendar day for the whole render: the badges, the stat strip and the
  // restricted check all measure from it, so they cannot disagree (WR-02). The
  // demo page passes its fixed day; otherwise it is the user's local day.
  const today = asOf ?? localToday()

  // Overdue is computed, never typed: a row saved as 'overdue' counts as pending.
  const rows = useMemo(
    () => records.map(r => (r.status === 'overdue' ? { ...r, status: normaliseStatus(r.status) } : r)),
    [records],
  )
  // Dates are worked out from the shipments only once they have loaded; a failed
  // or pending load never feeds a stale list into a deadline (WR-03).
  const shipmentsReady = shipmentsStatus === 'ready'
  const deadlines = useMemo(
    () => new Map(rows.map(r => [r.id, deadlineFor(r, shipmentsReady ? shipments : [], today)])),
    [rows, shipments, shipmentsReady, today],
  )

  // Form state. `formKey` changes on every open so the panel starts fresh.
  const [open, setOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const [form, setForm] = useState<BRCForm>(BLANK_FORM)
  const [editId, setEditId] = useState<string | null>(null)
  const [errors, setErrors] = useState<FormErrors>({})
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [failedText, setFailedText] = useState<string>()
  // One save in flight (EP-18): a ref, so a second click in the same tick is ignored too.
  const savingRef = useRef(false)
  // The control that opened the form, so closing it gives focus back (WR-09); the
  // wrapper around the header Add button is the fallback when that control is gone.
  const openerRef = useRef<HTMLElement | null>(null)
  const addRef = useRef<HTMLSpanElement>(null)
  const wasOpenRef = useRef(false)

  // Delete state (UI-SPEC E9). One delete in flight, same reason.
  const [pendingDelete, setPendingDelete] = useState<BRCRecord | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const deletingRef = useRef(false)

  const openForm = (next: BRCForm, id: string | null, trigger: HTMLElement | null = null) => {
    if (savingRef.current) return
    const active = document.activeElement
    openerRef.current = trigger ?? (active instanceof HTMLElement && active !== document.body ? active : null)
    setForm(next)
    setEditId(id)
    setErrors({})
    setSaveState('idle')
    setFormKey(k => k + 1)
    setOpen(true)
  }
  const openAdd = (trigger: HTMLElement | null = null) => openForm(BLANK_FORM, null, trigger)
  const openEdit = (r: BRCRecord, trigger: HTMLElement | null = null) => openForm(formFromRecord(r), r.id, trigger)

  // When the form closes (saved, discarded, Escape, or its record deleted) focus
  // goes back to the control that opened it, or to Add when that control is gone.
  useEffect(() => {
    if (wasOpenRef.current && !open) {
      const opener = openerRef.current
      const target = opener && opener.isConnected ? opener : addRef.current?.querySelector('button')
      target?.focus()
      openerRef.current = null
    }
    wasOpenRef.current = open
  }, [open])
  const discard = () => {
    if (savingRef.current) return
    setOpen(false)
    setEditId(null)
    setErrors({})
    setSaveState('idle')
  }

  const save = async () => {
    if (savingRef.current) return
    const found = validateForm(form)
    setErrors(found)
    if (found.invoice_amount) return
    savingRef.current = true
    setDeleteError(null)
    setSaveState('saving')
    setFailedText(undefined)
    let ok: boolean | string = false
    try {
      ok = await onSave(toRecordInput(form), editId)
    } catch (error) {
      console.error('Saving the BRC / FIRC record failed:', error)
      ok = false
    }
    savingRef.current = false
    if (ok === true) {
      setOpen(false)
      setForm(BLANK_FORM)
      setEditId(null)
      setSaveState('idle')
    } else {
      // The form stays open with every typed value; Retry saving repeats the same input.
      setFailedText(ok || undefined)
      setSaveState('failed')
    }
  }

  const confirmDelete = async () => {
    if (!pendingDelete || deletingRef.current) return
    deletingRef.current = true
    setDeleting(true)
    setDeleteError(null)
    let ok = false
    try {
      ok = await onDelete(pendingDelete.id)
    } catch (error) {
      console.error('Deleting the BRC / FIRC record failed:', error)
      ok = false
    }
    deletingRef.current = false
    setDeleting(false)
    setPendingDelete(null)
    if (!ok) {
      setDeleteError(DELETE_FAILED)
      return
    }
    // The record open in the form is gone: close the form (IN-11), and send focus
    // to Add, since the control that opened it no longer exists (WR-09).
    if (editId !== null && editId === pendingDelete.id) {
      openerRef.current = null
      setOpen(false)
      setForm(BLANK_FORM)
      setEditId(null)
      setErrors({})
      setSaveState('idle')
    }
  }

  const loading = status === 'loading'
  const stats: StatItem[] = brcStats(
    rows,
    shipments,
    { loading, shipmentsLoading: !shipmentsReady },
    today,
  ).map(s => ({ label: s.label, values: s.values, waiting: s.waiting, sub: subNode(s.sub) }))

  const restricted = shipmentsReady && rows.some(r => deadlines.get(r.id)?.state.status === 'advance_or_lc_only')

  const rowActions = (r: BRCRecord): ReactNode => (
    <>
      <Button
        variant="ghost"
        size="sm"
        write
        aria-label={`Edit ${recordLabel(r) ?? 'record'}`}
        onClick={e => openEdit(r, e.currentTarget)}
      >
        Edit
      </Button>
      {canDelete && (
        <Button
          variant="ghost"
          size="sm"
          write
          aria-label={`Delete ${recordLabel(r) ?? 'record'}`}
          onClick={() => setPendingDelete(r)}
        >
          Delete
        </Button>
      )}
    </>
  )

  const columns: DataColumn<BRCRecord>[] = [
    { key: 'type', header: 'Type', render: r => <>{typeChip(r)}{rowNote?.(r.id)}</> },
    {
      key: 'invoice_no',
      header: 'Invoice no',
      nowrap: true,
      render: r => {
        const label = recordLabel(r)
        if (!label) return null
        // An invoice no typed before invoices could be picked stays as it was, marked Not linked.
        const typedOnly = !r.invoice_id && !r.invoice && !!r.invoice_no
        return (
          <>
            <span className="ds-id" title={label} style={{ maxWidth: '120px' }}>
              {label}
            </span>
            {typedOnly && <div style={CAPTION}>{NOT_LINKED}</div>}
          </>
        )
      },
    },
    { key: 'invoice_date', header: 'Invoice date', nowrap: true, render: r => <DateText value={r.invoice_date} /> },
    {
      key: 'invoice_amount',
      header: 'Invoice amount',
      align: 'right',
      nowrap: true,
      render: invoicedAmount,
    },
    {
      key: 'realise_by',
      header: 'Realise by',
      minWidth: '110px',
      render: r => realiseBy(deadlines.get(r.id), shipmentsStatus),
    },
    { key: 'bank', header: 'Bank / AD code', render: bankAndCode },
    { key: 'realised', header: 'Realised amount', align: 'right', nowrap: true, render: realisedAmount },
    { key: 'status', header: 'Status', nowrap: true, render: statusBadge },
    { key: 'actions', header: 'Actions', nowrap: true, stickyEnd: true, render: rowActions },
  ]

  const card: CardSpec<BRCRecord> = {
    title: r => recordLabel(r) ?? NO_VALUE,
    titleText: r => recordLabel(r) ?? '',
    status: statusBadge,
    lines: [
      { label: 'Type', render: typeChip },
      { label: 'Invoice date', render: r => <DateText value={r.invoice_date} /> },
      { label: 'Invoice amount', render: invoicedAmount },
      { label: 'Realise by', render: r => realiseBy(deadlines.get(r.id), shipmentsStatus) },
      { label: 'Realised amount', render: realisedAmount },
      { label: 'Bank / AD code', render: bankAndCode },
    ],
    actions: r => <>{rowActions(r)}{rowNote?.(r.id)}</>,
  }

  const addAction = (
    <span ref={addRef} style={{ display: 'contents' }}>
      <Button variant="primary" write leftIcon={<DsIcon icon={Plus} size={16} />} onClick={e => openAdd(e.currentTarget)}>
        {ADD_LABEL}
      </Button>
    </span>
  )

  const formPanel = open && (
    <BRCFormPanel
      key={formKey}
      title={editId ? 'Edit BRC / FIRC record' : 'Add BRC / FIRC record'}
      form={form}
      errors={errors}
      shipments={shipments}
      shipmentsStatus={shipmentsStatus}
      loadInvoices={loadInvoices}
      saveState={saveState}
      failedText={failedText}
      onChange={setForm}
      onClearError={key => setErrors(e => ({ ...e, [key]: undefined }))}
      onSave={save}
      onDiscard={discard}
    />
  )

  // The FEMA note is regulatory wording: only its look changed (HR-9, HR-10).
  const note = (
    <div style={{ marginTop: ds.spacing.md }}>
      <Banner kind="info" text={restricted ? `${REALISATION_NOTE} ${RESTRICTED_NOTE}` : REALISATION_NOTE} />
    </div>
  )

  // No company: nothing to load, so only the header and the sign-in note.
  if (status === 'no-company') {
    return (
      <PageShell>
        <PageHeader title={TITLE} subtitle={DESCRIPTION} />
        <Banner kind="info" text={NO_COMPANY} />
      </PageShell>
    )
  }

  // A failed load shows the error and Retry, never an empty state or zeros (E1, E2).
  if (status === 'error') {
    return (
      <PageShell>
        <PageHeader title={TITLE} subtitle={DESCRIPTION} action={addAction} />
        <Banner kind="error" text={LOAD_FAILED} onRetry={onRetryLoad} retryLabel="Retry loading" />
        {formPanel}
      </PageShell>
    )
  }

  return (
    <PageShell>
      <PageHeader title={TITLE} subtitle={DESCRIPTION} action={addAction} />
      {deleteError && <Banner kind="error" text={deleteError} />}
      <div style={{ marginBottom: ds.spacing.lg }}>
        <StatStrip stats={stats} label="BRC / FIRC totals" />
      </div>
      {formPanel}
      {loading ? (
        <StateLoading />
      ) : rows.length === 0 ? (
        <EmptyState
          title={EMPTY_TITLE}
          description={EMPTY_BODY}
          actionLabel={ADD_LABEL}
          actionVariant="secondary"
          actionWrite
          onAction={() => openAdd()}
        />
      ) : (
        <>
          {shipmentsStatus === 'error' && <Banner kind="warn" text={SHIPMENTS_FAILED} />}
          <DataTable
            label="BRC / FIRC records"
            columns={columns}
            rows={rows}
            rowKey={r => r.id}
            card={card}
          />
        </>
      )}
      {note}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this record?"
        body={`This removes ${pendingDelete ? (recordLabel(pendingDelete) ?? 'this record') : 'this record'} from your BRC / FIRC list. It can't be undone.`}
        confirmLabel="Delete record"
        keepLabel="Keep record"
        pending={deleting}
        onConfirm={confirmDelete}
        onKeep={() => setPendingDelete(null)}
      />
    </PageShell>
  )
}
