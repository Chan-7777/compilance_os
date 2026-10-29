// ============================================================================
// Shipments View - Shipment tracking with CRUD + Pre-Shipment Compliance Gate
// ============================================================================

import { useState, useEffect } from 'react'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Banner } from '@/components/Banner'
import type { BannerMessage } from '@/components/Banner'
import { colors, spacing, borderRadius } from '@theme/index'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { isCBAMScope, getCBAMSector } from '@/data/cbam-hs-codes'
import { runGateCheck, generateCoOApplicationSheet, generateDealPack, classifyProductHSCode, calculateLandedCost, generateCustomsPayload, processInvoiceOCR, submitTReDSFinancing, checkHSMismatch } from '@/lib/api'
import type { HSMismatchResult } from '@/lib/api'
import type { Shipment, CountryCode, GateCheckResult, GateStatus, LandedCostResult, CompanyProfile } from '@/types'
import { GateStamp } from '@/components/GateStamp'
import { buildLCTemplateHtml } from '@/lib/lc-template'
import { formatMoney } from '@/lib/money'
import { isBeforeCustoms, sortShipmentsForList } from '@/lib/shipment-stage'
import { CBAM_LEVY_BASIS } from '@/data/cbam-price'
import { calculateRiskScore } from '@/utils/risk-scoring'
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
}: ShipmentsProps) {
  const isMobile = useMobile()
  // Shipment rows become wrapping cards under 640px.
  const isPhone = useMobile(640)
  const [showForm, setShowForm] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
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
    if (!expandedId || expandedId in shipmentFacts) return
    const target = shipments.find(s => s.id === expandedId)
    if (!target?.hsCode) return
    let cancelled = false
    loadShipmentFacts(expandedId)
      .then(facts => { if (!cancelled) setShipmentFacts(prev => ({ ...prev, [expandedId]: facts })) })
      .catch(err => console.error('Could not read the shipment invoice', err))
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedId])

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

  const containerStyle: React.CSSProperties = {
    padding: isMobile ? spacing.md : spacing.lg,
    maxWidth: '100%',
    boxSizing: 'border-box',
  }

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: isMobile ? 'column' : 'row',
    justifyContent: 'space-between',
    alignItems: isMobile ? 'flex-start' : 'center',
    gap: spacing.md,
    marginBottom: spacing.xl,
  }

  const titleStyle: React.CSSProperties = {
    fontSize: '1.5rem',
    fontWeight: 700,
    margin: 0,
    color: colors.text,
  }

  const shipmentListStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.md,
  }

  const shipmentCardStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    ...(isPhone && { flexWrap: 'wrap' as const, minWidth: 0 }),
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.white,
    border: `1px solid ${colors.border}`,
    borderRadius: borderRadius.lg,
    cursor: 'pointer',
    transition: 'all 0.2s',
  }

  const shipmentContentStyle: React.CSSProperties = {
    flex: 1,
    ...(isPhone && { minWidth: 0 }),
  }

  const shipmentNameStyle: React.CSSProperties = {
    fontWeight: 600,
    marginBottom: spacing.xs,
    ...(isPhone && { overflowWrap: 'anywhere' as const }),
  }

  const shipmentMetaStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    fontSize: '0.875rem',
    color: colors.textMuted,
    ...(isPhone && { flexWrap: 'wrap' as const, minWidth: 0, overflowWrap: 'anywhere' as const }),
  }

  const riskScoreStyle: React.CSSProperties = {
    fontSize: '1.5rem',
    fontWeight: 700,
    fontFamily: "'JetBrains Mono', monospace",
  }

  const formStyle: React.CSSProperties = {
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.lg,
  }

  const formGridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: spacing.md,
    marginBottom: spacing.md,
  }

  const ocrDropZoneStyle: React.CSSProperties = {
    gridColumn: '1 / -1',
    border: `2px dashed ${isProcessingOCR ? colors.primary : colors.border}`,
    borderRadius: borderRadius.md,
    padding: spacing.xl,
    textAlign: 'center',
    backgroundColor: isProcessingOCR ? `${colors.primary}11` : colors.surface,
    cursor: isProcessingOCR ? 'wait' : 'pointer',
    transition: 'all 0.2s',
    marginBottom: spacing.lg,
  }

  const formFieldStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.xs,
  }

  const labelStyle: React.CSSProperties = {
    fontSize: '0.75rem',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    color: colors.textMuted,
  }

  const inputStyle: React.CSSProperties = {
    padding: spacing.sm,
    border: `1px solid ${colors.border}`,
    borderRadius: borderRadius.md,
    fontSize: '0.875rem',
    outline: 'none',
  }

  const selectStyle: React.CSSProperties = {
    ...inputStyle,
    backgroundColor: colors.white,
  }

  const formActionsStyle: React.CSSProperties = {
    display: 'flex',
    gap: spacing.sm,
    justifyContent: 'flex-end',
  }

  const getStatusVariant = (status: Shipment['status']) => {
    switch (status) {
      case 'delivered':
        return 'success' as const
      case 'in_transit':
      case 'in_progress':
        return 'info' as const
      case 'preparing':
        return 'warning' as const
      default:
        return 'default' as const
    }
  }

  const getGateVariant = (status?: string) => {
    switch (status) {
      case 'approved':
        return 'success' as const
      case 'blocked':
        return 'danger' as const
      default:
        return 'warning' as const
    }
  }

  const formatStatus = (status: string) => {
    return status.replace(/_/g, ' ')
  }

  const getRiskColor = (score?: number) => {
    if (!score) return colors.textMuted
    if (score >= 60) return colors.risk.high
    if (score >= 30) return colors.risk.medium
    return colors.risk.low
  }

  // One risk number everywhere (FIX-16): the destination risk the Gate and the deal pack
  // compute for this product and market. The stored shipments.risk_score is never shown.
  const RISK_TITLE = 'Risk of this product and destination market, not a rating of your own compliance'
  const riskLabelStyle: React.CSSProperties = {
    fontSize: '0.625rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em',
    color: colors.textMuted, lineHeight: 1.2,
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


  const handleDownloadLCTemplate = () => {
    setLcDownloading(true)
    const html = buildLCTemplateHtml(financeForm, companyProfile)
    const win = window.open('', '_blank')
    if (win) { win.document.write(html); win.document.close(); win.print() }
    setLcDownloading(false)
  }

  const renderGateCheckPanel = (shipment: Shipment) => {
    const gate = gateResults[shipment.id]
    const loading = gateLoading[shipment.id]

    return (
      <div style={{ marginTop: spacing.md, padding: spacing.md, backgroundColor: colors.white, borderRadius: borderRadius.md, border: `1px solid ${colors.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent }}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Pre-Shipment Compliance Gate</h4>
          </div>
          <Button
            variant="primary"
            className="tap-44"
            onClick={() => handleRunGateCheck(shipment.id)}
            disabled={loading}
          >
            {loading ? 'Running...' : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                Run Compliance Check
              </span>
            )}
          </Button>
        </div>

        {gate && (
          <>
            {/* Gate Status — the money moment */}
            <div style={{
              marginBottom: spacing.md, padding: spacing.md, borderRadius: borderRadius.md,
              backgroundColor: gate.gate_status === 'approved' ? colors.surfaces.successBg : gate.gate_status === 'blocked' ? colors.surfaces.dangerBg : colors.surfaces.warningBg,
              border: `1px solid ${gate.gate_status === 'approved' ? colors.status.success : gate.gate_status === 'blocked' ? colors.status.error : colors.status.pending}33`,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md,
            }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: colors.textMuted, marginBottom: spacing.xs }}>
                  Gate Result
                </div>
                <Badge variant={getGateVariant(gate.gate_status)} size="sm">
                  {gate.gate_status.toUpperCase()}
                </Badge>
              </div>
              <GateStamp
                status={gate.gate_status === 'approved' ? 'approved' : gate.gate_status === 'blocked' ? 'blocked' : 'conditional'}
                date={new Date().toISOString()}
                companyName={companyProfile.name}
              />
            </div>

            {/* 5 Check Items */}
            <div style={{ display: 'grid', gap: spacing.sm }}>
              {/* HS Validation */}
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: borderRadius.sm, backgroundColor: colors.surface }}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                  {gate.hs_validation?.valid ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.success} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.error} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  )}
                </span>
                <div style={{ flex: 1 }}>
                  <strong>HS Code Validation</strong>
                  <div style={{ fontSize: '0.8rem', color: colors.textMuted }}>
                    {gate.hs_validation?.description || 'N/A'}
                  </div>
                </div>
              </div>

              {/* FTA Eligibility */}
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: borderRadius.sm, backgroundColor: colors.surface }}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                  {gate.fta_eligibility?.eligible ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.success} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.pending} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  )}
                </span>
                <div style={{ flex: 1 }}>
                  <strong>FTA Eligibility</strong>
                  {gate.fta_eligibility?.in_force ? (
                    <div style={{ fontSize: '0.8rem', color: colors.textMuted }}>
                      {gate.fta_eligibility.agreement}
                      {gate.fta_eligibility.mfn_rate != null && gate.fta_eligibility.preferential_rate != null
                        ? ` — MFN: ${gate.fta_eligibility.mfn_rate}% → Pref: ${gate.fta_eligibility.preferential_rate}%`
                        : ''}
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.8rem', color: colors.textMuted }}>No FTA in force</div>
                  )}
                  {gate.fta_eligibility?.saving_note && (
                    <div style={{ fontSize: '0.75rem', color: colors.textMuted, marginTop: 2 }}>
                      {gate.fta_eligibility.saving_note}
                    </div>
                  )}
                  {gate.fta_eligibility?.scheme_note && (
                    <div style={{ fontSize: '0.75rem', color: colors.surfaces.amberText, marginTop: 2 }}>
                      {gate.fta_eligibility.scheme_note}
                    </div>
                  )}
                </div>
              </div>

              {/* FTA Savings Highlight */}
              {(gate.fta_eligibility?.potential_savings ?? 0) > 0 && (
                <div style={{ padding: spacing.sm, borderRadius: borderRadius.md, backgroundColor: colors.surfaces.successBg, border: `1px solid ${colors.status.success}44`, textAlign: 'center' }}>
                  <span style={{ fontSize: '1.2rem', fontWeight: 700, color: colors.surfaces.successText }}>
                    Potential Savings: {formatMoney(gate.fta_eligibility.potential_savings ?? 0, shipment.valueCurrency)}
                  </span>
                </div>
              )}

              {/* CoO Requirement */}
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: borderRadius.sm, backgroundColor: colors.surface }}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                  {gate.coo_requirement?.required ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.textSubtle} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  )}
                </span>
                <div style={{ flex: 1 }}>
                  <strong>Certificate of Origin</strong>
                  <div style={{ fontSize: '0.8rem', color: colors.textMuted }}>
                    {gate.coo_requirement?.required
                      ? `Required — ${gate.coo_requirement.issuing_authority} (${gate.coo_requirement.document_type})`
                      : 'Not required'}
                  </div>
                </div>
                {gate.coo_requirement?.required && (
                  <Button variant="ghost" className="tap-44" onClick={() => handleDownloadCOO(shipment.id)}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                      CoO application worksheet
                    </span>
                  </Button>
                )}
              </div>

              {/* Rules of Origin */}
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: borderRadius.sm, backgroundColor: colors.surface }}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                  {gate.rules_of_origin?.applicable ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.success} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.textSubtle} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  )}
                </span>
                <div style={{ flex: 1 }}>
                  <strong>Rules of Origin</strong>
                  <div style={{ fontSize: '0.8rem', color: colors.textMuted }}>
                    {gate.rules_of_origin?.rule_text || 'N/A'}
                  </div>
                </div>
              </div>

              {/* Sanctions Check */}
              {gate.sanctions_check && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: spacing.sm, padding: spacing.sm,
                  borderRadius: borderRadius.sm,
                  backgroundColor: gate.sanctions_check.risk_level === 'block' ? colors.surfaces.dangerBg
                    : gate.sanctions_check.risk_level === 'flag' ? colors.surfaces.warningBg
                    : colors.surface,
                }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                    {gate.sanctions_check.risk_level === 'block' ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.error} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
                    ) : gate.sanctions_check.risk_level === 'flag' ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.pending} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.success} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    )}
                  </span>
                  <div style={{ flex: 1 }}>
                    <strong>OFAC Sanctions Screen</strong>
                    <div style={{ fontSize: '0.8rem', color: colors.textMuted }}>
                      {gate.sanctions_check.risk_level === 'clear'
                        ? `"${gate.sanctions_check.query_name}" — No match on SDN list`
                        : gate.sanctions_check.risk_level === 'flag'
                        ? `Possible match: ${gate.sanctions_check.matches[0]?.name} [${gate.sanctions_check.matches[0]?.program}] — verify before proceeding`
                        : `BLOCKED: Matches "${gate.sanctions_check.matches[0]?.name}" [${gate.sanctions_check.matches[0]?.program}]`}
                    </div>
                  </div>
                </div>
              )}

              {/* CBAM Scope + Emissions */}
              {gate.cbam_scope?.applies && (
                <div style={{
                  display: 'flex', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.sm,
                  borderRadius: borderRadius.sm, backgroundColor: colors.surfaces.infoBg, border: `1px solid ${colors.accent}44`,
                }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
                      <strong>EU CBAM Required — {gate.cbam_scope.sector}</strong>
                      {gate.cbam_scope.emissions_formatted && (
                        <span style={{
                          fontSize: '0.75rem', fontWeight: 700, padding: '2px 8px',
                          borderRadius: 99, backgroundColor: colors.surfaces.successBg, color: colors.surfaces.successText,
                        }}>
                          {gate.cbam_scope.emissions_formatted}
                        </span>
                      )}
                      {gate.cbam_scope.estimated_levy_eur !== undefined && (
                        <span style={{
                          fontSize: '0.75rem', fontWeight: 700, padding: '2px 8px',
                          borderRadius: 99, backgroundColor: colors.surfaces.warningBg, color: colors.surfaces.warningText,
                        }}>
                          ≈ €{gate.cbam_scope.estimated_levy_eur.toLocaleString()} CBAM levy
                        </span>
                      )}
                    </div>
                    {gate.cbam_scope.estimated_levy_eur !== undefined && (
                      <div style={{ fontSize: '0.7rem', color: colors.textSubtle, marginTop: 2 }}>
                        {CBAM_LEVY_BASIS.label}
                      </div>
                    )}
                    <div style={{ fontSize: '0.8rem', color: colors.surfaces.infoText, marginTop: 2 }}>
                      Submit embedded emissions declaration via EU CBAM portal before customs clearance. Non-compliance: penalty up to 3× carbon price per tCO₂e.
                    </div>
                  </div>
                </div>
              )}

              {/* Checklist Progress */}
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: borderRadius.sm, backgroundColor: colors.surface }}>
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                  {(gate.checklist_progress?.completion_percentage ?? 0) >= 100 ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.success} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.status.pending} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  )}
                </span>
                <div style={{ flex: 1 }}>
                  <strong>Checklist Completion</strong>
                  <div style={{ fontSize: '0.8rem', color: colors.textMuted }}>
                    {gate.checklist_progress?.completed_items}/{gate.checklist_progress?.total_items} items ({gate.checklist_progress?.completion_percentage}%)
                    {gate.checklist_progress?.critical_pending > 0 && (
                      <span style={{ color: colors.risk.high }}> — {gate.checklist_progress.critical_pending} critical pending</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Blocking Reasons */}
            {gate.blocking_reasons && gate.blocking_reasons.length > 0 && (
              <div style={{ marginTop: spacing.md, padding: spacing.sm, borderRadius: borderRadius.md, backgroundColor: colors.surfaces.dangerBg, border: `1px solid ${colors.status.error}44` }}>
                <strong style={{ color: colors.surfaces.dangerText }}>Blocking Reasons:</strong>
                <ul style={{ margin: `${spacing.xs} 0 0 ${spacing.md}`, paddingLeft: 0, listStyle: 'disc inside', color: colors.surfaces.dangerText, fontSize: '0.875rem' }}>
                  {gate.blocking_reasons.map((reason: string, i: number) => (
                    <li key={i}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  // Past Customs the gate is not offered; the result stored before Customs is shown.
  const renderStoredGate = (shipment: Shipment) => {
    const label = shipment.gateStatus === 'approved' ? 'Approved'
      : shipment.gateStatus === 'blocked' ? 'Blocked'
      : 'Pending (not cleared before Customs)'
    return (
      <div style={{ marginTop: spacing.md, padding: spacing.md, backgroundColor: colors.white, borderRadius: borderRadius.md, border: `1px solid ${colors.border}` }}>
        <h4 style={{ margin: 0, marginBottom: spacing.xs, fontSize: '1rem', fontWeight: 600 }}>Pre-Shipment Compliance Gate</h4>
        <div style={{ fontWeight: 600 }}>{`Gate status on file: ${label}`}</div>
        <div style={{ fontSize: '0.8rem', color: colors.textMuted, marginTop: spacing.xs }}>Past Customs: the gate check is not run again.</div>
      </div>
    )
  }

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <h2 style={titleStyle}>Shipments</h2>
        <Button variant="primary" onClick={() => setShowForm(true)}>
          + New Shipment
        </Button>
      </div>

      {message && (
        <div style={{ position: 'sticky', top: 0, zIndex: 5 }}>
          <Banner {...message} onRetry={messageRetry ?? undefined} />
        </div>
      )}

      {/* Finance This Order — always visible entry point */}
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
                  style={{ padding: '8px 16px', backgroundColor: colors.primary, color: 'white', border: 'none', borderRadius: borderRadius.md, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600, fontFamily: 'inherit' }}>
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
                  style={{ fontSize: '0.8rem', fontWeight: 600, color: colors.primary }}>
                  Get a quote from ECGC →
                </a>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add Shipment Form */}
      {showForm && (
        <div style={formStyle}>
          {hasDraft && (
            <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md, fontSize: '0.8rem', color: colors.textMuted }}>
              <span style={{ color: colors.surfaces.successText, fontWeight: 500 }}>Draft saved</span>
              <button
                onClick={discardDraft}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.risk.high, fontSize: '0.8rem', padding: 0, textDecoration: 'underline' }}
              >
                Discard draft
              </button>
            </div>
          )}
          <div
            style={ocrDropZoneStyle}
            onDrop={handleDropOCR}
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation() }}
          >
            {isProcessingOCR ? (
              <div style={{ color: colors.primary, fontWeight: 600 }}>
                Processing Invoice (OCR)...
              </div>
            ) : (
              <div style={{ color: colors.textMuted }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: spacing.xs }}>
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.textSubtle }}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                </div>
                <strong>Drag & Drop Commercial Invoice or Bill of Lading here</strong>
                <p style={{ margin: 0, fontSize: '0.8rem', marginTop: spacing.xs }}>
                  Autofill shipment details with Document AI
                </p>
              </div>
            )}
          </div>
          <div style={formGridStyle}>
            <div style={formFieldStyle}>
              <label style={labelStyle} htmlFor="shipment-name">
                Shipment Name
              </label>
              <input
                id="shipment-name"
                type="text"
                style={inputStyle}
                value={formData.name}
                onChange={e => updateFormData(d => ({ ...d, name: e.target.value }))}
                placeholder="e.g., Steel Export Batch 1"
              />
            </div>
            <div style={formFieldStyle}>
              <label style={labelStyle} htmlFor="shipment-product">
                Product
              </label>
              <select
                id="shipment-product"
                style={selectStyle}
                value={formData.product}
                onChange={e => updateFormData(d => ({ ...d, product: e.target.value }))}
              >
                <option value="">Select product</option>
                {PRODUCT_CATEGORIES.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div style={formFieldStyle}>
              <label style={labelStyle} htmlFor="shipment-country">
                Destination
              </label>
              <select
                id="shipment-country"
                style={selectStyle}
                value={formData.country}
                onChange={e => updateFormData(d => ({ ...d, country: e.target.value }))}
              >
                <option value="">Select destination</option>
                {selectedCountries.map(c => (
                  <option key={c} value={c}>
                    {REGULATORY_DB[c]?.flag} {REGULATORY_DB[c]?.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={formFieldStyle}>
              <label style={labelStyle} htmlFor="shipment-date">
                Date
              </label>
              <input
                id="shipment-date"
                type="date"
                style={inputStyle}
                value={formData.date}
                onChange={e => updateFormData(d => ({ ...d, date: e.target.value }))}
              />
            </div>
            <div style={{ ...formFieldStyle, gridColumn: '1 / -1' }}>
              <label style={labelStyle} htmlFor="shipment-description">
                Natural Product Description (Triggers AI Classification)
              </label>
              <div style={{ display: 'flex', gap: spacing.sm }}>
                <input
                  id="shipment-description"
                  type="text"
                  style={{ ...inputStyle, flex: 1 }}
                  value={formData.description}
                  onChange={e => updateFormData(d => ({ ...d, description: e.target.value }))}
                  placeholder='e.g., "Men&apos;s 100% cotton woven long sleeve shirt"'
                />
                <Button
                  variant="secondary"
                  onClick={handleSuggestHSCode}
                  disabled={!formData.description || !formData.country || isClassifying}
                >
                  {isClassifying ? 'Classifying...' : (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                      Suggest HS Code
                    </span>
                  )}
                </Button>
              </div>
            </div>
            <div style={formFieldStyle}>
              <label style={labelStyle} htmlFor="shipment-hs-code">
                HS Code
              </label>
              <input
                id="shipment-hs-code"
                type="text"
                style={{
                  ...inputStyle,
                  backgroundColor: isClassifying ? `${colors.primary}10` : colors.white,
                  borderColor: isClassifying ? colors.primary : colors.border,
                  transition: 'all 0.3s'
                }}
                value={formData.hsCode}
                onChange={e => updateFormData(d => ({ ...d, hsCode: e.target.value }))}
                placeholder="e.g., 7208.51"
              />
              <span style={{ fontSize: '0.7rem', color: colors.textMuted }}>
                DB + AI classification (hs-lookup)
              </span>
              {/* HS suggestion picker */}
              {hsSuggestions.length > 0 && (
                <div style={{
                  marginTop: spacing.xs, border: `1px solid ${colors.border}`,
                  borderRadius: borderRadius.sm, overflow: 'hidden', backgroundColor: colors.white,
                }}>
                  <div style={{ padding: '4px 8px', fontSize: '0.7rem', fontWeight: 600, color: colors.textMuted, backgroundColor: colors.surface }}>
                    {hsSuggestions.length} suggestions — click to select
                  </div>
                  {hsSuggestions.map((s, i) => (
                    <div
                      key={i}
                      onClick={() => {
                        updateFormData(prev => ({ ...prev, hsCode: s.hsCode }))
                        setHsSuggestions([])
                      }}
                      style={{
                        padding: '6px 8px', cursor: 'pointer', display: 'flex', gap: spacing.sm,
                        alignItems: 'flex-start', borderTop: i > 0 ? `1px solid ${colors.border}` : 'none',
                        backgroundColor: formData.hsCode === s.hsCode ? `${colors.primary}10` : 'transparent',
                      }}
                      onMouseEnter={e => (e.currentTarget.style.backgroundColor = `${colors.primary}08`)}
                      onMouseLeave={e => (e.currentTarget.style.backgroundColor = formData.hsCode === s.hsCode ? `${colors.primary}10` : 'transparent')}
                    >
                      <span style={{ fontWeight: 700, fontFamily: 'monospace', color: colors.primary, minWidth: 60, fontSize: '0.85rem' }}>
                        {s.hsCode}
                      </span>
                      <span style={{ fontSize: '0.8rem', color: colors.text, flex: 1 }}>{s.name}</span>
                      <span style={{
                        fontSize: '0.65rem', fontWeight: 600, padding: '1px 6px', borderRadius: 99,
                        backgroundColor: s.confidence === 'high' ? colors.surfaces.successBg : colors.surfaces.warningBg,
                        color: s.confidence === 'high' ? colors.surfaces.successText : colors.surfaces.warningText,
                        whiteSpace: 'nowrap',
                      }}>
                        {s.confidence}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={formFieldStyle}>
              <label style={labelStyle} htmlFor="shipment-value">
                Shipment Value (INR)
              </label>
              <input
                id="shipment-value"
                type="number"
                style={inputStyle}
                value={formData.shipmentValue}
                onChange={e => updateFormData(d => ({ ...d, shipmentValue: e.target.value }))}
                placeholder="e.g., 500000"
              />
            </div>
            <div style={formFieldStyle}>
              <label style={labelStyle} htmlFor="buyer-name">
                Buyer Name
              </label>
              <input
                id="buyer-name"
                type="text"
                style={inputStyle}
                value={formData.buyerName}
                onChange={e => updateFormData(d => ({ ...d, buyerName: e.target.value }))}
                placeholder="e.g., Acme Imports GmbH"
              />
            </div>
          </div>
          <div style={formActionsStyle}>
            <Button variant="ghost" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!isFormValid} onClick={handleSubmit}>
              Create Shipment
            </Button>
          </div>
        </div>
      )}

      {/* Shipment List */}
      {shipments.length === 0 ? (
        <div style={{ textAlign: 'center', padding: spacing['2xl'], color: colors.textMuted }}>
          <p>No shipments yet</p>
          <Button variant="primary" onClick={() => setShowForm(true)}>
            Create your first shipment
          </Button>
        </div>
      ) : (
        <div style={shipmentListStyle}>
          {sortShipmentsForList(shipments).map(shipment => {
            const country = REGULATORY_DB[shipment.country as CountryCode]
            const product = PRODUCT_CATEGORIES.find(p => p.id === shipment.product)
            const isExpanded = expandedId === shipment.id
            const destinationRisk = calculateRiskScore(shipment.product, shipment.country, companyProfile).score
            // True only once the invoice was looked up and nothing describes the product.
            const noHsDescription = !!shipment.hsCode && shipment.id in shipmentFacts
              && productDescriptionFor(shipment, shipmentFacts[shipment.id]) === null

            return (
              <div key={shipment.id}>
                <div
                  style={{
                    ...shipmentCardStyle,
                    borderColor: isExpanded ? colors.primary : colors.border,
                    borderBottomLeftRadius: isExpanded ? 0 : borderRadius.lg,
                    borderBottomRightRadius: isExpanded ? 0 : borderRadius.lg,
                  }}
                  onClick={() => {
                    setExpandedId(isExpanded ? null : shipment.id)
                    onSelectShipment(shipment.id)
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      setExpandedId(isExpanded ? null : shipment.id)
                      onSelectShipment(shipment.id)
                    }
                  }}
                  aria-expanded={isExpanded}
                >
                  <span style={{ fontSize: '1.5rem', display: 'inline-flex', alignItems: 'center' }}>{country?.flag || <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.textSubtle }}><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/><polygon points="12 22.08 12 12 3 6.92 3 17.08 12 22.08"/><polygon points="12 22.08 21 17.08 21 6.92 12 12 12 22.08"/><polygon points="12 12 21 6.92 12 1.84 3 6.92 12 12"/></svg>}</span>
                  <div style={shipmentContentStyle}>
                    <div style={shipmentNameStyle}>{shipment.name}</div>
                    {isPhone && (
                      <div style={{ marginBottom: spacing.xs }}>
                        <div style={riskLabelStyle} title={RISK_TITLE}>Destination risk</div>
                        <div style={{ ...riskScoreStyle, fontSize: '1.1rem', color: getRiskColor(destinationRisk) }}>
                          {destinationRisk}
                        </div>
                      </div>
                    )}
                    <div style={shipmentMetaStyle}>
                      <span>{product?.label || shipment.product}</span>
                      <span>→</span>
                      <span>{country?.name || shipment.country}</span>
                      <span>•</span>
                      <span>{shipment.date}</span>
                      <Badge variant={getStatusVariant(shipment.status)} size="sm">
                        {formatStatus(shipment.status)}
                      </Badge>
                      {shipment.gateStatus && (
                        <Badge variant={getGateVariant(shipment.gateStatus)} size="sm">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                            {shipment.gateStatus}
                          </span>
                        </Badge>
                      )}
                      {/* Sanctions auto-screen badge — shown as soon as shipment is saved */}
                      {shipment.sanctionsRisk && shipment.sanctionsRisk !== 'clear' && (
                        <Badge
                          variant={shipment.sanctionsRisk === 'block' ? 'danger' : 'warning'}
                          size="sm"
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            {shipment.sanctionsRisk === 'block' ? (
                              <>
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
                                SANCTIONS BLOCK
                              </>
                            ) : (
                              <>
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                                SANCTIONS FLAG
                              </>
                            )}
                          </span>
                        </Badge>
                      )}
                      {/* CBAM badge — shown for EU shipments with covered HS codes */}
                      {shipment.hsCode && isCBAMScope(shipment.hsCode, shipment.country) && (
                        <Badge variant="info" size="sm">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/><path d="M2 12h20"/></svg>
                            CBAM: {getCBAMSector(shipment.hsCode)}
                          </span>
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm }}>
                    {!isPhone && (
                      <div style={{ textAlign: 'right' }}>
                        <div style={riskLabelStyle} title={RISK_TITLE}>Destination risk</div>
                        <div style={{ ...riskScoreStyle, color: getRiskColor(destinationRisk) }}>
                          {destinationRisk}
                        </div>
                      </div>
                    )}
                    <span style={{ fontSize: '0.75rem', color: colors.textMuted, transition: 'transform 0.2s', transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}>
                      ▼
                    </span>
                  </div>
                </div>
                {isExpanded && (
                  <div style={{
                    padding: spacing.lg,
                    backgroundColor: colors.surface,
                    border: `1px solid ${colors.primary}`,
                    borderTop: 'none',
                    borderBottomLeftRadius: borderRadius.lg,
                    borderBottomRightRadius: borderRadius.lg,
                  }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: spacing.md, marginBottom: spacing.md }}>
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.xs }}>Product</div>
                        <div style={{ fontWeight: 500 }}>{product?.icon} {product?.label || shipment.product}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.xs }}>Destination</div>
                        <div style={{ fontWeight: 500 }}>{country?.flag} {country?.name || shipment.country}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.xs }}>Ship Date</div>
                        <div style={{ fontWeight: 500 }}>{shipment.date}</div>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: spacing.md, marginBottom: spacing.md }}>
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.xs }}>Status</div>
                        <Badge variant={getStatusVariant(shipment.status)}>{formatStatus(shipment.status)}</Badge>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.xs }} title={RISK_TITLE}>Destination risk</div>
                        <div style={{ fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color: getRiskColor(destinationRisk) }}>
                          {`${destinationRisk}/100`}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.xs }}>HS Code</div>
                        <div style={{ fontWeight: 500, fontFamily: "'JetBrains Mono', monospace" }}>{shipment.hsCode || product?.hsPrefix?.join(', ') || 'N/A'}</div>
                      </div>
                    </div>
                    {shipment.shipmentValue && (
                      <div style={{ marginBottom: spacing.md }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.xs }}>Shipment Value</div>
                        <div style={{ fontWeight: 600, fontSize: '1.1rem' }}>{formatMoney(shipment.shipmentValue, shipment.valueCurrency)}</div>
                      </div>
                    )}

                    {/* ── Landed Cost Panel ── */}
                    {shipment.hsCode && shipment.shipmentValue && (
                      <div style={{ marginBottom: spacing.md, padding: spacing.md, backgroundColor: colors.white, borderRadius: borderRadius.md, border: `1px solid ${colors.border}` }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent }}><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Landed Cost Breakdown</h4>
                          </div>
                          <Button
                            variant="primary"
                            className="tap-44"
                            onClick={() => handleCalculateLandedCost(shipment)}
                            disabled={landedCostLoading[shipment.id] || !shipment.valueCurrency?.trim()}
                          >
                            {landedCostLoading[shipment.id] ? 'Calculating...' : (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
                                Calculate Landed Cost
                              </span>
                            )}
                          </Button>
                        </div>

                        {!shipment.valueCurrency?.trim() && (
                          <div style={{ fontSize: '0.8rem', color: colors.textMuted, marginBottom: spacing.sm }}>
                            Set the shipment's currency to calculate landed cost.
                          </div>
                        )}

                        {landedCostFailed[shipment.id] && (
                          <Banner kind="error" text="Landed cost is unavailable right now." onRetry={() => { void handleCalculateLandedCost(shipment) }} />
                        )}

                        {landedCosts[shipment.id] && (() => {
                          const lc = landedCosts[shipment.id]
                          // Printed in the currency the function returned for these figures.
                          const fmt = (n: number) => formatMoney(n, lc.currency, { maximumFractionDigits: 0 })
                          return (
                            <div style={{ display: 'grid', gap: spacing.sm }}>
                              {/* Product Value */}
                              <div style={{ display: 'flex', justifyContent: 'space-between', padding: spacing.sm, backgroundColor: colors.surface, borderRadius: borderRadius.sm }}>
                                <span style={{ fontWeight: 500 }}>Product Value</span>
                                <span style={{ fontWeight: 600, fontFamily: "'JetBrains Mono', monospace" }}>{formatMoney(shipment.shipmentValue!, shipment.valueCurrency, { maximumFractionDigits: 0 })}</span>
                              </div>
                              {/* Duties */}
                              {lc.duties.map((d, i) => (
                                <div key={`d-${i}`} style={{ display: 'flex', justifyContent: 'space-between', padding: spacing.sm, backgroundColor: colors.surfaces.warningBg, borderRadius: borderRadius.sm }}>
                                  <span>{d.description}</span>
                                  <span style={{ fontWeight: 600, fontFamily: "'JetBrains Mono', monospace" }}>{fmt(d.amount)}</span>
                                </div>
                              ))}
                              {/* Taxes */}
                              {lc.taxes.map((t, i) => (
                                <div key={`t-${i}`} style={{ display: 'flex', justifyContent: 'space-between', padding: spacing.sm, backgroundColor: colors.surfaces.infoBg, borderRadius: borderRadius.sm }}>
                                  <span>{t.description}</span>
                                  <span style={{ fontWeight: 600, fontFamily: "'JetBrains Mono', monospace" }}>{fmt(t.amount)}</span>
                                </div>
                              ))}
                              {/* Fees */}
                              {lc.fees.map((f, i) => (
                                <div key={`f-${i}`} style={{ display: 'flex', justifyContent: 'space-between', padding: spacing.sm, backgroundColor: colors.surfaces.neutralBg, borderRadius: borderRadius.sm }}>
                                  <span>{f.description}</span>
                                  <span style={{ fontWeight: 600, fontFamily: "'JetBrains Mono', monospace" }}>{fmt(f.amount)}</span>
                                </div>
                              ))}
                              {/* Grand Total */}
                              <div style={{ display: 'flex', justifyContent: 'space-between', padding: spacing.md, backgroundColor: colors.surfaces.successBg, borderRadius: borderRadius.md, border: `1px solid ${colors.status.success}44`, marginTop: spacing.xs }}>
                                <span style={{ fontWeight: 700, fontSize: '1.05rem' }}>Total Landed Cost</span>
                                <span style={{ fontWeight: 700, fontSize: '1.15rem', fontFamily: "'JetBrains Mono', monospace", color: colors.surfaces.successText }}>{fmt(lc.grand_total)}</span>
                              </div>
                              {/* Zonos Data Attribution */}
                              <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: spacing.sm,
                                padding: spacing.sm,
                                backgroundColor: colors.surface,
                                borderRadius: borderRadius.sm,
                                border: `1px solid ${colors.border}`,
                                color: colors.textMuted,
                              }}>
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent, flexShrink: 0 }}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                                <div>
                                  <strong style={{ display: 'block', fontSize: '0.85rem' }}>Powered by Zonos</strong>
                                  <span style={{ fontSize: '0.75rem', color: colors.textMuted }}>
                                    Duty and tax estimates based on Zonos classification data. Verify final amounts with your freight forwarder before invoicing.
                                  </span>
                                </div>
                              </div>
                            </div>
                          )
                        })()}
                      </div>
                    )}
                    {country?.cbam?.active && (
                      <div style={{ padding: spacing.sm, backgroundColor: `${colors.risk.high}11`, border: `1px solid ${colors.risk.high}33`, borderRadius: borderRadius.md, fontSize: '0.875rem', marginBottom: spacing.sm }}>
                        <strong>CBAM Notice:</strong> This destination has active CBAM requirements. Ensure carbon emissions data is prepared.
                      </div>
                    )}
                    {country?.packaging && country.packaging.length > 0 && (
                      <div style={{ fontSize: '0.875rem', color: colors.textMuted, marginBottom: spacing.sm }}>
                        <strong>Packaging:</strong> {country.packaging.join(' · ')}
                      </div>
                    )}

                    {/* Pre-Shipment Compliance Gate Panel */}
                    {isBeforeCustoms(shipment) ? renderGateCheckPanel(shipment) : renderStoredGate(shipment)}

                    {/* HS Code Mismatch Detector */}
                    {shipment.hsCode && (
                      <div style={{ marginTop: spacing.md, padding: spacing.md, backgroundColor: colors.white, borderRadius: borderRadius.md, border: `1px solid ${colors.border}` }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                            <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>HS Code Mismatch Check</h4>
                            <span style={{ fontSize: '0.72rem', color: colors.textMuted, fontWeight: 400 }}>— AI-powered CESTAT analysis</span>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="tap-44"
                            onClick={() => handleCheckHSMismatch(shipment)}
                            disabled={hsMismatchLoading[shipment.id] || noHsDescription}
                          >
                            {hsMismatchLoading[shipment.id] ? 'Analysing…' : hsMismatchResults[shipment.id] ? 'Re-check' : 'Check HS Code'}
                          </Button>
                        </div>

                        {noHsDescription && (
                          <div style={{ fontSize: '0.8rem', color: colors.textMuted, padding: `${spacing.sm} 0` }}>
                            Add a product description on the shipment's invoice to run this check.
                          </div>
                        )}

                        {hsMismatchFailed[shipment.id] && (
                          <Banner kind="error" text="This check is unavailable right now." onRetry={() => { void handleCheckHSMismatch(shipment) }} />
                        )}

                        {hsMismatchLoading[shipment.id] && (
                          <div style={{ fontSize: '0.8rem', color: colors.textMuted, padding: `${spacing.sm} 0` }}>
                            Consulting CESTAT classification database…
                          </div>
                        )}

                        {hsMismatchResults[shipment.id] && (() => {
                          const r = hsMismatchResults[shipment.id]
                          const riskColor = r.risk === 'high' ? colors.risk.high : r.risk === 'medium' ? colors.risk.medium : r.risk === 'low' ? colors.risk.low : colors.status.success
                          const riskBg = r.risk === 'high' ? colors.surfaces.dangerBg : r.risk === 'medium' ? colors.surfaces.warningBg : r.risk === 'low' ? `${colors.risk.low}15` : colors.surfaces.successBg
                          return (
                            <div>
                              {/* Verdict banner */}
                              <div style={{ padding: spacing.sm, borderRadius: borderRadius.md, backgroundColor: riskBg, border: `1px solid ${riskColor}33`, marginBottom: spacing.sm }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm }}>
                                  <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: riskColor, flexShrink: 0 }} />
                                  <span style={{ fontWeight: 600, color: riskColor, fontSize: '0.85rem', textTransform: 'uppercase' as const, letterSpacing: '0.04em' }}>
                                    {r.mismatch ? `Mismatch — ${r.risk} risk` : 'Code looks correct'}
                                  </span>
                                  <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: colors.textMuted }}>
                                    {r.confidence}% confidence
                                  </span>
                                </div>
                                <div style={{ marginTop: spacing.xs, fontSize: '0.8rem', color: colors.text }}>{r.summary}</div>
                              </div>

                              {/* Current code */}
                              <div style={{ fontSize: '0.78rem', color: colors.textMuted, marginBottom: spacing.xs }}>
                                <strong>Declared:</strong> {r.currentCode.code} — {r.currentCode.description}
                              </div>

                              {/* Findings */}
                              {r.findings.length > 0 && (
                                <div style={{ marginBottom: spacing.sm }}>
                                  {r.findings.map((f, i) => (
                                    <div key={i} style={{ display: 'flex', gap: '6px', fontSize: '0.78rem', color: colors.text, padding: '3px 0' }}>
                                      <span style={{ color: riskColor, flexShrink: 0 }}>→</span>
                                      <span>{f}</span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Suggested codes */}
                              {r.suggestedCodes.length > 0 && (
                                <div style={{ marginBottom: spacing.sm }}>
                                  <div style={{ fontSize: '0.72rem', fontWeight: 600, color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: '0.5px', marginBottom: spacing.xs }}>
                                    Suggested codes
                                  </div>
                                  {r.suggestedCodes.map((sc, i) => (
                                    <div key={i} style={{ fontSize: '0.78rem', padding: '4px 0', borderBottom: `1px solid ${colors.border}`, display: 'flex', gap: spacing.sm, alignItems: 'flex-start' }}>
                                      <code style={{ fontFamily: 'monospace', fontWeight: 600, color: colors.primary, flexShrink: 0 }}>{sc.code}</code>
                                      <div>
                                        <div>{sc.description}</div>
                                        <div style={{ color: colors.textMuted, fontSize: '0.72rem' }}>{sc.reason}</div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Penalty risk */}
                              {r.mismatch && r.penaltyRisk && (
                                <div style={{ fontSize: '0.75rem', color: colors.risk.high, padding: `${spacing.xs} ${spacing.sm}`, backgroundColor: colors.surfaces.dangerBg, borderRadius: borderRadius.sm, marginTop: spacing.xs }}>
                                  <strong>Penalty risk:</strong> {r.penaltyRisk}
                                </div>
                              )}
                            </div>
                          )
                        })()}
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
                      <Button variant="primary" onClick={() => handleGenerateDealPack(shipment)}>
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
                          style={{
                            backgroundColor: colors.primary,
                            color: 'white',
                            borderColor: colors.primary,
                          }}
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
                            backgroundColor: colors.primary,
                            borderRadius: borderRadius.sm,
                            color: colors.accent,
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
                              variant="primary"
                              onClick={() => handleSubmitTReDS(shipment)}
                              disabled={tredsLoading[shipment.id]}
                              style={{ backgroundColor: colors.status.success, borderColor: colors.status.success }}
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
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
