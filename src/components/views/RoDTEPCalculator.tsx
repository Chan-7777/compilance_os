import { useState, useEffect, useRef, type ReactNode } from 'react'
import { colors, spacing, borderRadius } from '@theme/index'
import { ds } from '@theme/ds'
import { formatMoneyCompact } from '@/lib/money'
import { PAGE_TITLES } from '@/components/page-titles'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DataTable, type CardSpec, type DataColumn } from '@/components/ds/DataTable'
import { EmptyState } from '@/components/ds/EmptyState'
import { TextField } from '@/components/ds/Field'
import { Money, Num } from '@/components/ds/Num'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { StateLoading } from '@/components/ds/Skeleton'
import { StatStrip, type StatItem } from '@/components/ds/StatStrip'
import { statusTone, type Tone } from '@/components/ds/status-tone'
import { useConfirm } from '@/components/ds/use-confirm'
import {
  fetchRodtepRateDetailed, backfillRodtepRates, bulkImportShippingBills,
  parseCSV, csvToShippingBills, buildRodtepClaimCSV, downloadTextFile, updateRodtepClaimStatus,
  checkHSMismatch, fetchShipmentLineFigures,
} from '@/lib/api'
import type { RodtepMatchType, RodtepClaimStatus, BulkImportResult } from '@/lib/api'
import { buildClaimRows, summariseClaims, isNotCovered, deadlineLabel, NOT_COVERED_NOTE, type ClaimRow } from '@/lib/rodtep-claims'
import { NOTIF60_NOTE, noRodtepRateReason, rodtepResultView, type RodtepResultView } from '@/lib/rodtep'
import { generateRoDTEPReport } from '@/lib/rodtep-report'
import { supabase } from '@/lib/supabase'
import type { CompanyProfile } from '@/types'

export interface RoDTEPCalculatorProps {
  companyProfile: CompanyProfile
  /** From the signed-in profile App already holds; null when there is none. */
  companyId: string | null
}

interface ShipmentRow {
  id: string
  name: string
  hs_code: string | null
  shipment_value: number | null
  value_currency: string | null
  shipping_bill_no: string | null
  date: string
  rodtep_rate: number | null
  rodtep_match_type: RodtepMatchType | null
  rodtep_claimed: boolean
  rodtep_claim_status: RodtepClaimStatus | null
  rodtep_claim_note: string | null
}

type ShipmentRodtep = ClaimRow<ShipmentRow>

function formatINR(v: number): string {
  if (v >= 1_00_00_000) return `₹${(v / 1_00_00_000).toFixed(2)} Cr`
  if (v >= 1_00_000) return `₹${(v / 1_00_000).toFixed(2)} L`
  return `₹${v.toLocaleString('en-IN')}`
}

const DESCRIPTION = 'See the RoDTEP you have not claimed on your shipping bills and record each claim.'
const IMPORT_LABEL = 'Import shipping bills (CSV)'
const NO_COMPANY = 'Sign in and complete your company profile to see your shipping bills.'
const LOAD_FAILED = "Couldn't load your shipping bills."
const EMPTY_BODY =
  'No shipping bills on file yet. Import a CSV of your last 12–24 months of shipping bills (from ICEGATE, your CHA, or Tally) to see everything you have not claimed — in one pass.'

// Stat figures are whole rupees in lakh / crore form; rows show the full amount.
const compact = (n: number) => formatMoneyCompact(n, 'INR', { maximumFractionDigits: 0 })
const billCount = (n: number) => `${n} shipping bill${n !== 1 ? 's' : ''}`

function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      style={{
        margin: `0 0 ${ds.spacing.md}`,
        fontFamily: ds.fontFamily.ui,
        fontSize: ds.fontSize.heading,
        fontWeight: ds.fontWeight.strong,
        lineHeight: ds.lineHeight.tight,
        color: ds.colors.text,
      }}
    >
      {children}
    </h2>
  )
}

/** The import result as the lines of one ok Banner: the counts, then the optional notes. */
function importSummary(r: BulkImportResult): string {
  const main =
    `${r.inserted} new, ${r.updated} updated shipment${r.updated !== 1 ? 's' : ''}` +
    (r.linked > 0 ? `, ${r.linked} invoice${r.linked !== 1 ? 's' : ''} linked` : '') +
    ` → ${compact(r.totalEntitlementINR)} entitlement on these bills` +
    (r.skippedDuplicates > 0 ? ` · ${r.skippedDuplicates} repeated in the file` : '') +
    ` · ${r.byMatchType.exact} exact / ${r.byMatchType.prefix} estimated / ${r.byMatchType.default} not in schedule`
  const notes = [
    r.iecUnchecked > 0 ? `${r.iecUnchecked} row${r.iecUnchecked !== 1 ? 's' : ''} had no IEC to check.` : '',
    r.invoiceNotFound > 0
      ? `${r.invoiceNotFound} row${r.invoiceNotFound !== 1 ? 's' : ''} named an invoice that matched no issued commercial invoice (check the number and date).`
      : '',
  ].filter(Boolean)
  return notes.length ? `${main}\n${notes.join(' ')}` : main
}


const PRESETS = [
  { label: '₹5L',  value: 500_000 },
  { label: '₹10L', value: 1_000_000 },
  { label: '₹50L', value: 5_000_000 },
  { label: '₹1Cr', value: 10_000_000 },
]

// iec, gstin, invoice_no and invoice_date are optional. With them, a bill whose
// invoice was made in ComplianceOS updates that invoice's shipment.
const CSV_TEMPLATE = `shipping_bill_no,sb_date,hs_code,description,fob_value,currency,destination,buyer,iec,gstin,invoice_no,invoice_date
1234567,15/03/2026,72081000,Hot-rolled steel coils,45000,USD,EU,Muller Stahl GmbH,,,,
1234890,02/04/2026,61091000,Cotton T-shirts,12000,EUR,EU,Textil Nord AB,,,,`

// ── Audit-trail badge: tells the customer how much to trust the number ──
const MATCH_META: Record<RodtepMatchType, { label: string; hint: string }> = {
  exact:   { label: 'Exact match',     hint: '8-digit HS code found in Appendix 4R. Filing-ready.' },
  prefix:  { label: 'Estimated',       hint: 'No 8-digit row — rate taken from the same 6-digit sub-heading. Confirm the exact RITC with your CHA before filing.' },
  default: { label: 'Not in schedule', hint: 'HS code not found in Appendix 4R. 0.5% placeholder shown — do NOT file on this figure.' },
}

// The colour meaning of the old badges, on the four ds tones: green stays green, amber stays
// amber, red stays red. A looked-up line with no rate (NIL, per-unit, outside its window) is
// 'muted' and so neutral, never the success colour.
const MATCH_TONE: Record<RodtepMatchType, Tone> = { exact: 'success', prefix: 'warning', default: 'danger' }
const VIEW_TONE: Record<RodtepResultView['tone'], Tone> = { success: 'success', amber: 'warning', danger: 'danger', muted: 'neutral' }

function MatchBadge({ type, view }: { type: RodtepMatchType | null | undefined; view?: RodtepResultView }) {
  const key = type ?? 'default'
  const meta = MATCH_META[key]
  const look = view
    ? { variant: VIEW_TONE[view.tone], label: view.badge, hint: view.hint ?? meta.hint }
    : { variant: MATCH_TONE[key], label: meta.label, hint: meta.hint }
  return (
    <span title={look.hint} style={{ cursor: 'help' }}>
      <Badge variant={look.variant}>{look.label}</Badge>
    </span>
  )
}

const STATUS_LABELS: Record<RodtepClaimStatus, string> = {
  unclaimed: 'Unclaimed',
  filed: 'Filed',
  credited: 'Credited',
  rejected: 'Rejected',
}

export function RoDTEPCalculator({ companyProfile, companyId }: RoDTEPCalculatorProps) {
  const [hsCode, setHsCode] = useState('')
  const [exportValue, setExportValue] = useState(1_000_000)
  const [result, setResult] = useState<{ rate: number; entitlement: number; matchType: RodtepMatchType; matchedHs: string | null; noRate?: string; view: RodtepResultView } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Claim tracker state
  const [shipments, setShipments] = useState<ShipmentRodtep[]>([])
  // Loading from the first render when there is a company to read, so no frame shows zeros.
  const [trackLoading, setTrackLoading] = useState(companyId !== null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [backfilled, setBackfilled] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [noteFor, setNoteFor] = useState<string | null>(null)
  const [noteText, setNoteText] = useState('')
  const [showAll, setShowAll] = useState(false)
  // Set when a status write fails; cleared by the next status action.
  const [statusError, setStatusError] = useState<string | null>(null)
  const { confirm, dialog: confirmDialog } = useConfirm()

  // Import state
  const fileRef = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<BulkImportResult | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  const chapter = parseInt(hsCode.replace(/\D/g, '').slice(0, 2), 10)
  const notif60 = !isNaN(chapter) && chapter >= 25

  // A line with no rate (NIL, per-unit, outside its window) is not shown in success green.
  const resultFg = result?.view.tone === 'success' ? colors.surfaces.successText : colors.text

  async function handleCalculate() {
    const digits = hsCode.replace(/\D/g, '')
    if (digits.length < 4) { setError('Enter at least a 4-digit HS code'); return }
    if (exportValue <= 0) { setError('Enter a valid export value'); return }
    setError(null)
    setLoading(true)
    try {
      const r = await fetchRodtepRateDetailed(hsCode)
      const today = new Date().toISOString().slice(0, 10)
      const noRate = noRodtepRateReason(r, today)
      const view = rodtepResultView(r, today)
      const entitlement = view.showCalculation ? Math.round(exportValue * (r.rate / 100)) : 0
      setResult({ rate: r.rate, entitlement, matchType: r.matchType, matchedHs: r.matchedHs, noRate, view })
    } catch {
      setError('Could not fetch RoDTEP rate. Check your connection.')
    } finally {
      setLoading(false)
    }
  }

  async function loadShipments(cid: string) {
    setTrackLoading(true)
    setLoadError(null)
    try {
      // Same rows the Dashboard reads (no row limit beyond PostgREST's own).
      // A RoDTEP claim needs a shipping bill; buildClaimRows drops the rest.
      const { data, error } = await supabase
        .from('shipments')
        .select('id, name, hs_code, shipment_value, value_currency, shipping_bill_no, date, rodtep_rate, rodtep_match_type, rodtep_claimed, rodtep_claim_status, rodtep_claim_note')
        .eq('company_id', cid)
        .not('shipping_bill_no', 'is', null)
        .order('date', { ascending: false })
      if (error || !data) throw error ?? new Error('no data')
      // Shipments with an issued commercial invoice are valued per invoice
      // line; the rest keep the single-HS figure.
      const figures = await fetchShipmentLineFigures(data.map((s: ShipmentRow) => ({ id: s.id, date: s.date })))
        .catch(() => new Map<string, never>())
      setShipments(buildClaimRows(data as ShipmentRow[], figures))
    } catch {
      // Never fall through to the "no shipping bills" empty state: that would
      // tell an exporter with bills on file that they have none.
      setLoadError(LOAD_FAILED)
    } finally {
      setTrackLoading(false)
    }
  }

  // Backfill any shipments missing a cached rate, then load. The company comes
  // from App's profile: a second lookup here used to fail silently and show
  // "0 shipping bills" while the Dashboard showed the real figure.
  useEffect(() => {
    if (!companyId) return
    let cancelled = false
    async function init(cid: string) {
      setTrackLoading(true)
      try {
        const n = await backfillRodtepRates(cid)
        if (!cancelled && n > 0) setBackfilled(n)
      } catch { /* backfill is best-effort */ }
      if (!cancelled) await loadShipments(cid)
    }
    init(companyId)
    return () => { cancelled = true }
  }, [companyId])

  /**
   * Run the HS-vs-description check before a claim is marked filed.
   *
   * "HS code on the shipping bill did not match the invoice description" is
   * the rejection reason already sitting in this table. The detector that
   * catches it existed and was deployed, but lived on another screen and was
   * never consulted here — so the rejection was only ever recorded after the
   * fact, never prevented. This is the gate it was missing.
   */
  async function confirmedDespiteHsMismatch(s: ShipmentRodtep): Promise<boolean> {
    if (!s.hs_code || !s.name) return true
    try {
      const result = await checkHSMismatch({ hsCode: s.hs_code, productDescription: s.name })
      if (!result.mismatch || result.risk === 'clear') return true
      const suggested = result.suggestedCodes?.[0]
      // Only the confirm button answers yes; Keep, Escape and leaving the screen answer no.
      return confirm({
        title: 'HS code may not match the goods description',
        body:
          `${s.hs_code} - "${s.name}"\n\n` +
          `${result.summary}\n` +
          (suggested ? `\nSuggested: ${suggested.code}\n` : '') +
          `\nThis is the mismatch that gets RoDTEP claims rejected. File anyway?`,
        confirmLabel: 'Mark as filed',
        keepLabel: 'Check HS code first',
        confirmVariant: 'primary',
      })
    } catch {
      // Never block filing because the checker is unavailable — the exporter
      // has a deadline and this is advisory.
      return true
    }
  }

  async function handleStatus(shipmentId: string, status: RodtepClaimStatus, note?: string) {
    if (status === 'filed') {
      const shipment = shipments.find(s => s.id === shipmentId)
      setBusyId(shipmentId)
      const proceed = shipment ? await confirmedDespiteHsMismatch(shipment) : true
      setBusyId(null)
      if (!proceed) return
    }
    setBusyId(shipmentId)
    setStatusError(null)
    try {
      await updateRodtepClaimStatus(shipmentId, status, note)
      setShipments(prev => prev.map(s => s.id === shipmentId
        ? { ...s, rodtep_claim_status: status, rodtep_claimed: status === 'filed' || status === 'credited', rodtep_claim_note: note ?? null }
        : s))
      setNoteFor(null); setNoteText('')
    } catch (error) {
      // The row keeps its old status (the update above is skipped) and any typed reason stays.
      // The database error goes to the console only; the screen shows a fixed sentence.
      console.error('rodtep claim status write failed', error)
      const sb = shipments.find(s => s.id === shipmentId)?.shipping_bill_no ?? ''
      setStatusError(`Couldn't save the claim status for SB ${sb}. Nothing was changed; try again.`)
    } finally {
      setBusyId(null)
    }
  }

  async function handleFile(file: File) {
    if (!companyId) { setImportError('Sign in and complete your company profile first.'); return }
    setImporting(true); setImportError(null); setImportResult(null)
    try {
      const text = await file.text()
      const { bills, missing } = csvToShippingBills(parseCSV(text))
      if (missing.length) { setImportError(`Could not find column(s): ${missing.join(', ')}. Download the template to see the expected headers.`); return }
      const res = await bulkImportShippingBills(bills, companyId)
      setImportResult(res)
      await loadShipments(companyId)
    } catch (e: any) {
      setImportError(e?.message ?? 'Import failed')
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function handleClaimFile() {
    // A per-line shipment's default-rate lines are written as not claimable.
    const rows = filingReady.map(r => ({
      ...r,
      hs_code: r.hs_code ?? '',
      shipment_value: r.shipment_value ?? 0,
      value_currency: r.value_currency ?? '',
    }))
    if (rows.length === 0) return
    const csv = buildRodtepClaimCSV(rows, companyProfile)
    downloadTextFile(`rodtep-claim-register-${new Date().toISOString().slice(0, 10)}.csv`, csv)
  }

  // Open = unclaimed + rejected (money not yet received). Filing-ready leaves
  // out rejected claims, default rates and exports past the notified window.
  const { open: unclaimed, filingReady, totalOpenInr: totalUnclaimed, totalFilingReadyInr: totalFilingReady } = summariseClaims(shipments)
  const needsReview = unclaimed.filter(s => (s.line_rodtep
    ? s.line_rodtep.lines.some(l => l.matchType === 'default')
    : s.rodtep_match_type === 'default'))
  const rejected = shipments.filter(s => s.rodtep_claim_status === 'rejected')
  const notCoveredCount = unclaimed.filter(s => isNotCovered(s.date)).length
  const creditedRows = shipments.filter(s => s.rodtep_claim_status === 'credited')
  const credited = creditedRows.reduce((sum, s) => sum + (s.entitlement ?? 0), 0)
  const rejectedTotal = rejected.reduce((sum, s) => sum + (s.entitlement ?? 0), 0)
  const urgentCount = unclaimed.filter(s => {
    const dl = deadlineLabel(s.date)
    return dl.daysLeft <= 90 && !dl.passed && !isNotCovered(s.date)
  }).length
  const visibleRows = showAll ? unclaimed : unclaimed.slice(0, 12)

  // While the bills load every stat waits: the strip prints the en dash, never ₹0.
  const stats: StatItem[] = [
    { label: 'Unclaimed RoDTEP', values: [compact(totalUnclaimed)], sub: `across ${billCount(unclaimed.length)}` },
    { label: 'Filing-ready', values: [compact(totalFilingReady)], sub: billCount(filingReady.length) },
    { label: 'Credited to date', values: [compact(credited)], sub: billCount(creditedRows.length) },
    { label: 'Rejected', values: [compact(rejectedTotal)], sub: billCount(rejected.length) },
  ].map(s => ({ ...s, waiting: trackLoading }))

  // The sentences that tell the exporter what to do next, one per line of one warning.
  const sentences = [
    urgentCount > 0 ? `${urgentCount} estimated filing date${urgentCount > 1 ? 's' : ''} within 90 days` : '',
    rejected.length > 0 ? `${rejected.length} rejected — needs escalation, not filing-ready` : '',
    needsReview.length > 0 ? `${needsReview.length} not in schedule — manual check` : '',
    notCoveredCount > 0 ? `${notCoveredCount} dated after the scheme window — not filing-ready` : '',
  ].filter(Boolean)

  const openFilePicker = () => { if (!importing) fileRef.current?.click() }

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '10px 14px',
    backgroundColor: colors.white, border: `1px solid ${colors.border}`,
    borderRadius: borderRadius.md, color: colors.text,
    fontSize: '0.875rem', fontFamily: "'JetBrains Mono', monospace",
    outline: 'none', boxSizing: 'border-box' as const,
  }

  const labelStyle: React.CSSProperties = {
    fontSize: '0.625rem', fontWeight: 600, color: colors.textMuted,
    textTransform: 'uppercase' as const, letterSpacing: 1,
    display: 'block', marginBottom: spacing.xs,
  }

  const primaryBtn: React.CSSProperties = {
    padding: '8px 18px', backgroundColor: colors.accent, color: colors.white,
    border: 'none', borderRadius: borderRadius.md, fontSize: '0.8rem',
    fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
  }
  const ghostBtn: React.CSSProperties = {
    ...primaryBtn, backgroundColor: 'transparent', color: colors.textMuted,
    border: `1px solid ${colors.border}`, fontWeight: 500,
  }

  // ── The claim ledger: the same fields as the rows it replaces, one column each ──
  const hsCell = (s: ShipmentRodtep): ReactNode => (s.hs_code ? <Num>{s.hs_code}</Num> : null)

  const rateCell = (s: ShipmentRodtep): ReactNode =>
    s.line_rodtep ? (
      `${s.line_rodtep.lines.length} invoice lines, rate per line${s.line_rodtep.complete ? '' : ' (some lines have no figure)'}`
    ) : (
      <span style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: ds.spacing.sm }}>
        <Num>{s.rodtep_rate}%</Num>
        <MatchBadge type={s.rodtep_match_type} />
      </span>
    )

  const entitlementCell = (s: ShipmentRodtep): ReactNode => <Money amount={s.entitlement} currency="INR" />

  // The estimated filing date, or why there is none. Urgency is a heavier word, never colour alone.
  const deadlineCell = (s: ShipmentRodtep): ReactNode => {
    if (isNotCovered(s.date)) {
      return <span style={{ color: ds.colors.status.breach.text, fontWeight: ds.fontWeight.strong }}>{NOT_COVERED_NOTE}</span>
    }
    const dl = deadlineLabel(s.date)
    const urgent = !dl.passed && dl.daysLeft <= 90
    return (
      <span
        title={dl.title}
        style={{
          cursor: 'help',
          color: urgent ? ds.colors.status.needs.text : ds.colors.textMuted,
          fontWeight: urgent ? ds.fontWeight.strong : ds.fontWeight.regular,
        }}
      >
        {dl.text}
      </span>
    )
  }

  const statusCell = (s: ShipmentRodtep): ReactNode => {
    const st = s.rodtep_claim_status ?? 'unclaimed'
    return (
      <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: ds.spacing.xs }}>
        <Badge variant={statusTone(st)}>{STATUS_LABELS[st]}</Badge>
        {st === 'rejected' && s.rodtep_claim_note && noteFor !== s.id && (
          <span style={{ fontSize: ds.fontSize.caption, color: ds.colors.status.breach.text, overflowWrap: 'anywhere' }}>
            Rejection: {s.rodtep_claim_note}
          </span>
        )}
      </span>
    )
  }

  const rowActions = (s: ShipmentRodtep): ReactNode => {
    const busy = busyId === s.id
    const sb = s.shipping_bill_no ?? ''
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.xs }}>
          <Button variant="ghost" size="sm" write disabled={busy} aria-label={`Mark SB ${sb} as filed`} onClick={() => handleStatus(s.id, 'filed')}>
            Mark filed
          </Button>
          <Button variant="ghost" size="sm" write disabled={busy} aria-label={`Mark SB ${sb} as credited`} onClick={() => handleStatus(s.id, 'credited')}>
            Mark credited
          </Button>
          <Button
            variant="ghost" size="sm" write disabled={busy}
            aria-label={`Mark SB ${sb} as rejected`}
            aria-expanded={noteFor === s.id}
            onClick={() => { setNoteFor(noteFor === s.id ? null : s.id); setNoteText(s.rodtep_claim_note ?? '') }}
          >
            Mark rejected
          </Button>
        </div>
        {noteFor === s.id && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: ds.spacing.sm, minWidth: '240px' }}>
            <div style={{ width: '100%' }}>
              <TextField
                id={`rodtep-reason-${s.id}`}
                label="Rejection reason"
                placeholder="ICEGATE rejection reason / query text (so we can help you rectify it)"
                value={noteText}
                onChange={e => setNoteText(e.target.value)}
              />
            </div>
            <Button variant="secondary" size="sm" write disabled={busy} onClick={() => handleStatus(s.id, 'rejected', noteText)}>
              Save reason
            </Button>
          </div>
        )}
      </div>
    )
  }

  const columns: DataColumn<ShipmentRodtep>[] = [
    { key: 'shipment', header: 'Shipment', minWidth: '140px', render: s => s.name },
    { key: 'sb_no', header: 'SB no', nowrap: true, render: s => (s.shipping_bill_no ? <span className="ds-id" title={s.shipping_bill_no} style={{ maxWidth: '120px' }}>{s.shipping_bill_no}</span> : null) },
    { key: 'hs_code', header: 'HS code', nowrap: true, render: hsCell },
    { key: 'rate', header: 'Rate', render: rateCell },
    { key: 'entitlement', header: 'Entitlement', align: 'right', nowrap: true, render: entitlementCell },
    { key: 'deadline', header: 'Filing deadline', minWidth: '180px', render: deadlineCell },
    { key: 'status', header: 'Status', render: statusCell },
    { key: 'actions', header: 'Actions', stickyEnd: true, render: rowActions },
  ]

  const card: CardSpec<ShipmentRodtep> = {
    title: s => s.shipping_bill_no,
    titleText: s => s.shipping_bill_no ?? '',
    status: statusCell,
    lines: [
      { label: 'Shipment', render: s => s.name },
      { label: 'HS code', render: hsCell },
      { label: 'Rate', render: rateCell },
      { label: 'Entitlement', render: entitlementCell },
      { label: 'Filing deadline', render: deadlineCell },
    ],
    actions: rowActions,
  }

  // The header download shows its count only once the bills have loaded: a count
  // taken before the read would claim there is nothing to file.
  const ready = companyId !== null && !(trackLoading || loadError !== null)
  return (
    <PageShell>
      <PageHeader
        title={PAGE_TITLES.rodtep}
        subtitle={DESCRIPTION}
        action={
          <Button variant="primary" disabled={!ready || filingReady.length === 0} onClick={handleClaimFile}>
            {ready ? `Download claim register (CSV) · ${filingReady.length}` : 'Download claim register (CSV)'}
          </Button>
        }
      />

      {/* ── Look-back audit summary ── */}
      <section aria-labelledby="rodtep-summary-heading" style={{ marginBottom: ds.spacing.lg }}>
        <SectionHeading id="rodtep-summary-heading">Unclaimed RoDTEP across your export history</SectionHeading>

        {!companyId ? (
          <Banner kind="info" text={NO_COMPANY} />
        ) : loadError ? (
          <Banner kind="error" text={loadError} onRetry={() => loadShipments(companyId)} retryLabel="Retry loading" />
        ) : (
          <>
            <div style={{ marginBottom: ds.spacing.md }}>
              <StatStrip stats={stats} label="RoDTEP claim totals" />
            </div>
            {!trackLoading && sentences.length > 0 && <Banner kind="warn" text={sentences.join('\n')} />}
            {!trackLoading && backfilled != null && (
              <p style={{ margin: `0 0 ${ds.spacing.md}`, fontSize: ds.fontSize.body, color: ds.colors.textMuted }}>
                {backfilled} shipment{backfilled > 1 ? 's' : ''} had no cached rate — fixed on load
              </p>
            )}
          </>
        )}

        <div style={{ display: 'flex', gap: ds.spacing.sm, flexWrap: 'wrap', marginBottom: ds.spacing.md }}>
          <Button variant="secondary" write disabled={importing} onClick={openFilePicker}>
            {importing ? 'Importing…' : IMPORT_LABEL}
          </Button>
          <Button variant="ghost" onClick={() => downloadTextFile('shipping-bills-template.csv', CSV_TEMPLATE)}>
            Download template (CSV)
          </Button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }} />
        </div>

        {importError && <Banner kind="error" text={importError} />}
        {importResult && (
          <>
            <Banner kind="ok" text={importSummary(importResult)} />
            {importResult.rejected.length > 0 && (
              <ul style={{ margin: `0 0 ${ds.spacing.md}`, paddingLeft: ds.spacing.lg, color: ds.colors.status.breach.text, fontSize: ds.fontSize.body }}>
                {importResult.rejected.slice(0, 5).map((e, i) => <li key={i}>Row {e.row}: {e.reason}</li>)}
                {importResult.rejected.length > 5 && <li>…and {importResult.rejected.length - 5} more</li>}
              </ul>
            )}
          </>
        )}

        {companyId && !loadError && (trackLoading ? (
          <StateLoading />
        ) : shipments.length === 0 ? (
          <EmptyState
            title="No shipping bills yet"
            description={EMPTY_BODY}
            actionLabel={IMPORT_LABEL}
            actionVariant="secondary"
            actionWrite
            onAction={openFilePicker}
          />
        ) : (
          <>
            {statusError && <Banner kind="error" text={statusError} />}
            {unclaimed.length > 0 && (
              <>
                <DataTable label="RoDTEP claims" columns={columns} rows={visibleRows} rowKey={s => s.id} card={card} />
                {unclaimed.length > 12 && (
                  <div style={{ marginTop: ds.spacing.md }}>
                    <Button variant="secondary" size="sm" onClick={() => setShowAll(v => !v)}>
                      {showAll ? 'Show fewer shipping bills' : `Show all ${unclaimed.length} shipping bills`}
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        ))}
      </section>

      {/* ── Single-shipment calculator ── */}
      <div style={{ marginBottom: spacing.xl }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, marginBottom: spacing.xs, color: colors.text }}>
          RoDTEP Recovery Calculator
        </h2>
        <p style={{ color: colors.textMuted, fontSize: '0.875rem', margin: 0 }}>
          Enter your HS code and FOB export value to estimate entitlement for a single shipment.
        </p>
      </div>

      <div style={{ backgroundColor: colors.surface, borderRadius: borderRadius.lg, border: `1px solid ${colors.border}`, padding: spacing.lg, marginBottom: spacing.lg }}>
        <div style={{ marginBottom: spacing.md }}>
          <label style={labelStyle}>HS Code (4–8 digits)</label>
          <input
            type="text" placeholder="e.g. 72081000" value={hsCode}
            onChange={e => { setHsCode(e.target.value); setResult(null); setError(null) }}
            maxLength={10} style={inputStyle}
          />
          {notif60 && (
            <div style={{ fontSize: '0.7rem', color: colors.status.pending, marginTop: 4 }}>
              Chapter {chapter}: half this rate for let-export dates 23 Feb – 22 Mar 2026 (Notification 60/2025-26)
            </div>
          )}
        </div>

        <div style={{ marginBottom: spacing.md }}>
          <label style={labelStyle}>Export Value — FOB (₹)</label>
          <input type="number" value={exportValue} onChange={e => { setExportValue(Number(e.target.value) || 0); setResult(null) }} style={{ ...inputStyle, maxWidth: 240 }} />
          <div style={{ display: 'flex', gap: spacing.xs, marginTop: spacing.xs, flexWrap: 'wrap' as const }}>
            {PRESETS.map(p => (
              <button key={p.value} onClick={() => { setExportValue(p.value); setResult(null) }} style={{
                padding: '4px 10px', borderRadius: borderRadius.sm, fontSize: '0.625rem', fontWeight: 600,
                border: `1px solid ${exportValue === p.value ? colors.accent : colors.border}`,
                backgroundColor: exportValue === p.value ? colors.accentSurface : 'transparent',
                color: exportValue === p.value ? colors.surfaces.infoText : colors.textMuted,
                cursor: 'pointer', fontFamily: "'JetBrains Mono', monospace",
              }}>
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {error && <div style={{ fontSize: '0.8rem', color: colors.status.error, marginBottom: spacing.sm }}>{error}</div>}

        <button onClick={handleCalculate} disabled={loading} style={{ ...primaryBtn, padding: '10px 24px', fontSize: '0.875rem', opacity: loading ? 0.7 : 1, cursor: loading ? 'not-allowed' : 'pointer' }}>
          {loading ? 'Fetching rate…' : 'Calculate Entitlement'}
        </button>
      </div>

      {result && (
        <div style={{ backgroundColor: result.view.tone === 'success' ? colors.surfaces.successBg : colors.surface, borderRadius: borderRadius.lg, border: `2px solid ${result.view.tone === 'success' ? `${colors.status.success}66` : colors.border}`, padding: spacing.lg }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.5px', color: resultFg }}>
              Estimated Entitlement
            </div>
            <MatchBadge type={result.matchType} view={result.view} />
          </div>
          <div style={{ display: 'flex', gap: spacing.xl, flexWrap: 'wrap' as const, marginBottom: spacing.md }}>
            <div>
              <div style={{ fontSize: '2.25rem', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color: resultFg, lineHeight: 1.1 }}>
                {formatINR(result.entitlement)}
              </div>
              <div style={{ fontSize: '0.75rem', color: resultFg, marginTop: 2 }}>
                Unclaimed RoDTEP on {formatINR(exportValue)} export value
              </div>
            </div>
            <div>
              <div style={{ fontSize: '2.25rem', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color: colors.text, lineHeight: 1.1 }}>
                {result.view.rateText}
              </div>
              <div style={{ fontSize: '0.75rem', color: colors.textMuted, marginTop: 2 }}>
                RoDTEP rate · Appendix 4R{result.matchedHs ? ` · row ${result.matchedHs}` : ''}
              </div>
            </div>
          </div>

          {/* How this number was produced — the audit trail */}
          <div style={{ padding: '8px 12px', backgroundColor: colors.white, borderRadius: borderRadius.md, border: `1px solid ${colors.border}`, fontSize: '0.75rem', color: colors.text, marginBottom: spacing.md, lineHeight: 1.6 }}>
            <strong>How we got this:</strong> {result.noRate ?? MATCH_META[result.matchType].hint}
            {result.view.showCalculation && <>{' '}Calculation: {formatINR(exportValue)} × {result.rate}% = {formatINR(result.entitlement)}.</>}
            {notif60 && result.view.showCalculation && <> {NOTIF60_NOTE}</>}
          </div>

          <div style={{ display: 'flex', gap: spacing.sm }}>
            <button onClick={() => generateRoDTEPReport(hsCode, exportValue, result.rate, companyProfile.name || 'Exporter', result.matchType, result.matchedHs,
              result.view.showCalculation ? undefined : { rateText: result.view.rateText, reason: result.noRate ?? result.view.badge })} style={primaryBtn}>
              Download Report
            </button>
            <button onClick={() => { setHsCode(''); setExportValue(1_000_000); setResult(null) }} style={ghostBtn}>
              Reset
            </button>
          </div>
        </div>
      )}
      {confirmDialog}
    </PageShell>
  )
}
