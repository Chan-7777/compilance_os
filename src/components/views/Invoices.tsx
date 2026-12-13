// ============================================================================
// Invoices — multi-line Commercial Invoice, Proforma Invoice and Packing List
//
// Drafts are edited here; issuing freezes the row (the database enforces it,
// see invoices_guard()). Printing always re-reads the saved row, so what
// prints is the snapshot, never the form or the live company profile.
// ============================================================================

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { ArrowLeft, Plus } from 'lucide-react'
import { BuyerOffer } from './BuyerOffer'
import { findMasterBuyer } from '@/lib/buyer-match'
import { useFocusReturn } from '@/hooks/useFocusReturn'
import { useMobile } from '@/hooks/useMobile'
import { useRun, type RunResult } from '@/hooks/useRun'
import { PAGE_TITLES } from '@/components/page-titles'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Banner, type BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DataTable, type CardSpec, type DataColumn } from '@/components/ds/DataTable'
import { DateInput } from '@/components/ds/DateInput'
import { ConfirmDialog, PromptDialog } from '@/components/ds/Dialog'
import { EmptyState } from '@/components/ds/EmptyState'
import { SelectField, TextAreaField, TextField } from '@/components/ds/Field'
import { DsIcon } from '@/components/ds/icons'
import { DateText } from '@/components/ds/Num'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { StateLoading } from '@/components/ds/Skeleton'
import { invoiceStatusTone } from '@/components/ds/status-tone'
import { useDateGuard } from '@/components/ds/useDateGuard'
import { formatDate, localToday } from '@/lib/date'
import {
  listInvoices, fetchInvoiceDocument, saveInvoiceDraft, issueInvoice, cancelInvoice, deleteInvoiceDraft,
  linkInvoiceToShipment, listShipmentOptions, type ShipmentOption,
  type InvoiceHeaderInput, type InvoiceLineInput, type InvoiceListItem,
} from '@/lib/invoices'
import { printCommercialInvoice, printPackingList, printProformaInvoice, type InvoiceDocument } from '@/lib/invoice-documents'
import {
  NO_MASTERS, applyBank, applyBuyer, applyConsignee, applyDefaults, applyProduct, applySignatory, loadMasters,
  type Masters,
} from '@/lib/masters'
import type { CompanyProfile } from '@/types'
import { useWriteLock } from '@/components/ds/read-only-context'

export interface InvoicesProps {
  companyProfile: CompanyProfile
  companyId: string | null
  /** From /invoices?shipment=ID: a new draft is for this shipment. */
  startShipmentId?: string | null
}

const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP']
const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'JPY', 'AUD', 'CAD', 'SGD', 'CHF', 'INR']

// Up to `cols` columns, dropping one whenever a field would get narrower than
// 170px. It sizes from the space the form actually has (the sidebar takes
// 228px on a tablet), so no viewport breakpoint can be wrong for it. At 640px and
// under the editor is one column.
const fluidGrid = (cols: number, phone: boolean): CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: phone
    ? 'minmax(0, 1fr)'
    : `repeat(auto-fill, minmax(max(170px, calc((100% - ${cols - 1} * ${ds.spacing.md}) / ${cols})), 1fr))`,
  gap: ds.spacing.md,
})
// Takes the whole row at any column count (a span of 2 in a 1-column grid
// would add a column and overflow).
const FULL_ROW = '1 / -1'

function blankHeader(profile: CompanyProfile): InvoiceHeaderInput {
  // Prefilled from the profile once, when the draft is started. From then on
  // the invoice holds its own copy; editing the profile doesn't change it.
  const address = [profile.address, [profile.city, profile.state].filter(Boolean).join(', '), profile.pin]
    .filter(Boolean).join('\n')
  return {
    kind: 'commercial', invoiceNumber: '', invoiceDate: localToday(), irn: '',
    exporterName: profile.name ?? '', exporterAddress: address, exporterGstin: profile.gstin ?? '',
    exporterIec: profile.iec ?? '', exporterStateCode: profile.stateCode ?? '',
    exporterBankName: '', exporterBankBranch: '', exporterBankAccount: '', exporterBankIfsc: '',
    exporterBankSwift: '', exporterBankAdCode: '',
    buyerName: '', buyerAddress: '', buyerCountry: '', buyerTaxId: '',
    consigneeName: '', consigneeAddress: '', consigneeCountry: '',
    incoterm: 'FOB', incotermPlace: '', portOfLoading: profile.portOfLoading ?? '', portOfDischarge: '',
    destinationCountry: '', originCountry: 'India', paymentTerms: '',
    currency: 'USD', fxRateInr: '', fxRateDate: '', freightAmount: '', insuranceAmount: '',
    signatoryName: '', signatoryDesignation: '',
  }
}

// Incoterms whose value includes freight, and those that also include insurance.
const FREIGHT_TERMS = new Set(['CFR', 'CPT', 'CIF', 'CIP'])
const INSURANCE_TERMS = new Set(['CIF', 'CIP'])

const LINE_LABELS: Record<keyof InvoiceLineInput, string> = {
  description: 'description', hsCode: 'HS code', quantity: 'quantity', uom: 'unit', unitPrice: 'unit price',
  marks: 'marks and numbers', packageCount: 'packages', packageKind: 'package kind',
  netWeightKg: 'net weight kg', grossWeightKg: 'gross weight kg',
}

// The line fields that hold numbers: right-aligned, in the number face (DS-02).
const NUMERIC_LINE_KEYS: ReadonlySet<keyof InvoiceLineInput> = new Set<keyof InvoiceLineInput>([
  'hsCode', 'quantity', 'unitPrice', 'packageCount', 'netWeightKg', 'grossWeightKg',
])
const lineName = (i: number, key: keyof InvoiceLineInput) => `Line ${i + 1} ${LINE_LABELS[key]}`

const blankLine = (): InvoiceLineInput => ({
  description: '', hsCode: '', quantity: '', uom: '', unitPrice: '',
  marks: '', packageCount: '', packageKind: '', netWeightKg: '', grossWeightKg: '',
})

const s = (v: string | number | null) => (v === null ? '' : String(v))

function formFromDocument(doc: InvoiceDocument): { header: InvoiceHeaderInput; lines: InvoiceLineInput[] } {
  const i = doc.invoice
  return {
    header: {
      kind: i.kind, invoiceNumber: s(i.invoiceNumber), invoiceDate: s(i.invoiceDate), irn: s(i.irn),
      exporterName: s(i.exporterName), exporterAddress: s(i.exporterAddress), exporterGstin: s(i.exporterGstin),
      exporterIec: s(i.exporterIec), exporterStateCode: s(i.exporterStateCode),
      exporterBankName: s(i.exporterBankName), exporterBankBranch: s(i.exporterBankBranch),
      exporterBankAccount: s(i.exporterBankAccount), exporterBankIfsc: s(i.exporterBankIfsc),
      exporterBankSwift: s(i.exporterBankSwift), exporterBankAdCode: s(i.exporterBankAdCode),
      buyerName: s(i.buyerName), buyerAddress: s(i.buyerAddress), buyerCountry: s(i.buyerCountry), buyerTaxId: s(i.buyerTaxId),
      consigneeName: s(i.consigneeName), consigneeAddress: s(i.consigneeAddress), consigneeCountry: s(i.consigneeCountry),
      incoterm: s(i.incoterm) || 'FOB', incotermPlace: s(i.incotermPlace), portOfLoading: s(i.portOfLoading),
      portOfDischarge: s(i.portOfDischarge), destinationCountry: s(i.destinationCountry), originCountry: s(i.originCountry),
      paymentTerms: s(i.paymentTerms), currency: i.currency, fxRateInr: s(i.fxRateInr), fxRateDate: s(i.fxRateDate),
      freightAmount: s(i.freightAmount), insuranceAmount: s(i.insuranceAmount),
      signatoryName: s(i.signatoryName), signatoryDesignation: s(i.signatoryDesignation),
    },
    lines: doc.lines.map(l => ({
      description: l.description, hsCode: l.hsCode, quantity: s(l.quantity), uom: l.uom, unitPrice: s(l.unitPrice),
      marks: s(l.marks), packageCount: s(l.packageCount), packageKind: s(l.packageKind),
      netWeightKg: s(l.netWeightKg), grossWeightKg: s(l.grossWeightKg),
    })),
  }
}

async function printSaved(id: string, which: 'invoice' | 'packing') {
  const doc = await fetchInvoiceDocument(id)
  if (which === 'packing') printPackingList(doc)
  else if (doc.invoice.kind === 'proforma') printProformaInvoice(doc)
  else printCommercialInvoice(doc)
}

const TITLE = PAGE_TITLES.invoices
const SUBTITLE = 'Multi-line commercial and proforma invoices with a matching packing list.'
// The owner's wording, unedited: the second and third sentences of the old page text.
const NUMBERING_NOTE =
  'Use your own invoice number (the one that goes on GSTR-1 and the shipping bill); ComplianceOS never generates one. Issued invoices are frozen.'
const NO_COMPANY = 'Sign in to create invoices.'
const ADD_LABEL = 'New invoice'
const EMPTY_TITLE = 'No invoices yet'
const EMPTY_BODY = 'Create a commercial or proforma invoice with a matching packing list, then link it to a shipment.'
const STATUS_LABEL: Record<InvoiceListItem['status'], string> = { draft: 'Draft', issued: 'Issued', cancelled: 'Cancelled' }

const UNNUMBERED_DRAFT = 'this unnumbered draft'

/** How a row action and a dialog name an invoice. */
const nameOf = (inv: InvoiceListItem) => inv.invoiceNumber ?? UNNUMBERED_DRAFT

/** How the Edit and Delete labels and the delete dialog name a draft. */
const draftName = (inv: InvoiceListItem) => (inv.invoiceNumber ? `draft ${inv.invoiceNumber}` : UNNUMBERED_DRAFT)

/**
 * "Fill from master" dropdown. It copies values into the draft and resets, so
 * it never shows a selection: the draft holds values, not a link to a master.
 */
function MasterPick<T extends { id: string }>({ id, label, items, text, onPick }: {
  id: string; label: string; items: T[]; text: (item: T) => string; onPick: (item: T) => void
}) {
  if (items.length === 0) return null
  return (
    <SelectField id={id} label={label} value="" onChange={e => {
      const item = items.find(x => x.id === e.target.value)
      if (item) onPick(item)
    }}>
      <option value="">Choose from Masters…</option>
      {items.map(item => <option key={item.id} value={item.id}>{text(item)}</option>)}
    </SelectField>
  )
}

type Draft = { id: string | null; header: InvoiceHeaderInput; lines: InvoiceLineInput[]; shipmentId?: string }

/** The buyer as last saved on an invoice: the subject of the Masters offer. */
type SavedBuyer = { name: string; country: string }

/** A name already saved exactly as a master has nothing left to offer. */
const isMasterName = (masters: Masters, name: string) => masters.buyers.some(b => b.name === name.trim())

// The editor's two date fields, in form order: the first unparsed one takes focus when a save is refused.
const DATE_KEYS = ['invoiceDate', 'fxRateDate'] as const

/** A field group: an h3 title (Body size, weight 600, sentence case) with a divider rule above it. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h3 style={{
        margin: `${ds.spacing.lg} 0 ${ds.spacing.md}`, paddingTop: ds.spacing.md, borderTop: `1px solid ${ds.colors.divider}`,
        fontFamily: ds.fontFamily.ui, fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.strong,
        lineHeight: ds.lineHeight.tight, color: ds.colors.text,
      }}>
        {title}
      </h3>
      {children}
    </>
  )
}

/** The header grid: up to `cols` columns by the fluid 170px rule, one column at 640px and under. */
function Grid({ cols, phone, style, children }: { cols: number; phone: boolean; style?: CSSProperties; children: ReactNode }) {
  return (
    <div data-part="grid" data-columns={phone ? '1' : 'fluid'} style={{ ...fluidGrid(cols, phone), ...style }}>
      {children}
    </div>
  )
}

/** A note that spans the whole grid row; the Banner's own bottom margin is taken back so the grid gap alone spaces it. */
function NoteRow({ children }: { children: ReactNode }) {
  return <div style={{ gridColumn: FULL_ROW, marginBottom: `calc(-1 * ${ds.spacing.md})` }}>{children}</div>
}

interface InvoiceEditorProps {
  editing: Draft
  setEditing: Dispatch<SetStateAction<Draft | null>>
  companyId: string
  companyProfile: CompanyProfile
  masters: Masters
  fxNote: string | null
  setFxNote: (note: string | null) => void
  linesAsCards: boolean
  busy: boolean
  message: BannerMessage | null
  run: (fn: () => Promise<void>, okText?: string) => Promise<RunResult>
  refresh: () => Promise<void>
  savedBuyer: SavedBuyer | null
  onSavedBuyer: (buyer: SavedBuyer) => void
  onBuyerAdded: (buyer: Masters['buyers'][number]) => void
}

/**
 * The draft editor: one bordered panel under the page header (not FormPanel, whose class becomes
 * a fixed full-screen sheet at 640px and would cover the header). A component of its own so its
 * hooks run on every render; the draft state itself stays in Invoices, which owns the list.
 */
function InvoiceEditor({
  editing, setEditing, companyId, companyProfile, masters, fxNote, setFxNote, linesAsCards, busy, message, run, refresh,
  savedBuyer, onSavedBuyer, onBuyerAdded,
}: InvoiceEditorProps) {
  const writeLocked = useWriteLock()
  const uid = useId()
  const id = (name: string) => `${uid}-${name}`
  const phone = useMobile(641)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const h = editing.header
  // The half-typed-date guard shared with FormPanel. The date fields are the same elements at every
  // width (only the grid style changes), so no layout is passed.
  const { dateValidity, dateError, guard } = useDateGuard({ dateKeys: DATE_KEYS, idOf: id })

  // Land on the heading when the editor opens, as FormPanel does.
  useEffect(() => { titleRef.current?.focus() }, [])

  const setH = (patch: Partial<InvoiceHeaderInput>) => setEditing(e => e && { ...e, header: { ...e.header, ...patch } })
  const setLine = (i: number, patch: Partial<InvoiceLineInput>) =>
    setEditing(e => e && { ...e, lines: e.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  const text = (label: string, key: keyof InvoiceHeaderInput, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <TextField id={id(key)} label={label} value={h[key]} onChange={e => setH({ [key]: e.target.value })} {...props} />
  )
  const area = (label: string, key: keyof InvoiceHeaderInput) => (
    <TextAreaField id={id(key)} label={label} rows={3} style={{ resize: 'vertical' }} value={h[key]} onChange={e => setH({ [key]: e.target.value })} />
  )
  const save = async () => {
    const savedId = await saveInvoiceDraft(companyId, editing.id, h, editing.lines, companyProfile.gstin)
    setEditing(e => e && { ...e, id: savedId })
    onSavedBuyer({ name: h.buyerName.trim(), country: h.buyerCountry })
    // A draft started for a shipment is linked to it once, when it is first saved.
    if (!editing.id && editing.shipmentId) await linkInvoiceToShipment(savedId, editing.shipmentId)
    await refresh()
    return savedId
  }
  const removeLine = (i: number) => setEditing(e => e && { ...e, lines: e.lines.filter((_, j) => j !== i) })

  // The same ghost text button in both line layouts; the last line cannot be removed.
  const removeButton = (i: number) => (
    <Button variant="ghost" size="sm" write aria-label={`Remove line ${i + 1}`} disabled={editing.lines.length === 1} onClick={() => removeLine(i)}>
      Remove
    </Button>
  )

  const kindLabel = h.kind === 'proforma' ? 'Proforma invoice' : 'Commercial invoice'

  // Issue is asked in a ds dialog, so nothing is saved or issued until the user confirms. The
  // dialog closes unless run() skipped the action; a failure leaves the editor and its Banner.
  const [issuing, setIssuing] = useState(false)
  const confirmIssue = async () => {
    const result = await run(async () => {
      const savedId = await save()
      await issueInvoice(savedId)
      setEditing(null)
      await refresh()
    }, 'Invoice issued')
    if (result !== 'skipped') setIssuing(false)
  }

  return (
    <section
      aria-labelledby={id('title')}
      style={{
        border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, background: ds.colors.surface,
        padding: phone ? ds.spacing.md : ds.spacing.lg, fontFamily: ds.fontFamily.ui, color: ds.colors.text,
      }}
    >
      <h2
        id={id('title')}
        ref={titleRef}
        tabIndex={-1}
        style={{
          margin: `0 0 ${ds.spacing.md}`, fontFamily: ds.fontFamily.ui, fontSize: ds.fontSize.heading,
          fontWeight: ds.fontWeight.strong, lineHeight: ds.lineHeight.tight, color: ds.colors.text, outline: 'none',
        }}
      >
        {editing.id ? 'Edit draft' : 'New draft'} - {kindLabel}
      </h2>

      <Grid cols={4} phone={phone}>
        <SelectField id={id('kind')} label="Document" value={h.kind} onChange={e => setH({ kind: e.target.value as InvoiceHeaderInput['kind'] })}>
          <option value="commercial">Commercial invoice</option>
          <option value="proforma">Proforma invoice</option>
        </SelectField>
        {text('Invoice number (your own series)', 'invoiceNumber', { maxLength: 16, placeholder: 'e.g. EXP/26-27/014' })}
        <DateInput id={id('invoiceDate')} label="Invoice date" value={h.invoiceDate} onChange={iso => setH({ invoiceDate: iso })}
          error={dateError('invoiceDate')} onValidityChange={dateValidity('invoiceDate')} />
        {text('IRN (if e-invoiced)', 'irn', { placeholder: '64-character hash from the IRP' })}
      </Grid>

      <Group title="Exporter (copied onto this invoice)">
        <Grid cols={3} phone={phone}>
          {text('Name', 'exporterName')}
          {text('IEC', 'exporterIec')}
          {text('GSTIN', 'exporterGstin')}
        </Grid>
        <Grid cols={3} phone={phone} style={{ marginTop: ds.spacing.md }}>
          <div style={{ gridColumn: FULL_ROW }}>{area('Address', 'exporterAddress')}</div>
          {text('State code', 'exporterStateCode')}
        </Grid>
      </Group>

      <Group title="Bank for payment">
        <Grid cols={3} phone={phone}>
          {masters.banks.length > 0 && (
            <div style={{ gridColumn: FULL_ROW }}>
              <MasterPick id={id('pick-bank')} label="Fill bank" items={masters.banks}
                text={k => `${k.bankName} · ${k.accountNumber}${k.isDefault ? ' - Default' : ''}`}
                onPick={k => setEditing(e => e && { ...e, header: applyBank(e.header, k) })} />
            </div>
          )}
          {text('Bank', 'exporterBankName')}
          {text('Branch', 'exporterBankBranch')}
          {text('Account number', 'exporterBankAccount')}
          {text('IFSC', 'exporterBankIfsc', { placeholder: 'SBIN0001234' })}
          {text('SWIFT / BIC', 'exporterBankSwift', { placeholder: 'SBININBB' })}
          {text('AD code', 'exporterBankAdCode')}
        </Grid>
      </Group>

      <Group title="Buyer and consignee">
        <Grid cols={2} phone={phone}>
          <div style={{ display: 'grid', gap: ds.spacing.md, alignContent: 'start' }}>
            <MasterPick id={id('pick-buyer')} label="Fill buyer" items={masters.buyers} text={b => `${b.name} · ${b.country}`} onPick={b => {
              const next = applyBuyer(h, b)
              setFxNote(next.currency !== h.currency && h.fxRateInr
                ? `Currency changed to ${next.currency}, the buyer's default. The exchange rate was cleared: enter INR per 1 ${next.currency}.`
                : null)
              setEditing(e => e && { ...e, header: next })
            }} />
            {text('Buyer name', 'buyerName')}
            {savedBuyer && savedBuyer.name === h.buyerName.trim() && !isMasterName(masters, savedBuyer.name) && (
              <BuyerOffer companyId={companyId} name={savedBuyer.name} masters={masters.buyers}
                initialCountry={savedBuyer.country}
                onPicked={b => {
                  if (!findMasterBuyer(masters.buyers, b.name)) onBuyerAdded(b)
                  // Only the name is taken: the invoice keeps the address and terms already typed.
                  setH({ buyerName: b.name })
                }} />
            )}
            {area('Buyer address', 'buyerAddress')}
            <Grid cols={2} phone={phone}>{text('Buyer country', 'buyerCountry')}{text('Tax ID / EORI / VAT', 'buyerTaxId')}</Grid>
          </div>
          <div style={{ display: 'grid', gap: ds.spacing.md, alignContent: 'start' }}>
            <MasterPick id={id('pick-consignee')} label="Fill consignee" items={masters.buyers} text={b => `${b.name} · ${b.country}`}
              onPick={b => setEditing(e => e && { ...e, header: applyConsignee(e.header, b) })} />
            {text('Consignee name (blank = same as buyer)', 'consigneeName')}
            {area('Consignee address', 'consigneeAddress')}
            {text('Consignee country', 'consigneeCountry')}
          </div>
        </Grid>
      </Group>

      <Group title="Shipment and terms">
        <Grid cols={4} phone={phone}>
          <SelectField id={id('incoterm')} label="Incoterm" value={h.incoterm} onChange={e => setH({ incoterm: e.target.value })}>
            {INCOTERMS.map(t => <option key={t}>{t}</option>)}
          </SelectField>
          {text('Incoterm place', 'incotermPlace', { placeholder: 'e.g. Nhava Sheva' })}
          {text('Port of loading', 'portOfLoading')}
          {text('Port of discharge', 'portOfDischarge')}
          {text('Final destination', 'destinationCountry')}
          {text('Country of origin', 'originCountry')}
          <div style={{ gridColumn: FULL_ROW }}>{text('Payment terms', 'paymentTerms', { placeholder: 'e.g. 30% advance, 70% against BL' })}</div>
        </Grid>
      </Group>

      <Group title="Currency and exchange rate">
        <Grid cols={4} phone={phone}>
          <SelectField id={id('currency')} label="Currency" value={h.currency} onChange={e => setH({ currency: e.target.value })}>
            {(CURRENCIES.includes(h.currency) ? CURRENCIES : [...CURRENCIES, h.currency]).map(c => <option key={c}>{c}</option>)}
          </SelectField>
          {text(`INR per 1 ${h.currency}`, 'fxRateInr', {
            className: 'ds-num', inputMode: 'decimal', placeholder: h.kind === 'commercial' ? 'required to issue' : 'optional',
          })}
          <DateInput id={id('fxRateDate')} label="Rate date" value={h.fxRateDate} onChange={iso => setH({ fxRateDate: iso })}
            error={dateError('fxRateDate')} onValidityChange={dateValidity('fxRateDate')} />
          <NoteRow>
            <Banner kind="info" text="Use the CBIC notified export rate for the shipping bill date. The app's built-in rates are placeholders and can't be used to issue." />
          </NoteRow>
          {fxNote && !h.fxRateInr && <NoteRow><Banner kind="warn" text={fxNote} /></NoteRow>}
        </Grid>
      </Group>

      {FREIGHT_TERMS.has(h.incoterm) && (
        <Group title="Freight and insurance">
          <Grid cols={4} phone={phone}>
            {text(`Freight (${h.currency})`, 'freightAmount', {
              className: 'ds-num', inputMode: 'decimal', placeholder: h.kind === 'commercial' ? 'required to issue' : 'optional',
            })}
            {INSURANCE_TERMS.has(h.incoterm) &&
              text(`Insurance (${h.currency})`, 'insuranceAmount', {
                className: 'ds-num', inputMode: 'decimal', placeholder: h.kind === 'commercial' ? 'required to issue' : 'optional',
              })}
            <NoteRow>
              <Banner kind="info" text={`The amounts included in this ${h.incoterm} value. RoDTEP is paid on FOB, so they are taken off, split across the lines by line value.`} />
            </NoteRow>
          </Grid>
        </Group>
      )}

      <Group title="Authorised signatory">
        <Grid cols={3} phone={phone}>
          <MasterPick id={id('pick-signatory')} label="Fill signatory" items={masters.signatories}
            text={x => `${x.name}${x.designation ? ` · ${x.designation}` : ''}`}
            onPick={x => setEditing(e => e && { ...e, header: applySignatory(e.header, x) })} />
          {text('Name (printed under the signature)', 'signatoryName')}
          {text('Designation', 'signatoryDesignation', { placeholder: 'e.g. Director' })}
        </Grid>
      </Group>

      <Group title="Lines">
        {linesAsCards ? (
          <div style={{ display: 'grid', gap: ds.spacing.md }}>
            {editing.lines.map((l, i) => {
              const f = (key: keyof InvoiceLineInput, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
                <TextField
                  id={id(`line-${i}-${key}`)} label={label} aria-label={lineName(i, key)} value={l[key]}
                  onChange={e => setLine(i, { [key]: e.target.value })}
                  {...(NUMERIC_LINE_KEYS.has(key) ? { className: 'ds-num' } : {})} {...props}
                />
              )
              return (
                <div
                  key={i}
                  data-part="line-card"
                  style={{
                    border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, padding: ds.spacing.md,
                    display: 'grid', gap: ds.spacing.sm,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>Line {i + 1}</span>
                    {removeButton(i)}
                  </div>
                  <MasterPick id={id(`pick-product-${i}`)} label="Fill from product" items={masters.products} text={p => `${p.description} · HS ${p.hsCode}`}
                    onPick={p => setLine(i, applyProduct(l, p))} />
                  <div
                    data-part="line-fields"
                    data-columns={phone ? '1' : '2'}
                    style={{
                      display: 'grid', gap: ds.spacing.md,
                      gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
                    }}
                  >
                    <div style={{ gridColumn: FULL_ROW }}>{f('description', 'Description')}</div>
                    {f('hsCode', 'HS code', { inputMode: 'numeric' })}
                    {f('uom', 'Unit', { placeholder: 'KGS' })}
                    {f('quantity', 'Quantity', { inputMode: 'decimal' })}
                    {f('unitPrice', 'Unit price', { inputMode: 'decimal' })}
                    <div style={{ gridColumn: FULL_ROW }}>{f('marks', 'Marks & nos.')}</div>
                    {f('packageCount', 'Packages', { inputMode: 'numeric' })}
                    {f('packageKind', 'Package kind', { placeholder: 'cartons' })}
                    {f('netWeightKg', 'Net kg', { inputMode: 'decimal' })}
                    {f('grossWeightKg', 'Gross kg', { inputMode: 'decimal' })}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="ds-table-wrap">
            <table className="ds-table" style={{ minWidth: 1100 }}>
              <thead>
                <tr>
                  {['#', ...(masters.products.length ? ['Product'] : []), 'Description', 'HS code', 'Qty', 'Unit', 'Unit price', 'Marks & nos.', 'Pkgs', 'Pkg kind', 'Net kg', 'Gross kg', 'Actions'].map(t => (
                    <th key={t} style={{
                      padding: ds.spacing.xs, fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted,
                    }}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {editing.lines.map((l, i) => {
                  const cell = (key: keyof InvoiceLineInput, width: number, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
                    const numeric = NUMERIC_LINE_KEYS.has(key)
                    return (
                      <td style={{ padding: ds.spacing.xs, width }}>
                        <input disabled={writeLocked}
                          className={numeric ? 'ds-control ds-num' : 'ds-control'}
                          style={{ width: '100%', textAlign: numeric ? 'right' : undefined }}
                          aria-label={lineName(i, key)} value={l[key]} onChange={e => setLine(i, { [key]: e.target.value })} {...props}
                        />
                      </td>
                    )
                  }
                  return (
                    <tr key={i}>
                      <td style={{ padding: ds.spacing.xs, color: ds.colors.textMuted }}>{i + 1}</td>
                      {masters.products.length > 0 && (
                        <td style={{ padding: ds.spacing.xs, width: 130 }}>
                          <select disabled={writeLocked} className="ds-control" style={{ width: '100%' }} aria-label={`Line ${i + 1} fill from product`} value="" onChange={e => {
                            const p = masters.products.find(x => x.id === e.target.value)
                            if (p) setLine(i, applyProduct(l, p))
                          }}>
                            <option value="">Choose from Masters…</option>
                            {masters.products.map(p => <option key={p.id} value={p.id}>{p.description} · HS {p.hsCode}</option>)}
                          </select>
                        </td>
                      )}
                      {cell('description', 260)}
                      {cell('hsCode', 100, { inputMode: 'numeric' })}
                      {cell('quantity', 80, { inputMode: 'decimal' })}
                      {cell('uom', 60, { placeholder: 'KGS' })}
                      {cell('unitPrice', 90, { inputMode: 'decimal' })}
                      {cell('marks', 120)}
                      {cell('packageCount', 60, { inputMode: 'numeric' })}
                      {cell('packageKind', 90, { placeholder: 'cartons' })}
                      {cell('netWeightKg', 80, { inputMode: 'decimal' })}
                      {cell('grossWeightKg', 80, { inputMode: 'decimal' })}
                      <td style={{ padding: ds.spacing.xs }}>{removeButton(i)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <Button size="sm" variant="secondary" write leftIcon={<DsIcon icon={Plus} size={16} />} style={{ marginTop: ds.spacing.md }}
          onClick={() => setEditing(e => e && { ...e, lines: [...e.lines, blankLine()] })}>Add line</Button>
      </Group>

      {message && <div style={{ marginTop: ds.spacing.lg }}><Banner {...message} /></div>}
      <div style={{
        display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm, marginTop: message ? 0 : ds.spacing.lg,
        flexDirection: phone ? 'column' : undefined,
      }}>
        <Button variant="primary" write loading={busy} disabled={busy} fullWidth={phone}
          onClick={() => guard(() => { void run(async () => { await save() }, 'Draft saved') })}>Save draft</Button>
        <Button variant="secondary" write disabled={busy} fullWidth={phone}
          onClick={() => guard(() => { void run(async () => { await printSaved(await save(), 'invoice') }) })}>Save &amp; preview invoice</Button>
        <Button variant="secondary" write disabled={busy} fullWidth={phone}
          onClick={() => guard(() => { void run(async () => { await printSaved(await save(), 'packing') }) })}>Save &amp; preview packing list</Button>
        <Button variant="secondary" write disabled={busy} fullWidth={phone}
          onClick={() => guard(() => setIssuing(true))}>Issue invoice</Button>
      </div>

      <ConfirmDialog
        open={issuing}
        title="Issue this invoice?"
        body="Once issued it can never be edited: corrections mean cancelling it and issuing a new one."
        confirmLabel="Issue invoice"
        keepLabel="Keep as draft"
        pending={busy}
        onConfirm={confirmIssue}
        onKeep={() => { if (!busy) setIssuing(false) }}
      />
    </section>
  )
}


export function Invoices({ companyProfile, companyId, startShipmentId = null }: InvoicesProps) {
  const [list, setList] = useState<InvoiceListItem[]>([])
  const [editing, setEditing] = useState<Draft | null>(null)
  const [savedBuyer, setSavedBuyer] = useState<SavedBuyer | null>(null)
  const { busy, message, setMessage, run } = useRun('Invoices')
  // The company the rows were last read for (an answer or a failure), so a company that has not
  // answered yet reads as loading. A reload after an action keeps the rows it has.
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const loading = retrying || loadedFor !== companyId
  const [pendingDelete, setPendingDelete] = useState<InvoiceListItem | null>(null)
  const [pendingCancel, setPendingCancel] = useState<InvoiceListItem | null>(null)
  // The header action's wrapper. The editor (02.3-06) returns focus here when it closes.
  const addRef = useRef<HTMLSpanElement>(null)
  // Leaving the editor gives focus back to the control that opened it, or to the header action.
  const { remember } = useFocusReturn(editing !== null, addRef)
  // Only the newest load may write state: a late answer after Retry, a company change or unmount is ignored.
  const loadSeq = useRef(0)
  // The line table needs ~1100px of form, which only a wide desktop has, so lines become cards
  // below that. Header grids reflow on their own (fluidGrid).
  const linesAsCards = useMobile(1440)

  /**
   * Reads the invoices. Never rejects and never touches the action message: a load failure
   * is its own state. A promise chain, not an async body, so the effect below sets no state
   * while it runs.
   */
  const refresh = useCallback((): Promise<void> => {
    if (!companyId) return Promise.resolve()
    const seq = ++loadSeq.current
    return listInvoices(companyId)
      .then(
        (rows): { rows: InvoiceListItem[] | null; failure: string | null } => ({ rows, failure: null }),
        (error: unknown) => {
          console.error('Invoices load failed', error)
          return { rows: null, failure: error instanceof Error ? error.message : String(error) }
        },
      )
      .then(({ rows, failure }) => {
        if (seq !== loadSeq.current) return
        if (rows) setList(rows)
        setLoadError(failure)
        setLoadedFor(companyId)
        setRetrying(false)
      })
  }, [companyId])

  useEffect(() => {
    const seq = loadSeq
    void refresh()
    return () => { seq.current++ }
  }, [refresh])

  const [shipments, setShipments] = useState<ShipmentOption[]>([])
  useEffect(() => {
    if (!companyId) return
    listShipmentOptions(companyId).then(setShipments, () => setShipments([]))
  }, [companyId, setMessage])

  // Masters only prefill; without them the form works exactly as before.
  const [masters, setMasters] = useState<Masters>(NO_MASTERS)
  useEffect(() => {
    if (!companyId) return
    loadMasters(companyId).then(setMasters, () => setMasters(NO_MASTERS))
  }, [companyId, setMessage])
  const [fxNote, setFxNote] = useState<string | null>(null)
  const addMaster = (buyer: Masters['buyers'][number]) => setMasters(m => ({ ...m, buyers: [...m.buyers, buyer] }))
  const startShipment = shipments.find(x => x.id === startShipmentId) ?? null

  if (!companyId) {
    return (
      <PageShell>
        <PageHeader title={TITLE} subtitle={SUBTITLE} />
        <Banner kind="info" text={NO_COMPANY} />
      </PageShell>
    )
  }

  // ── Editor ──
  if (editing) {
    const backAction = (
      <span ref={addRef} style={{ display: 'contents' }}>
        <Button variant="ghost" leftIcon={<DsIcon icon={ArrowLeft} size={16} />} onClick={() => { setEditing(null); setMessage(null) }}>
          Back to list
        </Button>
      </span>
    )
    return (
      <PageShell>
        <PageHeader title={TITLE} subtitle={SUBTITLE} action={backAction} />
        <InvoiceEditor
          editing={editing} setEditing={setEditing} companyId={companyId} companyProfile={companyProfile}
          masters={masters} fxNote={fxNote} setFxNote={setFxNote} linesAsCards={linesAsCards}
          busy={busy} message={message} run={run} refresh={refresh}
          savedBuyer={savedBuyer} onSavedBuyer={setSavedBuyer} onBuyerAdded={addMaster}
        />
      </PageShell>
    )
  }

  // ── List ──
  const openNew = (opener: HTMLElement | null = null) => {
    remember(opener)
    setMessage(null); setFxNote(null)
    // Default bank and signatory go into NEW drafts only; an existing draft is never refilled.
    setSavedBuyer(null)
    let header = applyDefaults(blankHeader(companyProfile), masters.banks, masters.signatories)
    // The shipment's linked buyer fills the block; the invoice keeps its own copy (D-15).
    const buyer = masters.buyers.find(b => b.id === startShipment?.buyer_id)
    if (buyer) header = applyBuyer(header, buyer)
    setEditing({ id: null, header, lines: [blankLine()], shipmentId: startShipment?.id })
  }

  const confirmDelete = async () => {
    const inv = pendingDelete
    if (!inv) return
    const result = await run(async () => { await deleteInvoiceDraft(inv.id); await refresh() })
    if (result !== 'skipped') setPendingDelete(null)
  }

  // The reason goes to cancelInvoice exactly as PromptDialog hands it over (not trimmed).
  const confirmCancel = async (reason: string) => {
    const inv = pendingCancel
    if (!inv) return
    const result = await run(async () => { await cancelInvoice(inv.id, reason); await refresh() }, 'Invoice cancelled')
    if (result !== 'skipped') setPendingCancel(null)
  }

  const addAction = (
    <span ref={addRef} style={{ display: 'contents' }}>
      <Button variant="primary" write leftIcon={<DsIcon icon={Plus} size={16} />} onClick={e => openNew(e.currentTarget)}>
        {ADD_LABEL}
      </Button>
    </span>
  )

  if (loadError !== null) {
    return (
      <PageShell>
        <PageHeader title={TITLE} subtitle={SUBTITLE} />
        <Banner kind="error" text={loadError} onRetry={() => { setLoadError(null); setRetrying(true); void refresh() }} retryLabel="Retry loading" />
      </PageShell>
    )
  }

  const statusBadge = (inv: InvoiceListItem) => <Badge variant={invoiceStatusTone(inv.status)}>{STATUS_LABEL[inv.status]}</Badge>
  const typeText = (inv: InvoiceListItem) => (inv.kind === 'proforma' ? 'Proforma' : 'Commercial')

  // Plain muted "unnumbered", never italic. A missing value is left to the table, which prints the dash.
  const numberText = (inv: InvoiceListItem) =>
    inv.invoiceNumber ?? <span style={{ color: ds.colors.textMuted }}>unnumbered</span>

  const numberCell = (inv: InvoiceListItem) => (
    <div>
      {inv.invoiceNumber
        ? <span className="ds-id" title={inv.invoiceNumber} style={{ maxWidth: '160px' }}>{inv.invoiceNumber}</span>
        : numberText(inv)}
      {/* Two branches may share a number; the GSTIN tells them apart. */}
      {inv.exporterGstin && (
        <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{inv.exporterGstin}</div>
      )}
    </div>
  )

  const buyerCell = (inv: InvoiceListItem) =>
    inv.buyerName ? <span style={{ overflowWrap: 'break-word' }}>{inv.buyerName}</span> : null

  const shipmentSelect = (inv: InvoiceListItem, fullWidth: boolean) => (
    <select
      className="ds-control"
      aria-label={`Shipment for ${inv.invoiceNumber ?? 'unnumbered invoice'}`}
      disabled={busy}
      style={fullWidth ? { width: '100%' } : { maxWidth: '220px' }}
      value={inv.shipmentId ?? ''}
      onChange={e => {
        const shipmentId = e.target.value || null
        void run(async () => { await linkInvoiceToShipment(inv.id, shipmentId); await refresh() },
          shipmentId ? 'Linked to shipment' : 'Unlinked from shipment')
      }}>
      <option value="">No shipment</option>
      {shipments.map(sh => <option key={sh.id} value={sh.id}>{sh.name} · {formatDate(sh.date)}</option>)}
    </select>
  )

  const rowActions = (inv: InvoiceListItem) => {
    const name = nameOf(inv)
    // A print label reads "Print invoice EXP/26-27/014" or "Print invoice for this unnumbered draft".
    const printName = inv.invoiceNumber ?? `for ${UNNUMBERED_DRAFT}`
    const printLabel = inv.kind === 'proforma' ? 'Print proforma' : 'Print invoice'
    return (
      <>
        {inv.status === 'draft' && (
          <Button size="sm" variant="ghost" write disabled={busy} aria-label={`Edit ${draftName(inv)}`} onClick={e => {
            remember(e.currentTarget)
            void run(async () => {
              const doc = await fetchInvoiceDocument(inv.id)
              setFxNote(null)
              setSavedBuyer(null)
              setEditing({ id: inv.id, ...formFromDocument(doc) })
            })
          }}>Edit</Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy} aria-label={`${printLabel} ${printName}`} onClick={() => run(() => printSaved(inv.id, 'invoice'))}>
          {printLabel}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} aria-label={`Print packing list ${printName}`} onClick={() => run(() => printSaved(inv.id, 'packing'))}>
          Print packing list
        </Button>
        {inv.status === 'issued' && (
          <Button size="sm" variant="ghost" write disabled={busy} aria-label={`Cancel invoice ${name}`} onClick={() => setPendingCancel(inv)}>
            Cancel invoice
          </Button>
        )}
        {inv.status === 'draft' && (
          <Button size="sm" variant="ghost" write disabled={busy} aria-label={`Delete ${draftName(inv)}`} onClick={() => setPendingDelete(inv)}>
            Delete draft
          </Button>
        )}
      </>
    )
  }

  // Rows keep the order listInvoices returns (newest update first); nothing sorts them here.
  const columns: DataColumn<InvoiceListItem>[] = [
    { key: 'number', header: 'Number', nowrap: true, render: numberCell },
    { key: 'type', header: 'Type', nowrap: true, render: typeText },
    { key: 'date', header: 'Date', nowrap: true, render: inv => <DateText value={inv.invoiceDate} /> },
    // 160px floor: without it the pinned actions squeezed Buyer to 65px at 1280/1440 (seen live).
    { key: 'buyer', header: 'Buyer', minWidth: '160px', render: buyerCell },
    { key: 'status', header: 'Status', nowrap: true, render: statusBadge },
    { key: 'shipment', header: 'Shipment', render: inv => shipmentSelect(inv, false) },
    {
      key: 'actions', header: 'Actions', nowrap: true, stickyEnd: true,
      render: inv => <span style={{ display: 'inline-flex', gap: ds.spacing.xs }}>{rowActions(inv)}</span>,
    },
  ]

  const card: CardSpec<InvoiceListItem> = {
    title: numberText,
    titleText: inv => inv.invoiceNumber ?? 'unnumbered',
    status: statusBadge,
    lines: [
      { label: 'Type', render: typeText },
      { label: 'Date', render: inv => <DateText value={inv.invoiceDate} /> },
      { label: 'Buyer', render: buyerCell },
      { label: 'GSTIN', render: inv => inv.exporterGstin },
      { label: 'Shipment', render: inv => shipmentSelect(inv, true) },
    ],
    actions: rowActions,
  }

  return (
    <PageShell>
      <PageHeader title={TITLE} subtitle={SUBTITLE} action={addAction} />
      <Banner kind="info" text={NUMBERING_NOTE} />
      {startShipment && <Banner kind="info" text={`A new invoice here is for shipment ${startShipment.name}.`} />}
      {message && <Banner {...message} />}
      {savedBuyer && !findMasterBuyer(masters.buyers, savedBuyer.name) && (
        <BuyerOffer companyId={companyId} name={savedBuyer.name} masters={masters.buyers}
          initialCountry={savedBuyer.country} onPicked={addMaster} />
      )}

      {loading ? (
        <StateLoading />
      ) : list.length === 0 ? (
        <EmptyState
          title={EMPTY_TITLE}
          description={EMPTY_BODY}
          actionLabel={ADD_LABEL}
          actionVariant="secondary"
          actionWrite
          onAction={() => openNew()}
        />
      ) : (
        <DataTable label="Invoices" columns={columns} rows={list} rowKey={inv => inv.id} card={card} />
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this draft?"
        body={`This removes ${pendingDelete ? draftName(pendingDelete) : ''}. It can't be undone.`}
        confirmLabel="Delete draft"
        keepLabel="Keep draft"
        pending={busy}
        onConfirm={confirmDelete}
        onKeep={() => { if (!busy) setPendingDelete(null) }}
      />
      <PromptDialog
        open={pendingCancel !== null}
        title="Cancel this invoice?"
        body={`This cancels invoice ${pendingCancel ? nameOf(pendingCancel) : ''}. The number stays reserved and cannot be reused.`}
        fieldLabel="Reason for cancelling"
        confirmLabel="Cancel invoice"
        keepLabel="Keep invoice"
        pending={busy}
        onConfirm={confirmCancel}
        onKeep={() => { if (!busy) setPendingCancel(null) }}
      />
    </PageShell>
  )
}
