// ============================================================================
// Shipments View - Shipment tracking with CRUD + Pre-Shipment Compliance Gate
// ============================================================================

import { useState, useEffect, useRef } from 'react'
import type { AddShipmentFailure } from '@/lib/credits'
import type { BannerMessage } from '@/components/ds/Banner'
import { colors, spacing, borderRadius } from '@theme/index'
import { ShipmentsList } from './ShipmentsList'
import { ShipmentsPage } from './ShipmentsPage'
import { ReviewPanel } from '@/components/review/ReviewPanel'
import { ShipmentPage } from '@/components/shipment/ShipmentPage'
import { exporterStageWriter } from '@/lib/stage-write'
import { ShipmentForm } from './ShipmentForm'
import type { LoadStatus } from './Dashboard'
import { runGateCheck, generateCoOApplicationSheet, generateDealPack, classifyProductHSCode, calculateLandedCost, generateCustomsPayload, processInvoiceOCR, submitTReDSFinancing, checkHSMismatch } from '@/lib/api'
import type { HSMismatchResult } from '@/lib/api'
import type { Shipment, CountryCode, GateCheckResult, GateStatus, LandedCostResult, CompanyProfile } from '@/types'
import { buildLCTemplateHtml } from '@/lib/lc-template'
import type { LCTemplateForm } from '@/lib/lc-template'
import type { ShipmentTools } from '@/components/shipment/tools'
import { ECGC_BODY, ECGC_LINK_TEXT, ECGC_URL, ITFS_BODY, ITFS_SOON } from '@/components/shipment/finance-text'
import { isBeforeCustoms, sortShipmentsForList } from '@/lib/shipment-stage'
import { loadShipmentFacts, productDescriptionFor } from '@/lib/shipment-facts'
import type { ShipmentFacts } from '@/lib/shipment-facts'
import { useWriteLock } from '@/components/ds/read-only-context'
import { loadMasters } from '@/lib/masters'
import type { Buyer } from '@/lib/masters'

export interface ShipmentsProps {
  shipments: Shipment[]
  selectedCountries: CountryCode[]
  companyProfile: CompanyProfile
  checkedItems: Record<string, boolean>
  /** A resolved failure keeps the form open with its reason. */
  onAddShipment: (shipment: Omit<Shipment, 'id' | 'status' | 'riskScore'>) => void | Promise<AddShipmentFailure | void>
  onSelectShipment: (id: string) => void
  /** Stores a gate result on the shipment. Resolves false when it could not be saved. */
  onGateResult?: (id: string, status: GateStatus) => Promise<boolean>
  /** Whether the shipments are still loading or failed to load (default 'ready'). */
  loadStatus?: LoadStatus
  /** Reloads the shipments after a failed load. */
  onRetryLoad?: () => void
  /** A stage fact was saved: reload the shipments without a spinner. */
  onStageSaved?: () => void
  /** The shipment id from /shipments/<id>, or null on the list (04-02). */
  openShipmentId?: string | null
  /** Opens a shipment's page, or the list when null. */
  onOpenShipment?: (id: string | null) => void
  /** Opens another screen (used by the stages built in later plans). */
  onNavigate?: (view: import('@/types').ViewType, shipmentId?: string) => void
  companyId?: string | null
  /** Screens the plan locks: their tools show as locked cards in their stage. */
  lockedViews?: ReadonlySet<import('@/types').ViewType>
  /** Where Upgrade plan on a locked tool goes. */
  onUpgrade?: () => void
  /** App's FTA source line, passed to the page's FTA eligibility panel. */
  ftaMeta?: import('@/data/fta').FTASourceMeta
  /** The signed-in user's role, for replies in the accountant review strip. */
  myRole?: string
}

export function Shipments({
  shipments,
  selectedCountries,
  companyProfile,
  checkedItems,
  onAddShipment,
  onSelectShipment,
  onGateResult,
  loadStatus = 'ready',
  onRetryLoad,
  onStageSaved,
  openShipmentId = null,
  onOpenShipment,
  companyId = null,
  onNavigate,
  lockedViews,
  onUpgrade,
  ftaMeta,
  myRole,
}: ShipmentsProps) {
  const writeLocked = useWriteLock()
  const [showForm, setShowForm] = useState(false)
  const [formData, setFormData] = useState<{
    name: string
    product: string
    description: string
    country: string
    date: string
    hsCode: string
    shipmentValue: string
    buyerName: string
    buyerId?: string
  }>({
    name: '',
    product: '',
    description: '',
    country: selectedCountries[0] || '',
    date: '',
    hsCode: '',
    shipmentValue: '',
    buyerName: '',
  })
  // Every result the user must not miss is shown here, in the page. (The toast hook
  // this screen used before never rendered anywhere.)
  const [message, setMessage] = useState<(BannerMessage & { retryLabel?: string }) | null>(null)
  const submitting = useRef(false)
  const [messageRetry, setMessageRetry] = useState<(() => void) | null>(null)
  const [gateResults, setGateResults] = useState<Record<string, GateCheckResult>>({})
  const [gateLoading, setGateLoading] = useState<Record<string, boolean>>({})
  const [isClassifying, setIsClassifying] = useState(false)
  const [hsSuggestions, setHsSuggestions] = useState<Array<{ hsCode: string; name: string; confidence: string; reason: string }>>([])
  const [isProcessingOCR, setIsProcessingOCR] = useState(false)
  const [landedCosts, setLandedCosts] = useState<Record<string, LandedCostResult>>({})
  const [landedCostLoading, setLandedCostLoading] = useState<Record<string, boolean>>({})
  const [landedCostFailed, setLandedCostFailed] = useState<Record<string, boolean>>({})
  const [filingLoading, setFilingLoading] = useState<Record<string, boolean>>({})
  const [filingResults, setFilingResults] = useState<Record<string, any>>({})
  const [filingFailed, setFilingFailed] = useState<Record<string, boolean>>({})
  const [tredsLoading, setTredsLoading] = useState<Record<string, boolean>>({})
  const [tredsResults, setTredsResults] = useState<Record<string, any>>({})
  const [hasDraft, setHasDraft] = useState(false)
  const [showFinancePanel, setShowFinancePanel] = useState(false)
  const [financeForm, setFinanceForm] = useState({ invoiceValue: '', buyerName: '', invoiceRef: '' })
  const [lcDownloading, setLcDownloading] = useState(false)
  const [hsMismatchResults, setHsMismatchResults] = useState<Record<string, HSMismatchResult>>({})
  const [hsMismatchLoading, setHsMismatchLoading] = useState<Record<string, boolean>>({})
  const [hsMismatchFailed, setHsMismatchFailed] = useState<Record<string, boolean>>({})
  // The issued invoice's facts per shipment, read when a shipment is opened. A key
  // that is present with null means "looked, no issued invoice".
  const [shipmentFacts, setShipmentFacts] = useState<Record<string, ShipmentFacts | null>>({})

  const DRAFT_KEY = 'cos_shipment_draft'

  // Masters buyers for the Add form. Without them the form works exactly as before.
  const [buyers, setBuyers] = useState<Buyer[]>([])
  useEffect(() => {
    if (!showForm || !companyId) return
    let live = true
    loadMasters(companyId).then(m => { if (live) setBuyers(m.buyers) }, () => { if (live) setBuyers([]) })
    return () => { live = false }
  }, [showForm, companyId])

  // Read the opened shipment's invoice facts once, so the HS check can say up front
  // when there is nothing to describe the product with. A failed read leaves the
  // check enabled; the check itself reads again and reports its own failure.
  useEffect(() => {
    if (!openShipmentId || openShipmentId in shipmentFacts) return
    const target = shipments.find(s => s.id === openShipmentId)
    if (!target?.hsCode) return
    let cancelled = false
    loadShipmentFacts(openShipmentId)
      .then(facts => { if (!cancelled) setShipmentFacts(prev => ({ ...prev, [openShipmentId]: facts })) })
      .catch(err => console.error('Could not read the shipment invoice', err))
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openShipmentId, shipments])

  // Restore draft from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        setFormData(parsed)
        setHasDraft(true)
      }
    } catch {
      // ignore corrupt draft
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const updateFormData = (updater: (prev: typeof formData) => typeof formData) => {
    setFormData(prev => {
      const next = updater(prev)
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(next))
        setHasDraft(true)
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const discardDraft = () => {
    localStorage.removeItem(DRAFT_KEY)
    setHasDraft(false)
    setFormData({
      name: '',
      product: '',
      description: '',
      country: selectedCountries[0] || '',
      date: '',
      hsCode: '',
      shipmentValue: '',
      buyerName: '',
    })
  }

  const isFormValid = formData.name && formData.product && formData.country && formData.date

  const showOk = (text: string) => { setMessage({ kind: 'ok', text }); setMessageRetry(null) }
  const showError = (text: string, onRetry?: () => void) => {
    setMessage({ kind: 'error', text })
    setMessageRetry(onRetry ? () => onRetry : null)
  }
  const clearMessage = () => { setMessage(null); setMessageRetry(null) }

  const handleDropOCR = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()

    if (isProcessingOCR) return

    const file = e.dataTransfer.files?.[0]
    if (!file) return
    if (file.type !== 'application/pdf' && !file.type.startsWith('image/')) {
      showError('Please upload a PDF or Image file.')
      return
    }

    clearMessage()
    setIsProcessingOCR(true)

    try {
      const fileBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const result = reader.result as string
          resolve(result.split(',')[1] ?? result)
        }
        reader.onerror = () => reject(new Error('Failed to read file'))
        reader.readAsDataURL(file)
      })

      const response = await processInvoiceOCR(fileBase64, file.name)
      if (response.success) {
        updateFormData(prev => ({
          ...prev,
          name: response.data.name,
          product: response.data.product,
          description: response.data.description,
          country: response.data.country,
          shipmentValue: response.data.value.toString(),
          hsCode: response.data.hsCode,
        }))
        const done = 'OCR Extraction Complete: Form auto-populated!'
        if (response.warnings && response.warnings.length > 0) {
          showError([done, ...response.warnings.map((w: string) => `OCR Warning: ${w}`)].join('\n'))
        } else {
          showOk(done)
        }
      }
    } catch (err: any) {
      console.error('OCR failed', err)
      showError('OCR failed. Please try again or fill the form by hand.')
    } finally {
      setIsProcessingOCR(false)
    }
  }

  const handleSubmit = () => {
    if (!isFormValid || submitting.current) return
    const finish = (failure: AddShipmentFailure | void) => {
      if (failure) {
        setMessage({ kind: 'error', text: failure.text, ...(failure.buyCredits ? { retryLabel: 'Buy credits' } : {}) })
        setMessageRetry(failure.buyCredits && onUpgrade ? () => onUpgrade : null)
        return
      }
      resetForm()
    }
    const resetForm = () => {
      localStorage.removeItem(DRAFT_KEY)
      setHasDraft(false)
      setFormData({
        name: '',
        product: '',
        description: '',
        country: selectedCountries[0] || '',
        date: '',
        hsCode: '',
        shipmentValue: '',
        buyerName: '',
      })
      setShowForm(false)
    }
    clearMessage()
    const result = onAddShipment({
        name: formData.name,
        product: formData.product,
        country: formData.country,
        date: formData.date,
        hsCode: formData.hsCode || undefined,
        shipmentValue: formData.shipmentValue ? parseFloat(formData.shipmentValue) : undefined,
        buyerName: formData.buyerName || undefined,
        // A saved draft may name a buyer deleted since: send only one that still exists.
        ...(buyers.some(b => b.id === formData.buyerId) ? { buyerId: formData.buyerId } : {}),
    })
    if (!(result instanceof Promise)) { finish(); return }
    // One save at a time: a second click would add, and charge for, a second shipment.
    submitting.current = true
    void result.then(finish).finally(() => { submitting.current = false })
  }

  // The check sends a real product description (the issued invoice line for the HS
  // code, else the first line, else the HS product name), never the category id.
  // invoiceValue is labelled USD by the function, so it is sent only for USD. A
  // failure shows a fixed message with Retry; the detail goes to the console only.
  const handleCheckHSMismatch = async (shipment: Shipment) => {
    if (!shipment.hsCode) return
    if (hsMismatchLoading[shipment.id]) return
    clearMessage()
    setHsMismatchFailed(prev => ({ ...prev, [shipment.id]: false }))
    setHsMismatchLoading(prev => ({ ...prev, [shipment.id]: true }))
    try {
      const facts = await loadShipmentFacts(shipment.id)
      setShipmentFacts(prev => ({ ...prev, [shipment.id]: facts }))
      const productDescription = productDescriptionFor(shipment, facts)
      if (!productDescription) return
      const currency = (facts?.currency ?? shipment.valueCurrency ?? '').trim().toUpperCase()
      const shipmentCurrency = shipment.valueCurrency?.trim().toUpperCase()
      const sendValue =
        shipment.shipmentValue != null && currency === 'USD' && (!shipmentCurrency || shipmentCurrency === 'USD')
      const result = await checkHSMismatch({
        hsCode: shipment.hsCode,
        productDescription,
        ...(sendValue && { invoiceValue: shipment.shipmentValue }),
        destinationCountry: shipment.country,
      })
      setHsMismatchResults(prev => ({ ...prev, [shipment.id]: result }))
    } catch (err: any) {
      console.error('HS check failed', err)
      setHsMismatchFailed(prev => ({ ...prev, [shipment.id]: true }))
    } finally {
      setHsMismatchLoading(prev => ({ ...prev, [shipment.id]: false }))
    }
  }

  // Stores a gate result on the shipment. A failed save is shown with Retry, which
  // saves the same result again; it does not re-run the gate.
  const saveGateResult = async (shipmentId: string, status: GateStatus) => {
    if (!onGateResult) return
    let saved = false
    try {
      saved = await onGateResult(shipmentId, status)
    } catch (err) {
      console.error('Gate result save failed', err)
    }
    if (saved) clearMessage()
    else showError("Couldn't save the gate result.", () => { void saveGateResult(shipmentId, status) })
  }

  const handleRunGateCheck = async (shipmentId: string) => {
    const shipment = shipments.find(s => s.id === shipmentId)
    if (!shipment) return
    // Once past Customs the stored result stands; the gate is not run again.
    if (!isBeforeCustoms(shipment)) return
    clearMessage()
    setGateLoading(prev => ({ ...prev, [shipmentId]: true }))
    try {
      const result = await runGateCheck(shipment, checkedItems, companyProfile)
      setGateResults(prev => ({ ...prev, [shipmentId]: result }))
      await saveGateResult(shipmentId, result.gate_status)
    } catch (err: any) {
      console.error('Gate check failed', err)
      showError('Gate check failed. Please try again.')
    } finally {
      setGateLoading(prev => ({ ...prev, [shipmentId]: false }))
    }
  }

  const handleGenerateDealPack = (shipment: Shipment) => {
    generateDealPack(shipment, companyProfile, checkedItems)
  }

  const handleSuggestHSCode = async () => {
    if (!formData.description || !formData.country) return

    setIsClassifying(true)
    setHsSuggestions([])
    try {
      const result = await classifyProductHSCode(formData.description, formData.country, formData.product || undefined)
      if (result.suggestions && result.suggestions.length > 1) {
        // Show picker so user can choose the right subheading
        setHsSuggestions(result.suggestions)
        updateFormData(prev => ({ ...prev, hsCode: result.hs_code }))
      } else if (result.hs_code) {
        updateFormData(prev => ({ ...prev, hsCode: result.hs_code }))
      }
    } catch (err: any) {
      console.error('HS classification failed', err)
      showError('HS classification failed. Please try again.')
    } finally {
      setIsClassifying(false)
    }
  }

  const handleDownloadCOO = async (shipmentId: string) => {
    clearMessage()
    try {
      const s = shipments.find(x => x.id === shipmentId)
      const blob = await generateCoOApplicationSheet(shipmentId, s)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `coo_application_worksheet_${shipmentId}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err: any) {
      console.error('Worksheet download failed', err)
      showError('Worksheet download failed. Please try again.')
    }
  }

  // Asked for in the shipment's own currency; a shipment with no currency on file is
  // not sent (INR is never assumed). A failure is shown on that shipment with Retry,
  // which repeats the same call; the provider's own text goes to the console only.
  const handleCalculateLandedCost = async (shipment: Shipment) => {
    const hsCode = shipment.hsCode
    const value = shipment.shipmentValue
    const currency = shipment.valueCurrency?.trim()
    if (!hsCode || !value || !currency) return
    if (landedCostLoading[shipment.id]) return

    clearMessage()
    setLandedCostFailed(prev => ({ ...prev, [shipment.id]: false }))
    setLandedCostLoading(prev => ({ ...prev, [shipment.id]: true }))
    try {
      const result = await calculateLandedCost(hsCode, value, shipment.country, 'IN', currency)
      setLandedCosts(prev => ({ ...prev, [shipment.id]: result }))
    } catch (err: any) {
      console.error('Landed cost calculation failed', err)
      setLandedCostFailed(prev => ({ ...prev, [shipment.id]: true }))
    } finally {
      setLandedCostLoading(prev => ({ ...prev, [shipment.id]: false }))
    }
  }

  // The draft is built on the server from the shipment and its issued invoice; the
  // invoice facts are read here and sent with it. A failure shows a fixed message with
  // Retry; the detail goes to the console only.
  const handleFileToCustoms = async (shipment: Shipment) => {
    if (filingLoading[shipment.id]) return
    clearMessage()
    setFilingFailed(prev => ({ ...prev, [shipment.id]: false }))
    setFilingLoading(prev => ({ ...prev, [shipment.id]: true }))
    try {
      const facts = await loadShipmentFacts(shipment.id)
      setShipmentFacts(prev => ({ ...prev, [shipment.id]: facts }))
      const result = await generateCustomsPayload(shipment, facts)
      setFilingResults(prev => ({ ...prev, [shipment.id]: result }))
    } catch (err: any) {
      console.error('Customs filing failed', err)
      setFilingFailed(prev => ({ ...prev, [shipment.id]: true }))
    } finally {
      setFilingLoading(prev => ({ ...prev, [shipment.id]: false }))
    }
  }

  const handleSubmitTReDS = async (shipment: Shipment) => {
    if (!shipment.shipmentValue || !filingResults[shipment.id]) return
    // TReDS keys off the ICEGATE shipping bill reference. A draft payload has
    // none, so there is nothing to finance yet.
    if (!filingResults[shipment.id].reference_number) {
      showError('TReDS needs a submitted shipping bill. This filing is still a draft with no ICEGATE reference.')
      return
    }

    clearMessage()
    setTredsLoading(prev => ({ ...prev, [shipment.id]: true }))
    try {
      const result = await submitTReDSFinancing({
        seller: { iec: companyProfile.iec || '' },
        buyer: { name: shipment.buyerName || '' },
        invoiceValue: shipment.shipmentValue,
        currency: 'INR',
        referenceNumber: filingResults[shipment.id].reference_number
      })
      setTredsResults(prev => ({ ...prev, [shipment.id]: result }))
      showOk('Factoring unit created on the financing platform.')
    } catch (err: any) {
      // supabase-js wraps a non-2xx as FunctionsHttpError, whose .message is
      // the generic "Edge Function returned a non-2xx status code" — the real
      // reason sits on .context. Without this the user gets an undiagnosable
      // error, and the operator message ("set RXIL_API_KEY") is meant for us,
      // not for an exporter.
      const body = await err?.context?.json?.().catch(() => null)
      console.error('TReDS financing failed', { detail: body?.error ?? err?.message })
      showError(
        body?.error
          ? 'Export invoice financing is not connected yet. We have logged this — no action needed from you.'
          : 'Financing request failed. Please try again.'
      )
    } finally {
      setTredsLoading(prev => ({ ...prev, [shipment.id]: false }))
    }
  }


  // The same template for any form: the list's Finance block passes its own, the Order stage
  // passes the shipment's (04-07).
  const handleDownloadLCTemplateFor = (form: LCTemplateForm) => {
    setLcDownloading(true)
    const html = buildLCTemplateHtml(form, companyProfile)
    const win = window.open('', '_blank')
    if (win) { win.document.write(html); win.document.close(); win.print() }
    setLcDownloading(false)
  }
  const handleDownloadLCTemplate = () => handleDownloadLCTemplateFor(financeForm)

  // The per-shipment state and handlers the stages read (04-07). No handler is changed here;
  // this only maps what this screen already holds into the shape the stages take.
  const toolsFor = (shipment: Shipment): ShipmentTools => ({
    gate: {
      result: gateResults[shipment.id],
      loading: !!gateLoading[shipment.id],
      canRun: isBeforeCustoms(shipment),
      run: () => { void handleRunGateCheck(shipment.id) },
    },
    landedCost: {
      result: landedCosts[shipment.id],
      loading: !!landedCostLoading[shipment.id],
      failed: !!landedCostFailed[shipment.id],
      calculate: () => { void handleCalculateLandedCost(shipment) },
    },
    hsMismatch: {
      result: hsMismatchResults[shipment.id],
      loading: !!hsMismatchLoading[shipment.id],
      failed: !!hsMismatchFailed[shipment.id],
      check: () => { void handleCheckHSMismatch(shipment) },
    },
    filing: {
      result: filingResults[shipment.id],
      loading: !!filingLoading[shipment.id],
      failed: !!filingFailed[shipment.id],
      generate: () => { void handleFileToCustoms(shipment) },
    },
    treds: {
      result: tredsResults[shipment.id],
      loading: !!tredsLoading[shipment.id],
      submit: () => { void handleSubmitTReDS(shipment) },
    },
    dealPack: { generate: () => handleGenerateDealPack(shipment) },
    coo: { download: () => { void handleDownloadCOO(shipment.id) } },
    lcTemplate: { downloading: lcDownloading, download: handleDownloadLCTemplateFor },
    facts: shipmentFacts[shipment.id],
  })

  const financePanel = (
      <div style={{ marginBottom: spacing.lg }}>
        <button
          onClick={() => setShowFinancePanel(o => !o)}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            width: '100%', padding: spacing.md,
            backgroundColor: showFinancePanel ? colors.accentSurface : colors.surface,
            border: `1px solid ${showFinancePanel ? colors.accent + '55' : colors.border}`,
            borderRadius: showFinancePanel ? `${borderRadius.lg} ${borderRadius.lg} 0 0` : borderRadius.lg,
            cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' as const,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent, flexShrink: 0 }}><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', color: colors.text }}>Finance This Order</div>
              <div style={{ fontSize: '0.8rem', color: colors.textMuted }}>TReDS eligibility · Bank LC template · ECGC coverage</div>
            </div>
          </div>
          <span style={{ color: colors.textMuted, fontSize: '0.75rem', transform: showFinancePanel ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>▼</span>
        </button>

        {showFinancePanel && (
          <div style={{
            padding: spacing.lg, backgroundColor: colors.accentSurface,
            border: `1px solid ${colors.accent}55`, borderTop: 'none',
            borderRadius: `0 0 ${borderRadius.lg} ${borderRadius.lg}`,
          }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: spacing.md, marginBottom: spacing.lg }}>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 600, color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: '0.5px', display: 'block', marginBottom: 4 }}>Invoice Value</label>
                <input disabled={writeLocked} type="number" value={financeForm.invoiceValue} onChange={e => setFinanceForm(f => ({ ...f, invoiceValue: e.target.value }))} placeholder="e.g., 500000"
                  style={{ width: '100%', padding: '8px 10px', border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' as const }} />
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 600, color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: '0.5px', display: 'block', marginBottom: 4 }}>Buyer Name</label>
                <input disabled={writeLocked} type="text" value={financeForm.buyerName} onChange={e => setFinanceForm(f => ({ ...f, buyerName: e.target.value }))} placeholder="e.g., Acme Imports GmbH"
                  style={{ width: '100%', padding: '8px 10px', border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' as const }} />
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 600, color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: '0.5px', display: 'block', marginBottom: 4 }}>Invoice / PO Reference</label>
                <input disabled={writeLocked} type="text" value={financeForm.invoiceRef} onChange={e => setFinanceForm(f => ({ ...f, invoiceRef: e.target.value }))} placeholder="e.g., INV-2026-001"
                  style={{ width: '100%', padding: '8px 10px', border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' as const }} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: spacing.md, flexWrap: 'wrap' as const }}>
              {/* TReDS */}
              <div style={{ flex: '1 1 280px', padding: spacing.md, backgroundColor: colors.white, borderRadius: borderRadius.lg, border: `1px solid ${colors.border}` }}>
                {/* No financing platform is connected: treds-financing returns
                    503 with no key and 501 with one, so nothing here can
                    succeed. Export invoices also need an ITFS platform rather
                    than TReDS. Offering a button that always fails is worse
                    than saying so. */}
                <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: spacing.xs }}>Export Invoice Financing</div>
                <div style={{ fontSize: '0.8rem', color: colors.textMuted, marginBottom: spacing.md }}>
                  {ITFS_BODY}
                </div>
                <div style={{ fontSize: '0.75rem', color: colors.surfaces.neutralText, backgroundColor: colors.surfaces.neutralBg, padding: '8px 10px', borderRadius: borderRadius.sm }}>
                  {ITFS_SOON}
                </div>
              </div>

              {/* Bank LC */}
              <div style={{ flex: '1 1 280px', padding: spacing.md, backgroundColor: colors.white, borderRadius: borderRadius.lg, border: `1px solid ${colors.border}` }}>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: spacing.xs }}>Bank Letter of Credit</div>
                <div style={{ fontSize: '0.8rem', color: colors.textMuted, marginBottom: spacing.md }}>Generate a pre-filled LC application template for your bank. Includes all required document clauses.</div>
                <button onClick={handleDownloadLCTemplate} disabled={lcDownloading}
                  style={{ padding: '8px 16px', backgroundColor: colors.accent, color: 'white', border: 'none', borderRadius: borderRadius.md, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600, fontFamily: 'inherit' }}>
                  {lcDownloading ? 'Opening…' : 'Download LC Template'}
                </button>
                <div style={{ fontSize: '0.7rem', color: colors.textMuted, marginTop: spacing.xs }}>Template opens in a new tab ready to print. Submit to your bank's trade finance desk.</div>
              </div>

              {/* ECGC — no premium figure. The previous 0.72% flat rate had no
                  source, and unlike a claim estimate an insurance premium gets
                  used to price a deal. Real ECGC pricing varies by country
                  risk, policy type, buyer rating and tenor. */}
              <div style={{ flex: '1 1 280px', padding: spacing.md, backgroundColor: colors.white, borderRadius: borderRadius.lg, border: `1px solid ${colors.border}` }}>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: spacing.xs }}>ECGC Export Cover</div>
                <div style={{ fontSize: '0.8rem', color: colors.textMuted, marginBottom: spacing.md }}>{ECGC_BODY}</div>
                <a href={ECGC_URL} target="_blank" rel="noopener noreferrer"
                  style={{ fontSize: '0.8rem', fontWeight: 600, color: colors.accent }}>
                  {ECGC_LINK_TEXT}
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
  )

  const formNode = showForm ? (
    <ShipmentForm
      values={formData}
      onChange={updateFormData}
      selectedCountries={selectedCountries}
      companyId={companyId}
      buyers={buyers}
      onBuyerAdded={b => setBuyers(list => (list.some(x => x.id === b.id) ? list : [...list, b]))}
      valid={!!isFormValid}
      hasDraft={hasDraft}
      onDiscardDraft={discardDraft}
      isProcessingOCR={isProcessingOCR}
      onDropOCR={handleDropOCR}
      isClassifying={isClassifying}
      onSuggestHSCode={handleSuggestHSCode}
      suggestions={hsSuggestions}
      onPickSuggestion={s => {
        updateFormData(prev => ({ ...prev, hsCode: s.hsCode }))
        setHsSuggestions([])
      }}
      sheetMessage={message}
      sheetMessageRetry={messageRetry}
      onSave={handleSubmit}
      onDiscard={() => setShowForm(false)}
    />
  ) : null

  const listNode = (
    <ShipmentsList
      shipments={sortShipmentsForList(shipments)}
      companyProfile={companyProfile}
      onOpen={id => {
        onSelectShipment(id)
        onOpenShipment?.(id)
      }}
      companyId={companyId}
      writer={companyId ? exporterStageWriter(companyId) : undefined}
      onClosed={onStageSaved}
    />
  )

  if (openShipmentId) {
    const open = shipments.find(s => s.id === openShipmentId) ?? null
    return (
      <ShipmentPage
        shipment={open}
        loadStatus={loadStatus}
        companyProfile={companyProfile}
        onBack={() => onOpenShipment?.(null)}
        onRetryLoad={onRetryLoad}
        stageWriter={companyId ? exporterStageWriter(companyId) : undefined}
        onStageSaved={onStageSaved}
        message={message}
        messageRetry={messageRetry}
        companyId={companyId}
        onNavigate={onNavigate}
        onClearMessage={clearMessage}
        tools={open ? toolsFor(open) : undefined}
        lockedViews={lockedViews}
        onUpgrade={onUpgrade}
        ftaMeta={ftaMeta}
        review={companyId && (
          <ReviewPanel companyId={companyId} side="exporter" role={myRole} pick={i => i.shipmentId === openShipmentId} />
        )}
      />
    )
  }

  return (
    <ShipmentsPage
      loadStatus={loadStatus}
      onRetryLoad={onRetryLoad}
      message={message}
      messageRetry={messageRetry}
      showForm={showForm}
      onOpenForm={() => setShowForm(true)}
      shipmentCount={shipments.length}
      form={formNode}
      finance={financePanel}
      list={listNode}
    />
  )
}
