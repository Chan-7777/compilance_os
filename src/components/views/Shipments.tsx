// ============================================================================
// Shipments View - Shipment tracking with CRUD + Pre-Shipment Compliance Gate
// ============================================================================

import { useState, useEffect } from 'react'
import { Badge } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import { Banner } from '@/components/ds/Banner'
import type { BannerMessage } from '@/components/ds/Banner'
import { colors, spacing, borderRadius, fontFamily } from '@theme/index'
import { ShipmentsList, ShipmentDetail } from './ShipmentsList'
import { ShipmentsPage } from './ShipmentsPage'
import { ShipmentPage } from '@/components/shipment/ShipmentPage'
import { ShipmentForm } from './ShipmentForm'
import type { LoadStatus } from './Dashboard'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { runGateCheck, generateCoOApplicationSheet, generateDealPack, classifyProductHSCode, calculateLandedCost, generateCustomsPayload, processInvoiceOCR, submitTReDSFinancing, checkHSMismatch } from '@/lib/api'
import type { HSMismatchResult } from '@/lib/api'
import type { Shipment, CountryCode, GateCheckResult, GateStatus, LandedCostResult, CompanyProfile } from '@/types'
import { buildLCTemplateHtml } from '@/lib/lc-template'
import type { LCTemplateForm } from '@/lib/lc-template'
import type { ShipmentTools } from '@/components/shipment/tools'
import { isBeforeCustoms, sortShipmentsForList } from '@/lib/shipment-stage'
import { loadShipmentFacts, productDescriptionFor } from '@/lib/shipment-facts'
import type { ShipmentFacts } from '@/lib/shipment-facts'

export interface ShipmentsProps {
  shipments: Shipment[]
  selectedProduct: string
  selectedCountries: CountryCode[]
  companyProfile: CompanyProfile
  checkedItems: Record<string, boolean>
  onAddShipment: (shipment: Omit<Shipment, 'id' | 'status' | 'riskScore'>) => void
  onSelectShipment: (id: string) => void
  /** Stores a gate result on the shipment. Resolves false when it could not be saved. */
  onGateResult?: (id: string, status: GateStatus) => Promise<boolean>
  /** Whether the shipments are still loading or failed to load (default 'ready'). */
  loadStatus?: LoadStatus
  /** Reloads the shipments after a failed load. */
  onRetryLoad?: () => void
  /** The shipment id from /shipments/<id>, or null on the list (04-02). */
  openShipmentId?: string | null
  /** Opens a shipment's page, or the list when null. */
  onOpenShipment?: (id: string | null) => void
  /** Opens another screen (used by the stages built in later plans). */
  onNavigate?: (view: import('@/types').ViewType) => void
  companyId?: string | null
}

export function Shipments({
  shipments,
  selectedProduct,
  selectedCountries,
  companyProfile,
  checkedItems,
  onAddShipment,
  onSelectShipment,
  onGateResult,
  loadStatus = 'ready',
  onRetryLoad,
  openShipmentId = null,
  onOpenShipment,
  companyId = null,
  onNavigate,
}: ShipmentsProps) {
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
  }>({
    name: '',
    product: selectedProduct || '',
    description: '',
    country: selectedCountries[0] || '',
    date: '',
    hsCode: '',
    shipmentValue: '',
    buyerName: '',
  })
  // Every result the user must not miss is shown here, in the page. (The toast hook
  // this screen used before never rendered anywhere.)
  const [message, setMessage] = useState<BannerMessage | null>(null)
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
      product: selectedProduct || '',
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
    if (isFormValid) {
      onAddShipment({
        name: formData.name,
        product: formData.product,
        country: formData.country,
        date: formData.date,
        hsCode: formData.hsCode || undefined,
        shipmentValue: formData.shipmentValue ? parseFloat(formData.shipmentValue) : undefined,
        buyerName: formData.buyerName || undefined,
      })
      localStorage.removeItem(DRAFT_KEY)
      setHasDraft(false)
      setFormData({
        name: '',
        product: selectedProduct || '',
        description: '',
        country: selectedCountries[0] || '',
        date: '',
        hsCode: '',
        shipmentValue: '',
        buyerName: '',
      })
      setShowForm(false)
    }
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

  // The opened shipment: summary and every D-26 panel. The list (ShipmentsList) renders this
  // under the row or card of the shipment that is open.
  const renderDetail = (shipment: Shipment) => {
    const country = REGULATORY_DB[shipment.country as CountryCode]

    return (
      <ShipmentDetail shipment={shipment}>
        {country?.packaging && country.packaging.length > 0 && (
          <div style={{ fontSize: '0.875rem', color: colors.textMuted, marginBottom: spacing.sm }}>
            <strong>Packaging:</strong> {country.packaging.join(' · ')}
          </div>
        )}

        {/* Bank-Ready Deal Pack */}
        <div style={{ marginTop: spacing.md, padding: spacing.md, backgroundColor: colors.surface, borderRadius: borderRadius.md, border: `1px solid ${colors.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: spacing.xs }}>Bank-Ready Export Deal Pack</div>
            <div style={{ fontSize: '0.8rem', color: colors.textMuted }}>
              One-click PDF — compliance score, checklist, FTA eligibility & CBAM status for lenders
            </div>
          </div>
          <Button variant="secondary" onClick={() => handleGenerateDealPack(shipment)}>
            Download Deal Pack
          </Button>
        </div>

        {/* ICEGATE Customs Filing Panel */}
        <div style={{ marginTop: spacing.lg, paddingTop: spacing.md, borderTop: `1px solid ${colors.border}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent }}><path d="M4 22V4c0-.5.2-1 .6-1.4C5 2.2 5.5 2 6 2h12c.5 0 1 .2 1.4.6.4.4.6.9.6 1.4v18"/><path d="M18 22H6"/><path d="M8 6h8"/><path d="M8 10h8"/><path d="M8 14h8"/><path d="M8 18h8"/></svg>
                <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>ICEGATE Export Filing</h4>
              </div>
              <p style={{ margin: `${spacing.xs} 0 0`, fontSize: '0.875rem', color: colors.textMuted }}>
                Generate compliant JSON schema payload for Indian Customs (DGFT / ICEGATE).
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={() => handleFileToCustoms(shipment)}
              disabled={filingLoading[shipment.id]}
            >
              {filingLoading[shipment.id] ? 'Generating Payload...' : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                  Generate Filing Payload
                </span>
              )}
            </Button>
          </div>

          {filingFailed[shipment.id] && (
            <Banner kind="error" text="The customs draft could not be prepared right now." onRetry={() => { void handleFileToCustoms(shipment) }} />
          )}

          {filingResults[shipment.id] && (
            <div style={{ marginTop: spacing.md, backgroundColor: colors.sidebar, borderRadius: borderRadius.md, padding: spacing.md, overflow: 'hidden' }}>
              {filingResults[shipment.id].sample !== false && (
                <div style={{ marginBottom: spacing.sm, color: colors.sidebarText, fontSize: '0.8rem' }}>
                  <strong style={{ display: 'block', color: colors.status.pending }}>Sample - not for filing</strong>
                  {Array.isArray(filingResults[shipment.id].missing) && filingResults[shipment.id].missing.length > 0 && (
                    <span>Missing: {filingResults[shipment.id].missing.join(', ')}</span>
                  )}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: spacing.sm, color: colors.sidebarText, fontSize: '0.8rem', fontFamily: 'monospace' }}>
                <span>Status: <strong style={{ color: filingResults[shipment.id].status === 'submitted' ? colors.status.success : colors.status.pending }}>
                  {filingResults[shipment.id].status === 'submitted' ? 'SUBMITTED' : 'DRAFT — NOT SUBMITTED'}
                </strong></span>
                {filingResults[shipment.id].reference_number
                  ? <span>Ref: {filingResults[shipment.id].reference_number}</span>
                  : <span>No ICEGATE reference issued</span>}
              </div>
              {filingResults[shipment.id].note && (
                <div style={{ marginBottom: spacing.sm, color: colors.sidebarText, fontSize: '0.75rem' }}>
                  {filingResults[shipment.id].note}
                </div>
              )}
              <pre style={{
                margin: 0,
                padding: spacing.sm,
                backgroundColor: colors.surfaces.neutralBg,
                borderRadius: borderRadius.sm,
                color: colors.text,
                fontFamily: fontFamily.code,
                fontSize: '0.8rem',
                maxHeight: '200px',
                overflowY: 'auto',
              }}>
                {JSON.stringify(filingResults[shipment.id].payload, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* TReDS Financing Panel: only for a filing ICEGATE accepted, never for a draft */}
        {filingResults[shipment.id]?.status === 'submitted' && (
          <div style={{ marginTop: spacing.md, padding: spacing.md, backgroundColor: colors.surfaces.successBg, borderRadius: borderRadius.md, border: `1px solid ${colors.status.success}44` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: colors.surfaces.successText }}>Prepare TReDS Financing Request</h4>
                <p style={{ margin: `${spacing.xs} 0 0`, fontSize: '0.875rem', color: colors.surfaces.successText }}>
                  {"Your shipment is submitted to Customs. Generate a TReDS request to submit via your bank's RXIL or Invoicemart portal."}
                </p>
              </div>
              {!tredsResults[shipment.id] ? (
                <Button
                  variant="secondary"
                  onClick={() => handleSubmitTReDS(shipment)}
                  disabled={tredsLoading[shipment.id]}
                >
                  {tredsLoading[shipment.id] ? 'Preparing...' : 'Generate TReDS Request'}
                </Button>
              ) : (
                <div style={{ textAlign: 'right' }}>
                  <Badge key="treds-badge-success" variant="info">Request Recorded</Badge>
                  <div style={{ fontSize: '0.75rem', color: colors.surfaces.successText, marginTop: spacing.xs }}>
                    FU: {tredsResults[shipment.id].reference_id}
                  </div>
                </div>
              )}
            </div>
            {tredsResults[shipment.id] && (
              <div style={{ marginTop: spacing.sm, padding: spacing.sm, backgroundColor: colors.white, borderRadius: borderRadius.sm, border: `1px solid ${colors.status.success}33`, fontSize: '0.875rem', color: colors.surfaces.successText }}>
                {tredsResults[shipment.id].message}
              </div>
            )}
          </div>
        )}
      </ShipmentDetail>
    )
  }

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
                <input type="number" value={financeForm.invoiceValue} onChange={e => setFinanceForm(f => ({ ...f, invoiceValue: e.target.value }))} placeholder="e.g., 500000"
                  style={{ width: '100%', padding: '8px 10px', border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' as const }} />
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 600, color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: '0.5px', display: 'block', marginBottom: 4 }}>Buyer Name</label>
                <input type="text" value={financeForm.buyerName} onChange={e => setFinanceForm(f => ({ ...f, buyerName: e.target.value }))} placeholder="e.g., Acme Imports GmbH"
                  style={{ width: '100%', padding: '8px 10px', border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box' as const }} />
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 600, color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: '0.5px', display: 'block', marginBottom: 4 }}>Invoice / PO Reference</label>
                <input type="text" value={financeForm.invoiceRef} onChange={e => setFinanceForm(f => ({ ...f, invoiceRef: e.target.value }))} placeholder="e.g., INV-2026-001"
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
                  Discounting an export invoice to get paid before your buyer pays runs on an ITFS
                  platform. We have not connected one yet, so we cannot check your eligibility or
                  raise a financing request from here.
                </div>
                <div style={{ fontSize: '0.75rem', color: colors.surfaces.neutralText, backgroundColor: colors.surfaces.neutralBg, padding: '8px 10px', borderRadius: borderRadius.sm }}>
                  Coming when an ITFS partner is live. In the meantime your AD bank can quote for
                  post-shipment finance against the same invoice.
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
                <div style={{ fontSize: '0.8rem', color: colors.textMuted, marginBottom: spacing.md }}>ECGC cover protects a share of your invoice if the buyer defaults. Premium depends on buyer country risk, policy type, buyer credit rating and payment tenor — we do not estimate it, because a wrong premium prices your deal wrongly.</div>
                <a href="https://www.ecgc.in" target="_blank" rel="noopener noreferrer"
                  style={{ fontSize: '0.8rem', fontWeight: 600, color: colors.accent }}>
                  Get a quote from ECGC →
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
        message={message}
        messageRetry={messageRetry}
        companyId={companyId}
        onNavigate={onNavigate}
        onClearMessage={clearMessage}
        legacyDetail={open ? renderDetail(open) : null}
        tools={open ? toolsFor(open) : undefined}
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
