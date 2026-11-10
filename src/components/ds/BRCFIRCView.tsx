import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Plus } from 'lucide-react'
import { ds } from '@theme/ds'
import { BASIS_SOURCE_LABEL, type RealisationDue } from '@/lib/brc'
import { formatDate } from '@/lib/date'
import { NBSP, NO_VALUE, PENDING } from '@/lib/glyphs'
import { useMobile } from '@/hooks/useMobile'
import { PAGE_TITLES } from '@/components/page-titles'
import { Badge } from './Badge'
import { Banner, type SaveState } from './Banner'
import { Button } from './Button'
import { DataChip } from './Chip'
import { DataTable, type CardSpec, type DataColumn } from './DataTable'
import { ConfirmDialog, Dialog } from './Dialog'
import { DateInput } from './DateInput'
import { EmptyState } from './EmptyState'
import { SelectField, TextField } from './Field'
import { DsIcon } from './icons'
import { DateText, Money, Num } from './Num'
import { PageHeader } from './PageHeader'
import { PageShell } from './PageShell'
import { SaveStatus } from './SaveStatus'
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
  normaliseStatus,
  pickShipment,
  recordLabel,
  shipmentOptionLabel,
  toRecordInput,
  validateForm,
  type BRCForm,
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
  /** The day deadlines are measured from; today when absent. */
  asOf?: string
  onRetryLoad: () => void
  onSave: (input: BRCRecordInput, editId: string | null) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
}

const TITLE = PAGE_TITLES['brc-firc']
const DESCRIPTION = 'Record each BRC or FIRC and see what is still waiting to be realised.'
const SHIPMENTS_FAILED =
  "Couldn't load your shipments. Realise by dates below are worked out from invoice dates and show no status until shipments load."
const ADD_LABEL = 'Add BRC / FIRC record'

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

const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'JPY', 'AUD', 'SGD']

// The date fields of the form, in form order. The key is also the suffix of the field's id.
type DateKey = 'invoice_date' | 'realization_date' | 'ad_extended' | 'ad_confirmed'
const DATE_ORDER: DateKey[] = ['invoice_date', 'realization_date', 'ad_extended', 'ad_confirmed']
const DATE_FORMAT_ERROR = 'Enter a date as dd/mm/yyyy.'

interface FormPanelProps {
  title: string
  form: BRCForm
  errors: FormErrors
  shipments: BRCShipment[]
  shipmentsStatus: BRCFIRCViewProps['shipmentsStatus']
  saveState: SaveState
  onChange: (next: BRCForm | ((f: BRCForm) => BRCForm)) => void
  onClearError: (key: keyof FormErrors) => void
  onSave: () => void
  onDiscard: () => void
}

/**
 * The Add / Edit form (UI-SPEC E3): an inline bordered panel above the table,
 * and at 640px and under the same fields and footer inside the ds Dialog, a
 * full-height sheet (its look lives in ds.css under .ds-dialog, so no width or
 * padding is set inline). Mounted with a new key each time it opens, so every
 * field starts from the values it was opened with.
 */
function FormPanel({
  title, form, errors, shipments, shipmentsStatus, saveState, onChange, onClearError, onSave, onDiscard,
}: FormPanelProps) {
  const uid = useId()
  const titleId = `${uid}-title`
  const id = (name: string) => `${uid}-${name}`
  const phone = useMobile(641)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const saving = saveState === 'saving'

  // Date fields that hold text which is not a date, reported by each DateInput.
  // A DateInput only ever hands over an ISO date or '', so a half-typed or
  // impossible date would otherwise be dropped silently on save (WR-04, T-02.1-16).
  // The ref is read at save time; `flagged` is what shows the error under a field.
  const unparsedRef = useRef(new Set<DateKey>())
  const [flagged, setFlagged] = useState<ReadonlySet<DateKey>>(() => new Set())
  const dateValidity = (key: DateKey) => (hasUnparsedText: boolean) => {
    if (hasUnparsedText) {
      unparsedRef.current.add(key)
      return
    }
    unparsedRef.current.delete(key)
    setFlagged(prev => {
      if (!prev.has(key)) return prev
      const next = new Set(prev)
      next.delete(key)
      return next
    })
  }
  const dateError = (key: DateKey) => (flagged.has(key) ? DATE_FORMAT_ERROR : undefined)

  // Save is refused while any date field holds unparsed text: every such field
  // shows its error and focus moves to the first one in form order. Nothing is written.
  const trySave = () => {
    const bad = DATE_ORDER.filter(key => unparsedRef.current.has(key))
    if (bad.length > 0) {
      setFlagged(new Set(bad))
      document.getElementById(id(bad[0]))?.focus()
      return
    }
    onSave()
  }

  // Move focus to the panel's heading when it opens, so a keyboard or screen
  // reader user lands on the form they asked for.
  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  const set = <K extends keyof BRCForm>(key: K, value: BRCForm[K]) =>
    onChange(f => ({ ...f, [key]: value }))

  const text = (key: 'document_no' | 'invoice_no' | 'bank_name' | 'ad_code' | 'notes') => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
  })

  const missingLink = form.shipment_id !== '' && !shipments.some(s => s.id === form.shipment_id)
  const currencies = [...new Set([...CURRENCIES, form.invoice_currency])]
  const full: React.CSSProperties = { gridColumn: '1 / -1' }

  const fields = (
      <fieldset disabled={saving} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <div
          data-part="fields"
          data-columns={phone ? '1' : '2'}
          style={{
            display: 'grid',
            gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
            gap: ds.spacing.md,
          }}
        >
          <div style={full}>
            <SelectField
              id={id('shipment')}
              label="Linked shipment"
              value={form.shipment_id}
              hint={shipmentsStatus === 'error' ? 'Could not load your shipments. You can still save without a link.' : undefined}
              onChange={e => onChange(f => pickShipment(f, shipments.find(s => s.id === e.target.value) ?? null))}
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
          <TextField id={id('invoice_no')} label="Invoice no" placeholder="Your export invoice number" {...text('invoice_no')} />
          <DateInput
            id={id('invoice_date')}
            label="Invoice date"
            required
            value={form.invoice_date}
            error={errors.invoice_date ?? dateError('invoice_date')}
            onValidityChange={dateValidity('invoice_date')}
            onChange={iso => {
              set('invoice_date', iso)
              onClearError('invoice_date')
            }}
          />
          <TextField
            id={id('invoice_amount')}
            label="Invoice amount"
            type="number"
            step="0.01"
            required
            placeholder="0.00"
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
        </div>
      </fieldset>
  )

  const footer = (
    <>
      <span style={{ marginRight: 'auto' }}>
        <SaveStatus state={saveState} onRetry={trySave} />
      </span>
      <Button variant="ghost" disabled={saving} onClick={onDiscard}>
        Discard changes
      </Button>
      <Button variant="primary" write loading={saving} onClick={trySave}>
        Save record
      </Button>
    </>
  )

  // At 640px and under the form is a modal sheet: a real dialog with a focus trap,
  // Escape to close and a sticky footer, so the page behind is not tabbable (WR-12).
  if (phone) {
    return (
      <Dialog open title={title} onClose={onDiscard} closeDisabled={saving} footer={footer}>
        {fields}
      </Dialog>
    )
  }

  return (
    <section className="ds-form-panel" aria-labelledby={titleId}>
      <h2
        id={titleId}
        ref={titleRef}
        tabIndex={-1}
        style={{
          margin: `0 0 ${ds.spacing.md}`,
          fontFamily: ds.fontFamily.ui,
          fontSize: ds.fontSize.heading,
          fontWeight: ds.fontWeight.strong,
          lineHeight: ds.lineHeight.tight,
          color: ds.colors.text,
          outline: 'none',
        }}
      >
        {title}
      </h2>
      {fields}
      <div className="ds-form-panel__footer">{footer}</div>
    </section>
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
  asOf,
  onRetryLoad,
  onSave,
  onDelete,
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
    if (found.invoice_date || found.invoice_amount) return
    savingRef.current = true
    setDeleteError(null)
    setSaveState('saving')
    let ok = false
    try {
      ok = await onSave(toRecordInput(form), editId)
    } catch (error) {
      console.error('Saving the BRC / FIRC record failed:', error)
      ok = false
    }
    savingRef.current = false
    if (ok) {
      setOpen(false)
      setForm(BLANK_FORM)
      setEditId(null)
      setSaveState('idle')
    } else {
      // The form stays open with every typed value; Retry saving repeats the same input.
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
      <Button
        variant="ghost"
        size="sm"
        write
        aria-label={`Delete ${recordLabel(r) ?? 'record'}`}
        onClick={() => setPendingDelete(r)}
      >
        Delete
      </Button>
    </>
  )

  const columns: DataColumn<BRCRecord>[] = [
    { key: 'type', header: 'Type', render: typeChip },
    {
      key: 'invoice_no',
      header: 'Invoice no',
      nowrap: true,
      render: r => {
        const label = recordLabel(r)
        return label ? (
          <span className="ds-id" title={label} style={{ maxWidth: '120px' }}>
            {label}
          </span>
        ) : null
      },
    },
    { key: 'invoice_date', header: 'Invoice date', nowrap: true, render: r => <DateText value={r.invoice_date} /> },
    {
      key: 'invoice_amount',
      header: 'Invoice amount',
      align: 'right',
      nowrap: true,
      render: r => <Money amount={r.invoice_amount} currency={r.invoice_currency} />,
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
      { label: 'Invoice amount', render: r => <Money amount={r.invoice_amount} currency={r.invoice_currency} /> },
      { label: 'Realise by', render: r => realiseBy(deadlines.get(r.id), shipmentsStatus) },
      { label: 'Realised amount', render: realisedAmount },
      { label: 'Bank / AD code', render: bankAndCode },
    ],
    actions: rowActions,
  }

  const addAction = (
    <span ref={addRef} style={{ display: 'contents' }}>
      <Button variant="primary" write leftIcon={<DsIcon icon={Plus} size={16} />} onClick={e => openAdd(e.currentTarget)}>
        {ADD_LABEL}
      </Button>
    </span>
  )

  const formPanel = open && (
    <FormPanel
      key={formKey}
      title={editId ? 'Edit BRC / FIRC record' : 'Add BRC / FIRC record'}
      form={form}
      errors={errors}
      shipments={shipments}
      shipmentsStatus={shipmentsStatus}
      saveState={saveState}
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
