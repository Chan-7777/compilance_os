// ============================================================================
// Masters — buyers, products, bank accounts and signatories.
//
// These fill in invoice DRAFTS. An invoice keeps its own copy of whatever was
// filled in, so editing or deleting a master here never changes an invoice
// already saved or issued (there is no link to change; see migration
// 20260924000001).
//
// The screen is built from the design-system components (PageShell, PageHeader,
// Tabs, DataTable with phone cards, ConfirmDialog). The reads and writes are
// src/lib/masters.ts, unchanged.
// ============================================================================

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { useRun } from '@/hooks/useRun'
import { useFocusReturn } from '@/hooks/useFocusReturn'
import { PAGE_TITLES } from '@/components/page-titles'
import { ds } from '@theme/ds'
import { Tab, TabList, TabPanel, TabPanels, Tabs } from '@/components/Tabs'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DataTable, type CardSpec, type DataColumn } from '@/components/ds/DataTable'
import { ConfirmDialog } from '@/components/ds/Dialog'
import { EmptyState } from '@/components/ds/EmptyState'
import { SelectField, TextAreaField, TextField } from '@/components/ds/Field'
import { FormPanel } from '@/components/ds/FormPanel'
import { DsIcon } from '@/components/ds/icons'
import { Num } from '@/components/ds/Num'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { StateLoading } from '@/components/ds/Skeleton'
import {
  INCOTERMS, NO_MASTERS, bankAccountToRow, buyerToRow, deleteMaster, loadMasters, productToRow, saveMaster, signatoryToRow,
  type BankAccountInput, type BuyerInput, type MasterTable, type Masters as MasterData, type ProductInput, type SignatoryInput,
} from '@/lib/masters'
import { useWriteLock } from '@/components/ds/read-only-context'

export interface MastersProps {
  companyId: string | null
}

const TITLE = PAGE_TITLES.masters
const SUBTITLE = 'Save your buyers, products, banks and signatories once, then fill them into invoices.'
const NO_COMPANY = 'Sign in to manage masters.'
// The owner's wording: the second sentence of the old page text, unedited.
const COPY_KEEPS =
  'The invoice keeps its own copy: changing or deleting a master here never changes an invoice already saved or issued.'

const CURRENCIES = ['USD', 'EUR', 'GBP', 'AED', 'JPY', 'AUD', 'CAD', 'SGD', 'CHF', 'INR']

type FieldDef =
  | { key: string; label: string; kind: 'text'; placeholder?: string; required?: boolean }
  | { key: string; label: string; kind: 'area' }
  | { key: string; label: string; kind: 'select'; options: readonly string[]; blank: string }
  | { key: string; label: string; kind: 'check' }

type Form = Record<string, string | boolean>
type Mapped = { row: Record<string, unknown>; errors: string[] }

// The form always holds every key of its tab, so a missing key reads as empty or false.
const str = (f: Form, key: string): string => {
  const v = f[key]
  return typeof v === 'string' ? v : ''
}
const flag = (f: Form, key: string): boolean => f[key] === true

// One typed mapper per tab: the compiler checks every field name against the lib's input type.
const buyerInput = (f: Form): BuyerInput => ({
  name: str(f, 'name'), address: str(f, 'address'), country: str(f, 'country'), taxId: str(f, 'taxId'),
  paymentTerms: str(f, 'paymentTerms'), currency: str(f, 'currency'), incoterm: str(f, 'incoterm'),
})
const productInput = (f: Form): ProductInput => ({
  description: str(f, 'description'), hsCode: str(f, 'hsCode'), uom: str(f, 'uom'), unitPrice: str(f, 'unitPrice'),
})
const bankAccountInput = (f: Form): BankAccountInput => ({
  bankName: str(f, 'bankName'), branch: str(f, 'branch'), accountNumber: str(f, 'accountNumber'),
  ifsc: str(f, 'ifsc'), swift: str(f, 'swift'), adCode: str(f, 'adCode'), isDefault: flag(f, 'isDefault'),
})
const signatoryInput = (f: Form): SignatoryInput => ({
  name: str(f, 'name'), designation: str(f, 'designation'), isDefault: flag(f, 'isDefault'),
})

/** A raw value of one ledger cell: null when the master has nothing there. */
type Cell = string | number | boolean | null

/** One ledger column. 'id' columns never wrap and carry the full value in a title; 'num' columns are figures. */
interface ColumnDef {
  key: string
  header: string
  kind?: 'id' | 'num' | 'default'
  align?: 'right'
}

interface Item {
  id: string
  /** Names the record in the row actions and the delete dialog. */
  title: string
  /** Master -> form values for editing. */
  form: Form
  /** The raw value under each column key; the table and the phone cards both read it. */
  cells: Record<string, Cell>
}

interface TabDef {
  table: MasterTable
  label: string
  noun: string
  emptyBody: string
  columns: ColumnDef[]
  fields: FieldDef[]
  toRow: (f: Form) => Mapped
  items: (m: MasterData) => Item[]
}

const TABS: TabDef[] = [
  {
    table: 'buyers', label: 'Buyers', noun: 'buyer',
    emptyBody: 'Save each buyer once, then fill their details into an invoice with one pick.',
    columns: [
      { key: 'name', header: 'Name' },
      { key: 'country', header: 'Country' },
      { key: 'taxId', header: 'Tax ID', kind: 'id' },
      { key: 'currency', header: 'Default currency' },
      { key: 'incoterm', header: 'Default Incoterm' },
    ],
    fields: [
      { key: 'name', label: 'Buyer name', kind: 'text', required: true },
      { key: 'country', label: 'Country', kind: 'text', required: true },
      { key: 'address', label: 'Address', kind: 'area' },
      { key: 'taxId', label: 'Tax ID / EORI / VAT', kind: 'text' },
      { key: 'paymentTerms', label: 'Default payment terms', kind: 'text', placeholder: 'e.g. 30% advance, 70% against BL' },
      { key: 'currency', label: 'Default currency', kind: 'select', options: CURRENCIES, blank: 'No default' },
      { key: 'incoterm', label: 'Default Incoterm', kind: 'select', options: INCOTERMS, blank: 'No default' },
    ],
    toRow: f => buyerToRow(buyerInput(f)),
    items: m => m.buyers.map(b => ({
      id: b.id, title: b.name,
      cells: { name: b.name, country: b.country, taxId: b.taxId, currency: b.currency, incoterm: b.incoterm },
      form: { name: b.name, country: b.country, address: b.address ?? '', taxId: b.taxId ?? '',
        paymentTerms: b.paymentTerms ?? '', currency: b.currency ?? '', incoterm: b.incoterm ?? '' },
    })),
  },
  {
    table: 'products', label: 'Products', noun: 'product',
    emptyBody: 'Save each product with its HS code and unit, then fill it into an invoice line with one pick.',
    columns: [
      { key: 'description', header: 'Description' },
      { key: 'hsCode', header: 'HS code', kind: 'num' },
      { key: 'uom', header: 'Unit' },
      { key: 'unitPrice', header: 'Default unit price', kind: 'num', align: 'right' },
    ],
    fields: [
      { key: 'description', label: 'Description of goods', kind: 'text', required: true },
      { key: 'hsCode', label: 'HS code', kind: 'text', required: true, placeholder: '4 to 8 digits' },
      { key: 'uom', label: 'Unit', kind: 'text', required: true, placeholder: 'KGS' },
      { key: 'unitPrice', label: 'Default unit price', kind: 'text', placeholder: 'optional' },
    ],
    toRow: f => productToRow(productInput(f)),
    items: m => m.products.map(p => ({
      id: p.id, title: p.description,
      cells: { description: p.description, hsCode: p.hsCode, uom: p.uom, unitPrice: p.unitPrice },
      form: { description: p.description, hsCode: p.hsCode, uom: p.uom, unitPrice: p.unitPrice === null ? '' : String(p.unitPrice) },
    })),
  },
  {
    table: 'bank_accounts', label: 'Bank accounts', noun: 'bank account',
    emptyBody: 'Save the bank account buyers pay into, and mark one as the default for new invoices.',
    columns: [
      { key: 'bankName', header: 'Bank' },
      { key: 'accountNumber', header: 'Account number', kind: 'id' },
      { key: 'branch', header: 'Branch' },
      { key: 'ifsc', header: 'IFSC', kind: 'id' },
      { key: 'swift', header: 'SWIFT / BIC', kind: 'id' },
      { key: 'adCode', header: 'AD code', kind: 'id' },
      { key: 'isDefault', header: 'Default', kind: 'default' },
    ],
    fields: [
      { key: 'bankName', label: 'Bank', kind: 'text', required: true },
      { key: 'branch', label: 'Branch', kind: 'text' },
      { key: 'accountNumber', label: 'Account number', kind: 'text', required: true },
      { key: 'ifsc', label: 'IFSC', kind: 'text', placeholder: 'SBIN0001234' },
      { key: 'swift', label: 'SWIFT / BIC', kind: 'text', placeholder: 'SBININBB' },
      { key: 'adCode', label: 'AD code', kind: 'text' },
      { key: 'isDefault', label: 'Fill into new invoices', kind: 'check' },
    ],
    toRow: f => bankAccountToRow(bankAccountInput(f)),
    items: m => m.banks.map(k => ({
      id: k.id, title: `${k.bankName} · ${k.accountNumber}`,
      cells: { bankName: k.bankName, accountNumber: k.accountNumber, branch: k.branch, ifsc: k.ifsc, swift: k.swift,
        adCode: k.adCode, isDefault: k.isDefault },
      form: { bankName: k.bankName, branch: k.branch ?? '', accountNumber: k.accountNumber, ifsc: k.ifsc ?? '',
        swift: k.swift ?? '', adCode: k.adCode ?? '', isDefault: k.isDefault },
    })),
  },
  {
    table: 'signatories', label: 'Signatories', noun: 'signatory',
    emptyBody: 'Save the person who signs your invoices, and mark one as the default for new invoices.',
    columns: [
      { key: 'name', header: 'Name' },
      { key: 'designation', header: 'Designation' },
      { key: 'isDefault', header: 'Default', kind: 'default' },
    ],
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'designation', label: 'Designation', kind: 'text', placeholder: 'e.g. Director, Proprietor' },
      { key: 'isDefault', label: 'Fill into new invoices', kind: 'check' },
    ],
    toRow: f => signatoryToRow(signatoryInput(f)),
    items: m => m.signatories.map(x => ({
      id: x.id, title: x.name,
      cells: { name: x.name, designation: x.designation, isDefault: x.isDefault },
      form: { name: x.name, designation: x.designation ?? '', isDefault: x.isDefault },
    })),
  },
]

const blankForm = (tab: TabDef): Form =>
  Object.fromEntries(tab.fields.map(f => [f.key, f.kind === 'check' ? false : '']))

/** One ledger cell. An empty value is null, which the table and the card print as a dash. */
function renderCell(col: ColumnDef, value: Cell | undefined): ReactNode {
  if (col.kind === 'default') return value === true ? <Badge variant="neutral">Default</Badge> : null
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null
  const text = String(value)
  if (col.kind === 'id') {
    return <span className="ds-id" title={text} style={{ maxWidth: '160px' }}>{text}</span>
  }
  if (col.kind === 'num') return <Num>{text}</Num>
  return text
}

// The Masters forms have no date field, so FormPanel's half-typed-date guard has nothing to watch.
const NO_DATES: readonly string[] = []
const FULL_ROW: CSSProperties = { gridColumn: '1 / -1' }

export function Masters({ companyId }: MastersProps) {
  const writeLocked = useWriteLock()
  const [tabIndex, setTabIndex] = useState(0)
  const [data, setData] = useState<MasterData>(NO_MASTERS)
  // The company the rows were last read for (an answer or a failure), so a company that has not
  // answered yet reads as loading. A reload after a write keeps the rows it has.
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const loading = retrying || loadedFor !== companyId
  const [editing, setEditing] = useState<{ id: string | null; form: Form } | null>(null)
  // A new key on every open, so the panel starts from the values it was opened with.
  const [formKey, setFormKey] = useState(0)
  const [pendingDelete, setPendingDelete] = useState<{ tab: TabDef; item: Item } | null>(null)
  const { busy, message, setMessage, run } = useRun('Masters')
  // The header Add button's wrapper: where focus lands when the control that opened a form is gone.
  const addRef = useRef<HTMLSpanElement>(null)
  const focus = useFocusReturn(editing !== null, addRef)
  // Only the newest load may write state: a late answer after Retry, a company change or unmount is ignored.
  const loadSeq = useRef(0)
  const tab = TABS[tabIndex]

  /**
   * Reads the masters. Never rejects and never touches the action message. A promise chain,
   * not an async body, so the effect below sets no state while it runs.
   */
  const refresh = useCallback((): Promise<void> => {
    if (!companyId) return Promise.resolve()
    const seq = ++loadSeq.current
    return loadMasters(companyId)
      .then(
        (next): { next: MasterData | null; failure: string | null } => ({ next, failure: null }),
        (error: unknown) => {
          console.error('Masters load failed', error)
          return { next: null, failure: error instanceof Error ? error.message : String(error) }
        },
      )
      .then(({ next, failure }) => {
        if (seq !== loadSeq.current) return
        if (next) setData(next)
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

  if (!companyId) {
    return (
      <PageShell>
        <PageHeader title={TITLE} subtitle={SUBTITLE} />
        <Banner kind="info" text={NO_COMPANY} />
      </PageShell>
    )
  }

  const openForm = (id: string | null, values: Form, trigger: HTMLElement | null = null) => {
    if (busy) return
    focus.remember(trigger)
    setMessage(null)
    setEditing({ id, form: values })
    setFormKey(k => k + 1)
  }

  const discard = () => {
    if (busy) return
    setEditing(null)
    setMessage(null)
  }

  const save = () => {
    if (!editing) return
    const { row, errors } = tab.toRow(editing.form)
    if (errors.length) { setMessage({ kind: 'error', text: errors.join('\n') }); return }
    void run(async () => {
      await saveMaster(tab.table, companyId, editing.id, row)
      setEditing(null)
      await refresh()
    }, `${tab.noun[0].toUpperCase()}${tab.noun.slice(1)} saved`)
  }

  const confirmDelete = async () => {
    if (!pendingDelete) return
    const { tab: t, item } = pendingDelete
    const result = await run(async () => {
      await deleteMaster(t.table, item.id)
      await refresh()
    }, 'Deleted')
    // A click that arrives while a run is in flight is skipped; the dialog stays for the run it belongs to.
    if (result !== 'skipped') setPendingDelete(null)
  }

  const items = tab.items(data)

  const rowActions = (it: Item): ReactNode => (
    <>
      <Button variant="ghost" size="sm" write disabled={busy} aria-label={`Edit ${it.title}`}
        onClick={e => openForm(it.id, it.form, e.currentTarget)}>
        Edit
      </Button>
      {/* No delete while a form is open: deleting the record being edited would leave the form on a
          deleted id (Save then writes nothing yet says saved, and clears the default bank or
          signatory), and a failed delete would show inside the form. Review WR-01/WR-02. */}
      <Button variant="ghost" size="sm" write disabled={busy || editing !== null} aria-label={`Delete ${it.title}`}
        onClick={() => setPendingDelete({ tab, item: it })}>
        Delete
      </Button>
    </>
  )

  // The table and the phone cards are built from the same column list, so they show the same fields.
  const columns: DataColumn<Item>[] = [
    ...tab.columns.map(c => ({
      key: c.key, header: c.header, nowrap: true, align: c.align,
      render: (it: Item) => renderCell(c, it.cells[c.key]),
    })),
    { key: 'actions', header: 'Actions', nowrap: true, stickyEnd: true, render: rowActions },
  ]
  const [first, ...rest] = tab.columns
  const defaultCol = tab.columns.find(c => c.kind === 'default')
  const card: CardSpec<Item> = {
    title: it => renderCell({ key: first.key, header: first.header }, it.cells[first.key]),
    titleText: it => String(it.cells[first.key] ?? ''),
    status: defaultCol ? it => renderCell(defaultCol, it.cells[defaultCol.key]) : undefined,
    lines: rest
      .filter(c => c.kind !== 'default')
      .map(c => ({ label: c.header, render: (it: Item) => renderCell(c, it.cells[c.key]) })),
    actions: rowActions,
  }

  // The one primary action follows the open tab; it stays while a form is open.
  const addAction = (
    <span ref={addRef} style={{ display: 'contents' }}>
      <Button variant="primary" write leftIcon={<DsIcon icon={Plus} size={16} />}
        onClick={e => openForm(null, blankForm(tab), e.currentTarget)}>
        {`Add ${tab.noun}`}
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

  // An error shows inside the form while it is open (at 640px the form is a sheet and a page
  // banner would sit behind it); the page banner carries everything else.
  const formError = editing && message?.kind === 'error' ? message : null

  const form = editing && (
    <FormPanel
      key={formKey}
      title={editing.id ? `Edit ${tab.noun}` : `Add ${tab.noun}`}
      dateKeys={NO_DATES}
      saveLabel={`Save ${tab.noun}`}
      saveState={busy ? 'saving' : 'idle'}
      onSave={save}
      onDiscard={discard}
    >
      {({ id }) => (
        <>
          {formError && (
            <div style={FULL_ROW}>
              <Banner kind="error" text={formError.text} />
            </div>
          )}
          {tab.fields.map(f => {
            const value = editing.form[f.key]
            const set = (v: string | boolean) => setEditing(e => e && { ...e, form: { ...e.form, [f.key]: v } })
            if (f.kind === 'check') {
              return (
                <label key={f.key} className="ds-tap"
                  style={{ ...FULL_ROW, justifyContent: 'flex-start', gap: ds.spacing.sm, fontSize: ds.fontSize.body }}>
                  <input disabled={writeLocked} type="checkbox" style={{ accentColor: ds.colors.accent }} checked={value === true}
                    onChange={e => set(e.target.checked)} />
                  {f.label}
                </label>
              )
            }
            if (f.kind === 'area') {
              return (
                <div key={f.key} style={FULL_ROW}>
                  <TextAreaField id={id(f.key)} label={f.label} value={String(value)} onChange={e => set(e.target.value)} />
                </div>
              )
            }
            if (f.kind === 'select') {
              return (
                <SelectField key={f.key} id={id(f.key)} label={f.label} value={String(value)} onChange={e => set(e.target.value)}>
                  <option value="">{f.blank}</option>
                  {[...f.options, ...(value && !f.options.includes(String(value)) ? [String(value)] : [])].map(o => <option key={o}>{o}</option>)}
                </SelectField>
              )
            }
            return (
              <TextField key={f.key} id={id(f.key)} label={f.label} required={f.required} placeholder={f.placeholder}
                value={String(value)} onChange={e => set(e.target.value)} />
            )
          })}
        </>
      )}
    </FormPanel>
  )

  const panel = (
    <>
      {form}
      {loading ? (
        <StateLoading />
      ) : items.length === 0 ? (
        <EmptyState
          title={`No ${tab.label.toLowerCase()} yet`}
          description={tab.emptyBody}
          actionLabel={`Add ${tab.noun}`}
          actionVariant="secondary"
          actionWrite
          onAction={() => openForm(null, blankForm(tab))}
        />
      ) : (
        <DataTable label={tab.label} columns={columns} rows={items} rowKey={it => it.id} card={card} />
      )}
    </>
  )

  return (
    <PageShell>
      <PageHeader title={TITLE} subtitle={SUBTITLE} action={addAction} />
      <Banner kind="info" text={COPY_KEEPS} />
      {message && !formError && <Banner kind={message.kind} text={message.text} />}

      <Tabs index={tabIndex} onChange={i => { setTabIndex(i); setEditing(null); setMessage(null) }}>
        <TabList>
          {TABS.map(t => (
            <Tab key={t.table}>{loading ? t.label : `${t.label} (${t.items(data).length})`}</Tab>
          ))}
        </TabList>
        <TabPanels>
          {TABS.map((t, i) => (
            <TabPanel key={t.table}>{i === tabIndex && panel}</TabPanel>
          ))}
        </TabPanels>
      </Tabs>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete this ${pendingDelete?.tab.noun ?? 'record'}?`}
        body={`This removes ${pendingDelete?.item.title ?? ''} from your ${pendingDelete?.tab.label.toLowerCase() ?? 'records'}. Invoices that used it keep their own copy. It can't be undone.`}
        confirmLabel={`Delete ${pendingDelete?.tab.noun ?? 'record'}`}
        keepLabel={`Keep ${pendingDelete?.tab.noun ?? 'record'}`}
        pending={busy}
        onConfirm={() => { void confirmDelete() }}
        onKeep={() => setPendingDelete(null)}
      />
    </PageShell>
  )
}
