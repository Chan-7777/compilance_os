// ============================================================================
// AA & EPCG — Advance Authorization (AA) and EPCG licences
// Tracks import/export obligation fulfilment and expiry deadlines
//
// The screen is built from the design-system components (PageShell, PageHeader,
// Tabs, StatStrip, DataTable with phone cards, ProgressBar, FormPanel,
// ConfirmDialog). The queries, the payloads and the 0-row checks are unchanged
// from the screen this replaced, and so is the validity rule in
// licenceValidityLabel.
// ============================================================================

import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { formatMoneyCompact } from '@/lib/money'
import {
  licenceDaysLeft as daysUntil, licenceValidityLabel, obligationPct as pct,
  type AALicense, type AAStatus, type EPCGLicense, type EPCGStatus, type ValidityTone,
} from '@/lib/licences'
import { useFocusReturn } from '@/hooks/useFocusReturn'
import { shipmentsLinkedTo, type LicenceLink } from '@/lib/licence-exports'
import { useCompanyShipments } from './ShipmentPicker'
import { ExportBasisNote, LicenceLinksPanel, LinkedExportsCell, type LinksState } from './LicenceLinks'
import { PAGE_TITLES } from '@/components/page-titles'
import { ds } from '@theme/ds'
import { Tab, TabList, TabPanel, TabPanels, Tabs } from '@/components/Tabs'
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
import { DateText, Money } from '@/components/ds/Num'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { ProgressBar } from '@/components/ds/ProgressBar'
import { StateLoading } from '@/components/ds/Skeleton'
import { StatStrip, type StatItem } from '@/components/ds/StatStrip'
import { statusTone, type Tone } from '@/components/ds/status-tone'

// ── Copy ──────────────────────────────────────────────────────────────────────

const TITLE = PAGE_TITLES['license-tracker']
const DESCRIPTION = 'Track each AA and EPCG licence, its obligations and its validity date.'
const NO_COMPANY = 'Sign in and complete your company profile to track your licences.'
const AA_LOAD_FAILED = "Couldn't load your AA licences."
const EPCG_LOAD_FAILED = "Couldn't load your EPCG licences."
const DELETE_FAILED = 'Could not delete this licence. It is still saved; try again.'
const LINK_FAILED = 'Could not link this shipment. Another licence may already have it; try again.'
const UNLINK_FAILED = 'Could not unlink this shipment. It is still linked; try again.'
const AA_REQUIRED = 'Licence no, issue date and validity date are required.'
const EPCG_REQUIRED = 'Licence no, issue date and duty saved are required.'
const ADD_AA = 'Add AA licence'
const ADD_EPCG = 'Add EPCG licence'
// The two notes are regulatory wording: only the look of each changed (HR-9, HR-10).
const AA_NOTE =
  'AA licenses require fulfilment of both import (CIF basis) and export (FOB basis) obligations within the validity period. Failure attracts customs duty + 15% interest. Export fulfillment must be 100% of the license value.'
const EPCG_NOTE =
  'EPCG default attracts customs duty + 15% interest p.a. + possible debarment from future licenses. File EO fulfillment with DGFT before the deadline using ANF 5B. Partial fulfillment reduces penalty proportionally.'

// ── Helpers ───────────────────────────────────────────────────────────────────

// Stat figures are whole rupees in lakh / crore form; the ledgers show the full amount.
const compact = (n: number) => formatMoneyCompact(n, 'INR', { maximumFractionDigits: 0 })

// Adds whole years to a YYYY-MM-DD date by its parts, so no time zone can shift the day.
function addYears(iso: string, years: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(y + years, m - 1, d))
  const two = (n: number) => String(n).padStart(2, '0')
  return `${String(t.getUTCFullYear()).padStart(4, '0')}-${two(t.getUTCMonth() + 1)}-${two(t.getUTCDate())}`
}

const AA_STATUS_LABEL: Record<AAStatus, string> = {
  active: 'Active', fulfilled: 'Fulfilled', expired: 'Expired', surrendered: 'Surrendered',
}
const EPCG_STATUS_LABEL: Record<EPCGStatus, string> = {
  active: 'Active', fulfilled: 'Fulfilled', defaulted: 'Defaulted', extended: 'Extended',
}

// The validity cell is a Badge in the tone the helper chose.
const VALIDITY_TONE: Record<ValidityTone, Tone> = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  muted: 'neutral',
}

const validityBadge = (kind: 'aa' | 'epcg') => (l: { status: string; validity_date: string }): ReactNode => {
  const v = licenceValidityLabel(kind, l.status, daysUntil(l.validity_date))
  return <Badge variant={VALIDITY_TONE[v.tone]}>{v.text}</Badge>
}

const aaStatusBadge = (l: AALicense): ReactNode => (
  <Badge variant={statusTone(l.status)}>{AA_STATUS_LABEL[l.status] ?? l.status}</Badge>
)
const epcgStatusBadge = (l: EPCGLicense): ReactNode => (
  <Badge variant={statusTone(l.status)}>{EPCG_STATUS_LABEL[l.status] ?? l.status}</Badge>
)

const idCell = (value: string | null): ReactNode =>
  value ? (
    <span className="ds-id" title={value} style={{ maxWidth: '160px' }}>
      {value}
    </span>
  ) : null

const hsCodes = (l: AALicense): ReactNode => (l.hs_codes ?? []).join(', ') || null

// ── Blank forms ───────────────────────────────────────────────────────────────
const BLANK_AA = {
  license_no: '', issue_date: '', validity_date: '', hs_codes: '',
  import_obligation: '', export_obligation: '',
  import_fulfilled: '', export_fulfilled: '',
  status: 'active' as AAStatus, notes: '',
}
type AAForm = typeof BLANK_AA

const BLANK_EPCG = {
  license_no: '', issue_date: '', validity_date: '',
  duty_saved: '', export_obligation: '', export_fulfilled: '',
  obligation_period_years: '6', status: 'active' as EPCGStatus, notes: '',
}
type EPCGForm = typeof BLANK_EPCG

// The date fields of each form, in form order. The key is also the suffix of the field's id.
type DateKey = 'issue_date' | 'validity_date'
const DATE_ORDER: DateKey[] = ['issue_date', 'validity_date']

const FULL_ROW: React.CSSProperties = { gridColumn: '1 / -1' }

interface FormPanelProps<F> {
  title: string
  form: F
  formError: string | null
  saveState: SaveState
  failedText?: string
  onChange: (next: F | ((f: F) => F)) => void
  onClearError: () => void
  onSave: () => void
  onDiscard: () => void
}

/**
 * The AA Add / Edit form: the fields of a licence inside the generic ds FormPanel, which
 * owns the inline panel, the phone sheet, the footer and the half-typed-date guard.
 * Mounted with a new key each time it opens, so every field starts from the values it
 * was opened with.
 */
function AAFormPanel({ title, form, formError, saveState, failedText, onChange, onClearError, onSave, onDiscard }: FormPanelProps<AAForm>) {
  const set = <K extends keyof AAForm>(key: K, value: AAForm[K]) => onChange(f => ({ ...f, [key]: value }))
  const text = (key: 'license_no' | 'hs_codes' | 'import_obligation' | 'export_obligation' | 'import_fulfilled' | 'export_fulfilled' | 'notes') => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      set(key, e.target.value)
      if (key === 'license_no') onClearError()
    },
  })

  return (
    <FormPanel
      title={title}
      dateKeys={DATE_ORDER}
      saveLabel="Save licence"
      saveState={saveState}
      failedText={failedText}
      onSave={onSave}
      onDiscard={onDiscard}
    >
      {({ id, dateValidity, dateError }) => (
        <>
          {formError && (
            <div style={FULL_ROW}>
              <Banner kind="error" text={formError} />
            </div>
          )}
          <TextField id={id('license_no')} label="Licence no" required placeholder="AA/XXXXXXXXXX/XXXXXX" {...text('license_no')} />
          <DateInput
            id={id('issue_date')}
            label="Issue date"
            required
            value={form.issue_date}
            error={dateError('issue_date')}
            onValidityChange={dateValidity('issue_date')}
            onChange={iso => {
              set('issue_date', iso)
              onClearError()
            }}
          />
          <DateInput
            id={id('validity_date')}
            label="Validity date"
            required
            value={form.validity_date}
            error={dateError('validity_date')}
            onValidityChange={dateValidity('validity_date')}
            onChange={iso => {
              set('validity_date', iso)
              onClearError()
            }}
          />
          <TextField id={id('hs_codes')} label="HS codes (comma-separated)" placeholder="72081000, 72082000" {...text('hs_codes')} />
          <TextField id={id('import_obligation')} label="Import obligation (₹ CIF)" type="number" step="0.01" placeholder="0.00" {...text('import_obligation')} />
          <TextField id={id('export_obligation')} label="Export obligation (₹ FOB)" type="number" step="0.01" placeholder="0.00" {...text('export_obligation')} />
          <TextField id={id('import_fulfilled')} label="Import fulfilled (₹)" type="number" step="0.01" placeholder="0.00" {...text('import_fulfilled')} />
          <TextField id={id('export_fulfilled')} label="Export fulfilled (₹)" type="number" step="0.01" placeholder="0.00" {...text('export_fulfilled')} />
          <SelectField
            id={id('status')}
            label="Status"
            value={form.status}
            onChange={e => set('status', e.target.value as AAStatus)}
          >
            <option value="active">Active</option>
            <option value="fulfilled">Fulfilled</option>
            <option value="expired">Expired</option>
            <option value="surrendered">Surrendered</option>
          </SelectField>
          <TextField id={id('notes')} label="Notes" placeholder="Optional notes…" {...text('notes')} />
        </>
      )}
    </FormPanel>
  )
}

/** The EPCG Add / Edit form, in the same panel as the AA one. */
function EPCGFormPanel({ title, form, formError, saveState, failedText, onChange, onClearError, onSave, onDiscard }: FormPanelProps<EPCGForm>) {
  const set = <K extends keyof EPCGForm>(key: K, value: EPCGForm[K]) => onChange(f => ({ ...f, [key]: value }))
  const text = (key: 'license_no' | 'duty_saved' | 'export_obligation' | 'export_fulfilled' | 'notes') => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      set(key, e.target.value)
      if (key === 'license_no' || key === 'duty_saved') onClearError()
    },
  })
  const duty = parseFloat(form.duty_saved)

  return (
    <FormPanel
      title={title}
      dateKeys={DATE_ORDER}
      saveLabel="Save licence"
      saveState={saveState}
      failedText={failedText}
      onSave={onSave}
      onDiscard={onDiscard}
    >
      {({ id, dateValidity, dateError }) => (
        <>
          {formError && (
            <div style={FULL_ROW}>
              <Banner kind="error" text={formError} />
            </div>
          )}
          <TextField id={id('license_no')} label="Licence no" required placeholder="EPCG/XXXXXXXXXX" {...text('license_no')} />
          <DateInput
            id={id('issue_date')}
            label="Issue date"
            required
            value={form.issue_date}
            error={dateError('issue_date')}
            onValidityChange={dateValidity('issue_date')}
            onChange={iso => {
              set('issue_date', iso)
              onClearError()
            }}
          />
          <DateInput
            id={id('validity_date')}
            label="Validity / obligation end date"
            value={form.validity_date}
            error={dateError('validity_date')}
            onValidityChange={dateValidity('validity_date')}
            onChange={iso => set('validity_date', iso)}
          />
          <TextField id={id('duty_saved')} label="Duty saved (₹)" type="number" step="0.01" required placeholder="0.00" {...text('duty_saved')} />
          <TextField
            id={id('export_obligation')}
            label="Export obligation (₹)"
            type="number"
            step="0.01"
            placeholder={`Auto-calculated as 6× duty saved: ${Number.isFinite(duty) ? compact(duty * 6) : '—'}`}
            {...text('export_obligation')}
          />
          <TextField id={id('export_fulfilled')} label="Export fulfilled to date (₹)" type="number" step="0.01" placeholder="0.00" {...text('export_fulfilled')} />
          <SelectField
            id={id('obligation_period_years')}
            label="Obligation period (years)"
            value={form.obligation_period_years}
            onChange={e => set('obligation_period_years', e.target.value)}
          >
            <option value="6">6 years (standard)</option>
            <option value="12">12 years (extended for technology)</option>
          </SelectField>
          <SelectField
            id={id('status')}
            label="Status"
            value={form.status}
            onChange={e => set('status', e.target.value as EPCGStatus)}
          >
            <option value="active">Active</option>
            <option value="fulfilled">Fulfilled</option>
            <option value="defaulted">Defaulted</option>
            <option value="extended">Extended</option>
          </SelectField>
          <TextField id={id('notes')} label="Notes" placeholder="Optional notes…" {...text('notes')} />
        </>
      )}
    </FormPanel>
  )
}

// ── Main component ─────────────────────────────────────────────────────────────
export function LicenseTracker({ companyId, canDelete = true }: { companyId: string | null; canDelete?: boolean }) {
  const [tab, setTab]             = useState<'aa' | 'epcg'>('aa')
  // The header Add button's wrapper: the fallback target when a form closes.
  const addRef = useRef<HTMLSpanElement>(null)
  // One save in flight: a ref, so a second click in the same tick is ignored too.
  const savingRef = useRef(false)

  // AA state. `aaFormKey` changes on every open so the panel starts fresh.
  const [aaLicenses, setAALicenses] = useState<AALicense[]>([])
  const [aaLoading, setAALoading]   = useState(true)
  const [showAAForm, setShowAAForm] = useState(false)
  const [aaFormKey, setAAFormKey]   = useState(0)
  const [aaForm, setAAForm]         = useState<AAForm>(BLANK_AA)
  const [aaEditId, setAAEditId]     = useState<string | null>(null)
  const [aaFormError, setAAFormError] = useState<string | null>(null)
  const [aaSaveState, setAASaveState] = useState<SaveState>('idle')
  const aaFocus = useFocusReturn(showAAForm, addRef)

  // EPCG state
  const [epcgLicenses, setEPCGLicenses] = useState<EPCGLicense[]>([])
  const [epcgLoading, setEPCGLoading]   = useState(true)
  const [showEPCGForm, setShowEPCGForm] = useState(false)
  const [epcgFormKey, setEPCGFormKey]   = useState(0)
  const [epcgForm, setEPCGForm]         = useState<EPCGForm>(BLANK_EPCG)
  const [epcgEditId, setEPCGEditId]     = useState<string | null>(null)
  const [epcgFormError, setEPCGFormError] = useState<string | null>(null)
  const [epcgSaveState, setEPCGSaveState] = useState<SaveState>('idle')
  const [aaRefused, setAARefused] = useState(false)
  const [epcgRefused, setEPCGRefused] = useState(false)
  const aaHistory = useCaChanges(companyId, 'aa_licenses', aaLicenses)
  const epcgHistory = useCaChanges(companyId, 'epcg_licenses', epcgLicenses)
  const epcgFocus = useFocusReturn(showEPCGForm, addRef)

  // Load failures, one per tab. The company comes from App's profile; a failed
  // load shows an error, never "No AA/EPCG licences yet" and zero counts.
  const [aaLoadError, setAALoadError]     = useState<string | null>(null)
  const [epcgLoadError, setEPCGLoadError] = useState<string | null>(null)
  // Failed deletes, one per tab; the row stays.
  const [aaDeleteError, setAADeleteError]     = useState<string | null>(null)
  const [epcgDeleteError, setEPCGDeleteError] = useState<string | null>(null)

  // Delete state. The dialog holds the licence that was picked, so the id it deletes
  // is the one it names. One delete in flight, a ref so a second click in the same
  // tick is ignored too.
  const [pendingAA, setPendingAA]     = useState<AALicense | null>(null)
  const [pendingEPCG, setPendingEPCG] = useState<EPCGLicense | null>(null)
  const [deleting, setDeleting]       = useState(false)
  const deletingRef = useRef(false)

  // Only the newest load of a tab may write that tab's state: a response that arrives
  // after the company changed, the view unmounted or Retry was pressed again is ignored.
  const aaLoadSeq = useRef(0)
  const epcgLoadSeq = useRef(0)

  // Shipments linked to a licence (D-16). Read once per company; a failed read says so.
  const { shipments, loadFailed: shipmentsFailed, loading: shipmentsLoading } = useCompanyShipments(companyId)
  const [links, setLinks] = useState<LicenceLink[]>([])
  const [linksLoading, setLinksLoading] = useState(true)
  const [linksFailed, setLinksFailed] = useState(false)
  const linksSeq = useRef(0)
  const [linkTarget, setLinkTarget] = useState<{ kind: 'aa' | 'epcg'; id: string; no: string } | null>(null)
  const [linkBusy, setLinkBusy] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)
  const linkingRef = useRef(false)

  const loadAA = useCallback(async (cid: string) => {
    const seq = ++aaLoadSeq.current
    setAALoading(true)
    setAALoadError(null)
    const { data, error } = await supabase.from('aa_licenses').select('*').eq('company_id', cid).order('validity_date', { ascending: true })
    if (seq !== aaLoadSeq.current) return
    if (error || !data) {
      console.error('aa_licenses load failed', error)
      setAALoadError(AA_LOAD_FAILED)
    } else setAALicenses(data as AALicense[])
    setAALoading(false)
  }, [])

  const loadLinks = useCallback(async (cid: string) => {
    const seq = ++linksSeq.current
    const { data, error } = await supabase
      .from('licence_shipments').select('id, aa_license_id, epcg_license_id, shipment_id').eq('company_id', cid)
    if (seq !== linksSeq.current) return
    if (error || !data) {
      console.error('licence_shipments load failed', error)
      setLinksFailed(true)
    } else {
      setLinksFailed(false)
      setLinks(data as LicenceLink[])
    }
    setLinksLoading(false)
  }, [])

  const loadEPCG = useCallback(async (cid: string) => {
    const seq = ++epcgLoadSeq.current
    setEPCGLoading(true)
    setEPCGLoadError(null)
    const { data, error } = await supabase.from('epcg_licenses').select('*').eq('company_id', cid).order('validity_date', { ascending: true })
    if (seq !== epcgLoadSeq.current) return
    if (error || !data) {
      console.error('epcg_licenses load failed', error)
      setEPCGLoadError(EPCG_LOAD_FAILED)
    } else setEPCGLicenses(data as EPCGLicense[])
    setEPCGLoading(false)
  }, [])

  useEffect(() => {
    const aaSeq = aaLoadSeq
    const epcgSeq = epcgLoadSeq
    const lSeq = linksSeq
    if (companyId) { loadAA(companyId); loadEPCG(companyId); loadLinks(companyId) }
    return () => { aaSeq.current++; epcgSeq.current++; lSeq.current++ }
  }, [companyId, loadAA, loadEPCG, loadLinks])

  // ── AA handlers ──────────────────────────────────────────────────────────────
  const openAAForm = (next: AAForm, id: string | null, trigger: HTMLElement | null = null) => {
    if (savingRef.current) return
    aaFocus.remember(trigger)
    setAAForm(next)
    setAAEditId(id)
    setAAFormError(null)
    setAASaveState('idle')
    setAAFormKey(k => k + 1)
    setShowAAForm(true)
  }

  const closeAAForm = () => {
    setShowAAForm(false)
    setAAForm(BLANK_AA)
    setAAEditId(null)
    setAAFormError(null)
    setAASaveState('idle')
  }

  const handleSaveAA = async () => {
    if (!companyId || savingRef.current) return
    if (!aaForm.license_no.trim() || !aaForm.issue_date || !aaForm.validity_date) {
      setAAFormError(AA_REQUIRED)
      setAASaveState('idle')
      return
    }
    savingRef.current = true
    setAAFormError(null)
    setAADeleteError(null)
    setAASaveState('saving')
    setAARefused(false)
    const payload = {
      company_id: companyId,
      license_no: aaForm.license_no.trim(),
      issue_date: aaForm.issue_date,
      validity_date: aaForm.validity_date,
      hs_codes: aaForm.hs_codes.trim() ? aaForm.hs_codes.split(',').map(h => h.trim()) : null,
      import_obligation: aaForm.import_obligation ? parseFloat(aaForm.import_obligation) : null,
      export_obligation: aaForm.export_obligation ? parseFloat(aaForm.export_obligation) : null,
      import_fulfilled:  parseFloat(aaForm.import_fulfilled)  || 0,
      export_fulfilled:  parseFloat(aaForm.export_fulfilled)  || 0,
      status: aaForm.status,
      notes: aaForm.notes.trim() || null,
    }
    // A failed write keeps the form open with what was typed.
    // RLS filters an update/delete instead of refusing it: no error, 0 rows.
    let failed = false
    try {
      requireWritten(aaEditId
        ? await supabase.from('aa_licenses').update(payload).eq('id', aaEditId).select('id')
        : await supabase.from('aa_licenses').insert(payload).select('id'))
    } catch (error) {
      setAARefused((error as Error).message === NOT_SAVED)
      console.error('aa_licenses save failed', error)
      failed = true
    }
    savingRef.current = false
    if (failed) {
      // The form stays open with every typed value; Retry saving repeats the same input.
      setAASaveState('failed')
      return
    }
    closeAAForm()
    loadAA(companyId)
  }

  const handleEditAA = (l: AALicense, trigger: HTMLElement | null) =>
    openAAForm({
      license_no: l.license_no,
      issue_date: l.issue_date.slice(0, 10),
      validity_date: l.validity_date.slice(0, 10),
      hs_codes: (l.hs_codes ?? []).join(', '),
      import_obligation: l.import_obligation?.toString() ?? '',
      export_obligation: l.export_obligation?.toString() ?? '',
      import_fulfilled: l.import_fulfilled?.toString() ?? '0',
      export_fulfilled: l.export_fulfilled?.toString() ?? '0',
      status: l.status,
      notes: l.notes ?? '',
    }, l.id, trigger)

  // Delete asks first in the ds dialog. RLS filters a delete instead of refusing it,
  // so the write selects 'id' and a result with no rows counts as a failure.
  const confirmDeleteAA = async () => {
    if (!companyId || !pendingAA || deletingRef.current) return
    deletingRef.current = true
    setDeleting(true)
    setAADeleteError(null)
    const id = pendingAA.id
    const { data: deleted, error: writeError } = await supabase.from('aa_licenses').delete().eq('id', id).select('id')
    deletingRef.current = false
    setDeleting(false)
    setPendingAA(null)
    if (writeError || !deleted?.length) {
      console.error('aa_licenses delete failed', writeError)
      setAADeleteError(DELETE_FAILED)
      return
    }
    // The licence open in the form is gone: close the form, and send focus to Add,
    // since the control that opened it no longer exists.
    if (aaEditId === id) {
      aaFocus.forget()
      closeAAForm()
    }
    if (linkTarget?.id === id) setLinkTarget(null)
    loadAA(companyId)
    loadLinks(companyId)
  }

  // ── EPCG handlers ─────────────────────────────────────────────────────────────
  const openEPCGForm = (next: EPCGForm, id: string | null, trigger: HTMLElement | null = null) => {
    if (savingRef.current) return
    epcgFocus.remember(trigger)
    setEPCGForm(next)
    setEPCGEditId(id)
    setEPCGFormError(null)
    setEPCGSaveState('idle')
    setEPCGFormKey(k => k + 1)
    setShowEPCGForm(true)
  }

  const closeEPCGForm = () => {
    setShowEPCGForm(false)
    setEPCGForm(BLANK_EPCG)
    setEPCGEditId(null)
    setEPCGFormError(null)
    setEPCGSaveState('idle')
  }

  const handleSaveEPCG = async () => {
    if (!companyId || savingRef.current) return
    if (!epcgForm.license_no.trim() || !epcgForm.issue_date || !epcgForm.duty_saved) {
      setEPCGFormError(EPCG_REQUIRED)
      setEPCGSaveState('idle')
      return
    }
    savingRef.current = true
    setEPCGFormError(null)
    setEPCGDeleteError(null)
    setEPCGSaveState('saving')
    setEPCGRefused(false)
    const dutySaved = parseFloat(epcgForm.duty_saved)
    const exportObl = epcgForm.export_obligation ? parseFloat(epcgForm.export_obligation) : dutySaved * 6
    const periodYears = parseInt(epcgForm.obligation_period_years) || 6
    const payload = {
      company_id: companyId,
      license_no: epcgForm.license_no.trim(),
      issue_date: epcgForm.issue_date,
      // No end date typed: the issue date plus the obligation period.
      validity_date: epcgForm.validity_date || addYears(epcgForm.issue_date, periodYears),
      duty_saved: dutySaved,
      export_obligation: exportObl,
      export_fulfilled: parseFloat(epcgForm.export_fulfilled) || 0,
      obligation_period_years: periodYears,
      status: epcgForm.status,
      notes: epcgForm.notes.trim() || null,
    }
    // A failed write keeps the form open with what was typed.
    // RLS filters an update/delete instead of refusing it: no error, 0 rows.
    let failed = false
    try {
      requireWritten(epcgEditId
        ? await supabase.from('epcg_licenses').update(payload).eq('id', epcgEditId).select('id')
        : await supabase.from('epcg_licenses').insert(payload).select('id'))
    } catch (error) {
      setEPCGRefused((error as Error).message === NOT_SAVED)
      console.error('epcg_licenses save failed', error)
      failed = true
    }
    savingRef.current = false
    if (failed) {
      setEPCGSaveState('failed')
      return
    }
    closeEPCGForm()
    loadEPCG(companyId)
  }

  const handleEditEPCG = (l: EPCGLicense, trigger: HTMLElement | null) =>
    openEPCGForm({
      license_no: l.license_no,
      issue_date: l.issue_date.slice(0, 10),
      validity_date: l.validity_date.slice(0, 10),
      duty_saved: l.duty_saved?.toString() ?? '',
      export_obligation: l.export_obligation?.toString() ?? '',
      export_fulfilled: l.export_fulfilled?.toString() ?? '0',
      obligation_period_years: l.obligation_period_years?.toString() ?? '6',
      status: l.status,
      notes: l.notes ?? '',
    }, l.id, trigger)

  const confirmDeleteEPCG = async () => {
    if (!companyId || !pendingEPCG || deletingRef.current) return
    deletingRef.current = true
    setDeleting(true)
    setEPCGDeleteError(null)
    const id = pendingEPCG.id
    const { data: deleted, error: writeError } = await supabase.from('epcg_licenses').delete().eq('id', id).select('id')
    deletingRef.current = false
    setDeleting(false)
    setPendingEPCG(null)
    if (writeError || !deleted?.length) {
      console.error('epcg_licenses delete failed', writeError)
      setEPCGDeleteError(DELETE_FAILED)
      return
    }
    if (epcgEditId === id) {
      epcgFocus.forget()
      closeEPCGForm()
    }
    if (linkTarget?.id === id) setLinkTarget(null)
    loadEPCG(companyId)
    loadLinks(companyId)
  }

  // ── Linked shipments ────────────────────────────────────────────────────────────────────
  const linksState: LinksState = linksFailed || shipmentsFailed ? 'failed' : linksLoading || shipmentsLoading ? 'loading' : 'ready'
  const linkedTo = (kind: 'aa' | 'epcg', id: string) => shipmentsLinkedTo(links, shipments, kind, id)
  const openLinks = (kind: 'aa' | 'epcg', id: string, no: string) => {
    setLinkError(null)
    setLinkTarget({ kind, id, no })
  }

  // RLS can refuse a write with no error and no rows, so each write selects 'id' and
  // an empty result counts as a failure.
  const addLink = async (shipmentId: string) => {
    if (!companyId || !linkTarget || linkingRef.current) return
    linkingRef.current = true
    setLinkBusy(true)
    setLinkError(null)
    try {
      requireWritten(await supabase.from('licence_shipments')
        .insert({
          company_id: companyId,
          [linkTarget.kind === 'aa' ? 'aa_license_id' : 'epcg_license_id']: linkTarget.id,
          shipment_id: shipmentId,
        })
        .select('id'))
    } catch (error) {
      console.error('licence_shipments link failed', error)
      setLinkError((error as Error).message === NOT_SAVED ? NOT_SAVED : LINK_FAILED)
    }
    linkingRef.current = false
    setLinkBusy(false)
    loadLinks(companyId)
  }

  const removeLink = async (linkId: string) => {
    if (!companyId || linkingRef.current) return
    linkingRef.current = true
    setLinkBusy(true)
    setLinkError(null)
    const { data: removed, error } = await supabase.from('licence_shipments').delete().eq('id', linkId).select('id')
    if (error || !removed?.length) {
      console.error('licence_shipments unlink failed', error)
      setLinkError(UNLINK_FAILED)
    }
    linkingRef.current = false
    setLinkBusy(false)
    loadLinks(companyId)
  }

  const linksPanel = (kind: 'aa' | 'epcg') => {
    if (!linkTarget || linkTarget.kind !== kind) return null
    const mine = links.filter(l => (kind === 'aa' ? l.aa_license_id : l.epcg_license_id) === linkTarget.id)
    const taken = new Set(links.map(l => l.shipment_id))
    return (
      <LicenceLinksPanel
        key={linkTarget.id}
        title={`Linked shipments for ${linkTarget.no}`}
        rows={mine.map(link => ({ link, shipment: shipments.find(s => s.id === link.shipment_id) ?? null }))}
        available={shipments.filter(s => !taken.has(s.id))}
        loadFailed={shipmentsFailed}
        busy={linkBusy}
        error={linkError}
        onLink={addLink}
        onUnlink={removeLink}
        onClose={() => setLinkTarget(null)}
      />
    )
  }

  const aaLinked = (l: AALicense): ReactNode => (
    <LinkedExportsCell state={linksState} linked={linkedTo('aa', l.id)} licenceNo={l.license_no}
      onManage={() => openLinks('aa', l.id, l.license_no)} />
  )
  const epcgLinked = (l: EPCGLicense): ReactNode => (
    <LinkedExportsCell state={linksState} linked={linkedTo('epcg', l.id)} licenceNo={l.license_no}
      onManage={() => openLinks('epcg', l.id, l.license_no)} />
  )

  // ── Computed stats ────────────────────────────────────────────────────────────
  const aaActive   = aaLicenses.filter(l => l.status === 'active')
  const aaExpiring = aaActive.filter(l => daysUntil(l.validity_date) <= 90)
  const aaExpired  = aaLicenses.filter(l => licenceValidityLabel('aa', l.status, daysUntil(l.validity_date)).text === 'Expired')
  const epcgActive = epcgLicenses.filter(l => l.status === 'active')
  const epcgDuty   = epcgLicenses.reduce((s, l) => s + Number(l.duty_saved), 0)
  const epcgObl    = epcgLicenses.reduce((s, l) => s + Number(l.export_obligation), 0)
  const epcgFulfil = epcgLicenses.reduce((s, l) => s + Number(l.export_fulfilled), 0)

  // While a tab's licences load every stat waits: the strip prints the en dash and no
  // sub-line, never a zero or a claim such as "none expiring soon".
  const aaStats: StatItem[] = [
    { label: 'Active licences', values: [String(aaActive.length)], sub: `${aaLicenses.length} total` },
    { label: 'Expiring in 90 days or less', values: [String(aaExpiring.length)], sub: aaExpiring.length > 0 ? 'action required' : 'none expiring soon' },
    { label: 'Fulfilled', values: [String(aaLicenses.filter(l => l.status === 'fulfilled').length)], sub: 'fully discharged' },
    { label: 'Expired', values: [String(aaExpired.length)], sub: 'need review' },
  ].map(s => ({ ...s, waiting: aaLoading }))

  const epcgStats: StatItem[] = [
    { label: 'Active licences', values: [String(epcgActive.length)], sub: `${epcgLicenses.length} total` },
    { label: 'Total duty saved', values: [compact(epcgDuty)], sub: 'across all licences' },
    { label: 'Export obligation', values: [compact(epcgObl)], sub: '6× duty saved' },
    { label: 'Fulfilled', values: [compact(epcgFulfil)], sub: epcgObl > 0 ? `${pct(epcgFulfil, epcgObl)}% of total obligation` : '—' },
  ].map(s => ({ ...s, waiting: epcgLoading }))

  // ── Ledgers ───────────────────────────────────────────────────────────────────
  const aaRowActions = (l: AALicense): ReactNode => (
    <>
      <Button variant="ghost" size="sm" write aria-label={`Edit ${l.license_no}`} onClick={e => handleEditAA(l, e.currentTarget)}>
        Edit
      </Button>
      {canDelete && (
        <Button variant="ghost" size="sm" write aria-label={`Delete ${l.license_no}`} onClick={() => setPendingAA(l)}>
          Delete
        </Button>
      )}
    </>
  )

  const aaProgress = (label: string, what: 'import' | 'export') => (l: AALicense): ReactNode => {
    const done = what === 'import' ? l.import_fulfilled : l.export_fulfilled
    const total = what === 'import' ? l.import_obligation : l.export_obligation
    const p = pct(done, total)
    const bar = <ProgressBar label={label} percent={p} valueText={`${p}% of the ${what} obligation, ${l.license_no}`} />
    if (what === 'import') return bar
    return (
      <>
        {bar}
        <ExportBasisNote linked={linkedTo('aa', l.id)} obligation={l.export_obligation} ready={linksState === 'ready'} />
      </>
    )
  }

  // Ledger columns in the order of the old table; rows keep the query order.
  const aaColumns: DataColumn<AALicense>[] = [
    { key: 'license_no', header: 'Licence no', nowrap: true, render: l => <>{idCell(l.license_no)}<EnteredBy entries={aaHistory.get(l.id)} /></> },
    { key: 'issue_date', header: 'Issue date', nowrap: true, render: l => <DateText value={l.issue_date} /> },
    { key: 'validity_date', header: 'Valid until', nowrap: true, render: l => <DateText value={l.validity_date} /> },
    { key: 'days_left', header: 'Days left', nowrap: true, render: validityBadge('aa') },
    { key: 'hs_codes', header: 'HS codes', render: hsCodes },
    { key: 'import_obligation', header: 'Import obligation', align: 'right', nowrap: true, render: l => <Money amount={l.import_obligation} currency="INR" /> },
    { key: 'import_pct', header: 'Import %', minWidth: '96px', render: aaProgress('Import', 'import') },
    { key: 'export_obligation', header: 'Export obligation', align: 'right', nowrap: true, render: l => <Money amount={l.export_obligation} currency="INR" /> },
    { key: 'export_pct', header: 'Export %', minWidth: '96px', render: aaProgress('Export', 'export') },
    { key: 'linked_exports', header: 'Linked exports', minWidth: '200px', render: aaLinked },
    { key: 'status', header: 'Status', nowrap: true, render: aaStatusBadge },
    { key: 'actions', header: 'Actions', nowrap: true, stickyEnd: true, render: aaRowActions },
  ]

  const aaCard: CardSpec<AALicense> = {
    title: l => l.license_no,
    titleText: l => l.license_no,
    status: aaStatusBadge,
    lines: [
      { label: 'Issue date', render: l => <DateText value={l.issue_date} /> },
      { label: 'Valid until', render: l => <DateText value={l.validity_date} /> },
      { label: 'Days left', render: validityBadge('aa') },
      { label: 'HS codes', render: hsCodes },
      { label: 'Import obligation', render: l => <Money amount={l.import_obligation} currency="INR" /> },
      { label: 'Import %', render: aaProgress('Import', 'import') },
      { label: 'Export obligation', render: l => <Money amount={l.export_obligation} currency="INR" /> },
      { label: 'Export %', render: aaProgress('Export', 'export') },
      { label: 'Linked exports', render: aaLinked },
    ],
    actions: l => <>{aaRowActions(l)}<EnteredBy entries={aaHistory.get(l.id)} /></>,
  }

  const epcgRowActions = (l: EPCGLicense): ReactNode => (
    <>
      <Button variant="ghost" size="sm" write aria-label={`Edit ${l.license_no}`} onClick={e => handleEditEPCG(l, e.currentTarget)}>
        Edit
      </Button>
      {canDelete && (
        <Button variant="ghost" size="sm" write aria-label={`Delete ${l.license_no}`} onClick={() => setPendingEPCG(l)}>
          Delete
        </Button>
      )}
    </>
  )

  const remainingOf = (l: EPCGLicense) => Math.max(0, Number(l.export_obligation) - Number(l.export_fulfilled))

  const epcgProgress = (l: EPCGLicense): ReactNode => {
    const p = pct(l.export_fulfilled, l.export_obligation)
    return (
      <>
        <ProgressBar label="Export obligation" percent={p} valueText={`${p}% of the export obligation, ${l.license_no}`} />
        <ExportBasisNote linked={linkedTo('epcg', l.id)} obligation={l.export_obligation} ready={linksState === 'ready'} />
      </>
    )
  }

  const epcgColumns: DataColumn<EPCGLicense>[] = [
    { key: 'license_no', header: 'Licence no', nowrap: true, render: l => <>{idCell(l.license_no)}<EnteredBy entries={epcgHistory.get(l.id)} /></> },
    { key: 'issue_date', header: 'Issue date', nowrap: true, render: l => <DateText value={l.issue_date} /> },
    { key: 'validity_date', header: 'Deadline', nowrap: true, render: l => <DateText value={l.validity_date} /> },
    { key: 'days_left', header: 'Days left', nowrap: true, render: validityBadge('epcg') },
    { key: 'duty_saved', header: 'Duty saved', align: 'right', nowrap: true, render: l => <Money amount={l.duty_saved} currency="INR" /> },
    { key: 'export_obligation', header: 'Export obligation', align: 'right', nowrap: true, render: l => <Money amount={l.export_obligation} currency="INR" /> },
    { key: 'export_fulfilled', header: 'Fulfilled', align: 'right', nowrap: true, render: l => <Money amount={l.export_fulfilled} currency="INR" /> },
    { key: 'remaining', header: 'Remaining', align: 'right', nowrap: true, render: l => <Money amount={remainingOf(l)} currency="INR" /> },
    { key: 'progress', header: 'Progress', minWidth: '120px', render: epcgProgress },
    { key: 'linked_exports', header: 'Linked exports', minWidth: '200px', render: epcgLinked },
    { key: 'status', header: 'Status', nowrap: true, render: epcgStatusBadge },
    { key: 'actions', header: 'Actions', nowrap: true, stickyEnd: true, render: epcgRowActions },
  ]

  const epcgCard: CardSpec<EPCGLicense> = {
    title: l => l.license_no,
    titleText: l => l.license_no,
    status: epcgStatusBadge,
    lines: [
      { label: 'Issue date', render: l => <DateText value={l.issue_date} /> },
      { label: 'Deadline', render: l => <DateText value={l.validity_date} /> },
      { label: 'Days left', render: validityBadge('epcg') },
      { label: 'Duty saved', render: l => <Money amount={l.duty_saved} currency="INR" /> },
      { label: 'Export obligation', render: l => <Money amount={l.export_obligation} currency="INR" /> },
      { label: 'Fulfilled', render: l => <Money amount={l.export_fulfilled} currency="INR" /> },
      { label: 'Remaining', render: l => <Money amount={remainingOf(l)} currency="INR" /> },
      { label: 'Progress', render: epcgProgress },
      { label: 'Linked exports', render: epcgLinked },
    ],
    actions: l => <>{epcgRowActions(l)}<EnteredBy entries={epcgHistory.get(l.id)} /></>,
  }

  if (!companyId) {
    return (
      <PageShell>
        <PageHeader title={TITLE} subtitle={DESCRIPTION} />
        <Banner kind="info" text={NO_COMPANY} />
      </PageShell>
    )
  }

  // The one primary action follows the open tab. A tab that failed to load carries none,
  // as on the other money screens: the error and Retry loading come first.
  const addAA = (
    <span ref={addRef} style={{ display: 'contents' }}>
      <Button variant="primary" write leftIcon={<DsIcon icon={Plus} size={16} />} onClick={e => openAAForm(BLANK_AA, null, e.currentTarget)}>
        {ADD_AA}
      </Button>
    </span>
  )
  const addEPCG = (
    <span ref={addRef} style={{ display: 'contents' }}>
      <Button variant="primary" write leftIcon={<DsIcon icon={Plus} size={16} />} onClick={e => openEPCGForm(BLANK_EPCG, null, e.currentTarget)}>
        {ADD_EPCG}
      </Button>
    </span>
  )
  const headerAction = tab === 'aa'
    ? (aaLoadError ? undefined : addAA)
    : (epcgLoadError ? undefined : addEPCG)

  const discardAA = () => {
    if (savingRef.current) return
    closeAAForm()
  }
  const discardEPCG = () => {
    if (savingRef.current) return
    closeEPCGForm()
  }

  const aaPanel = aaLoadError ? (
    <Banner kind="error" text={aaLoadError} onRetry={() => loadAA(companyId)} retryLabel="Retry loading" />
  ) : (
    <>
      {aaDeleteError && <Banner kind="error" text={aaDeleteError} />}
      <div style={{ marginBottom: ds.spacing.lg }}>
        <StatStrip stats={aaStats} label="AA licence totals" />
      </div>

      {showAAForm && (
        <AAFormPanel
          key={aaFormKey}
          title={aaEditId ? 'Edit AA licence' : ADD_AA}
          form={aaForm}
          formError={aaFormError}
          saveState={aaSaveState}
          failedText={aaRefused ? NOT_SAVED : undefined}
          onChange={setAAForm}
          onClearError={() => setAAFormError(null)}
          onSave={handleSaveAA}
          onDiscard={discardAA}
        />
      )}

      {linksPanel('aa')}

      {aaLoading ? (
        <StateLoading />
      ) : aaLicenses.length === 0 ? (
        <EmptyState
          title="No AA licences yet"
          description="Add your DGFT Advance Authorization licences to track import/export obligations and expiry deadlines."
          actionLabel={ADD_AA}
          actionVariant="secondary"
          actionWrite
          onAction={() => openAAForm(BLANK_AA, null)}
        />
      ) : (
        <DataTable label="AA licences" columns={aaColumns} rows={aaLicenses} rowKey={l => l.id} card={aaCard} />
      )}

      <div style={{ marginTop: ds.spacing.md }}>
        <Banner kind="info" text={AA_NOTE} />
      </div>
    </>
  )

  const epcgPanel = epcgLoadError ? (
    <Banner kind="error" text={epcgLoadError} onRetry={() => loadEPCG(companyId)} retryLabel="Retry loading" />
  ) : (
    <>
      {epcgDeleteError && <Banner kind="error" text={epcgDeleteError} />}
      <div style={{ marginBottom: ds.spacing.lg }}>
        <StatStrip stats={epcgStats} label="EPCG licence totals" />
      </div>

      {showEPCGForm && (
        <EPCGFormPanel
          key={epcgFormKey}
          title={epcgEditId ? 'Edit EPCG licence' : ADD_EPCG}
          form={epcgForm}
          formError={epcgFormError}
          saveState={epcgSaveState}
          failedText={epcgRefused ? NOT_SAVED : undefined}
          onChange={setEPCGForm}
          onClearError={() => setEPCGFormError(null)}
          onSave={handleSaveEPCG}
          onDiscard={discardEPCG}
        />
      )}

      {linksPanel('epcg')}

      {epcgLoading ? (
        <StateLoading />
      ) : epcgLicenses.length === 0 ? (
        <EmptyState
          title="No EPCG licences yet"
          description="Add your DGFT EPCG licences to track the 6× export obligation and avoid interest penalties (15% p.a. on duty saved)."
          actionLabel={ADD_EPCG}
          actionVariant="secondary"
          actionWrite
          onAction={() => openEPCGForm(BLANK_EPCG, null)}
        />
      ) : (
        <DataTable label="EPCG licences" columns={epcgColumns} rows={epcgLicenses} rowKey={l => l.id} card={epcgCard} />
      )}

      <div style={{ marginTop: ds.spacing.md }}>
        <Banner kind="info" text={EPCG_NOTE} />
      </div>
    </>
  )

  return (
    <PageShell>
      <PageHeader title={TITLE} subtitle={DESCRIPTION} action={headerAction} />

      <Tabs index={tab === 'aa' ? 0 : 1} onChange={i => setTab(i === 0 ? 'aa' : 'epcg')}>
        <TabList>
          <Tab>Advance Authorization (AA)</Tab>
          <Tab>EPCG licences</Tab>
        </TabList>
        <TabPanels>
          <TabPanel>{tab === 'aa' && aaPanel}</TabPanel>
          <TabPanel>{tab === 'epcg' && epcgPanel}</TabPanel>
        </TabPanels>
      </Tabs>

      <ConfirmDialog
        open={pendingAA !== null}
        title="Delete this AA licence?"
        body={`This removes ${pendingAA?.license_no ?? ''} from your AA licences. It can't be undone.`}
        confirmLabel="Delete licence"
        keepLabel="Keep licence"
        pending={deleting}
        onConfirm={confirmDeleteAA}
        onKeep={() => setPendingAA(null)}
      />
      <ConfirmDialog
        open={pendingEPCG !== null}
        title="Delete this EPCG licence?"
        body={`This removes ${pendingEPCG?.license_no ?? ''} from your EPCG licences. It can't be undone.`}
        confirmLabel="Delete licence"
        keepLabel="Keep licence"
        pending={deleting}
        onConfirm={confirmDeleteEPCG}
        onKeep={() => setPendingEPCG(null)}
      />
    </PageShell>
  )
}
