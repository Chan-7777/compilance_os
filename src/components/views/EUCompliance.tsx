// ============================================================================
// EU Compliance View — Document Drafting & Supply Chain Due Diligence
// Only relevant when EU is a selected target market.
// ============================================================================

import { useState } from 'react'
import { Card, CardContent } from '@/components/Card'
import { Button } from '@/components/Button'
import { Badge } from '@/components/Badge'
import { CountryChip } from '@/components/ds/Chip'
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/Tabs'
import { colors, spacing, borderRadius } from '@theme/index'
import {
  generateGSPStatement,
  generateREXDeclaration,
  generateEUDRDueDiligenceStatement,
  type GSPStatementData,
  type REXData,
  type EUDRData,
} from '@/lib/eu-documents'
import { euGspStatusForIndia, type EuGspResult } from '@/lib/gsp'
import { savingCheckNote } from '@/lib/fta-savings'
import type { CompanyProfile, CountryCode, Shipment } from '@/types'

// ─── Props ───────────────────────────────────────────────────────────────────

export interface EUComplianceProps {
  companyProfile: CompanyProfile
  selectedProduct: string
  selectedCountries: CountryCode[]
  shipments: Shipment[]
}

// ─── Shared Styles ───────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 14px',
  border: `1px solid ${colors.border}`,
  borderRadius: borderRadius.md,
  fontSize: '0.875rem',
  outline: 'none',
  boxSizing: 'border-box',
  fontFamily: 'inherit',
  backgroundColor: colors.white,
  color: colors.text,
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.8rem',
  fontWeight: 600,
  color: colors.textMuted,
  marginBottom: spacing.xs,
}

const fieldStyle: React.CSSProperties = {
  marginBottom: spacing.md,
}

const sectionTitleStyle: React.CSSProperties = {
  fontSize: '1.125rem',
  fontWeight: 700,
  margin: 0,
  color: colors.text,
}

const sectionDescStyle: React.CSSProperties = {
  fontSize: '0.875rem',
  color: colors.textMuted,
  margin: `${spacing.xs} 0 ${spacing.lg}`,
  lineHeight: 1.6,
}

// ─── EUDR commodity list ─────────────────────────────────────────────────────

const EUDR_COMMODITIES = [
  'cattle', 'leather', 'hide', 'beef', 'cocoa', 'chocolate', 'coffee',
  'palm oil', 'palm', 'soy', 'soya', 'soybean', 'wood', 'timber', 'lumber',
  'furniture', 'pulp', 'paper', 'rubber', 'latex',
]

function isEUDRInScope(product: string): boolean {
  const lower = product.toLowerCase()
  return EUDR_COMMODITIES.some(c => lower.includes(c))
}

// ─── Helper: section header row ──────────────────────────────────────────────

function SectionHeader({
  title,
  badge,
  badgeVariant = 'default',
}: {
  title: string
  badge?: string
  badgeVariant?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info'
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: spacing.sm,
        marginBottom: spacing.xs,
        flexWrap: 'wrap',
      }}
    >
      <h3 style={sectionTitleStyle}>{title}</h3>
      {badge && (
        <Badge variant={badgeVariant} size="sm">
          {badge}
        </Badge>
      )}
    </div>
  )
}

// ─── Helper: form field ───────────────────────────────────────────────────────

function Field({
  label,
  children,
  style,
}: {
  label: string
  children: React.ReactNode
  style?: React.CSSProperties
}) {
  return (
    <div style={{ ...fieldStyle, ...style }}>
      <label style={labelStyle}>{label}</label>
      {children}
    </div>
  )
}

// ─── GSP / REX gate (FIX-19) ─────────────────────────────────────────────────

const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'INR'] as const
type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number]
const isSupportedCurrency = (c: string | undefined): c is SupportedCurrency =>
  !!c && (SUPPORTED_CURRENCIES as readonly string[]).includes(c)

const hsDigits = (hs: string) => hs.replace(/\D/g, '')

/**
 * Whether a GSP statement or REX declaration may be generated for this HS code,
 * and if not, the reason to print beside the button. An unconfirmed status can be
 * generated only after the user ticks that they read the note; the tick belongs to
 * one HS code, so changing the code clears it.
 */
function documentGate(
  result: EuGspResult,
  hs: string,
  acknowledgedFor: string | null,
): { blocked: boolean; reason: string | null; needsAck: boolean } {
  switch (result.status) {
    case 'unknown-hs':
      return { blocked: true, reason: 'Enter a valid HS code first.', needsAck: false }
    case 'suspended':
      return {
        blocked: true,
        reason: `GSP is suspended for India in section ${result.section}, so this cannot be generated for this HS code.`,
        needsAck: false,
      }
    case 'not-covered':
      return {
        blocked: true,
        reason: 'This HS code gets no EU GSP preference, so this cannot be generated for it.',
        needsAck: false,
      }
    case 'unconfirmed': {
      const acknowledged = acknowledgedFor !== null && acknowledgedFor === hsDigits(hs)
      return {
        blocked: !acknowledged,
        reason: acknowledged ? null : 'Tick "I have read this note" above to enable this button.',
        needsAck: true,
      }
    }
    default:
      return { blocked: false, reason: null, needsAck: false }
  }
}

// ─── Tab 1: Document Drafting ─────────────────────────────────────────────────

function DocumentDraftingTab({
  companyProfile,
  selectedProduct,
  shipments,
}: {
  companyProfile: CompanyProfile
  selectedProduct: string
  shipments: Shipment[]
}) {
  // ── Section A: GSP State ──
  const [gsp, setGsp] = useState<Omit<GSPStatementData, 'exporterName' | 'exporterIEC'>>({
    buyerName: '',
    buyerCountry: 'EU',
    exporterAddress: '',
    productDescription: selectedProduct,
    hsCode: '',
    invoiceNumber: '',
    invoiceDate: '',
    shipmentValue: 0,
    currency: 'USD',
    // No rates are loaded for the GSP form, so the statement prints none.
    mfnRate: null,
    gspRate: null,
    originDeclaration: 'The exporter of the products covered by this document declares that, except where otherwise clearly indicated, these products are of Indian preferential origin.',
    quantity: '',
    unit: 'pcs',
  })
  const [gspLoading, setGspLoading] = useState(false)

  const today = new Date().toISOString().slice(0, 10)
  const [gspAckFor, setGspAckFor] = useState<string | null>(null)
  const gspStatus = euGspStatusForIndia(gsp.hsCode, today)
  const gspGate = documentGate(gspStatus, gsp.hsCode, gspAckFor)
  const euShipments = shipments.filter(s => s.country === 'EU')

  // No GSP rate is loaded, so no saving is computed (it was a fixed 7.5%).
  const gspDutySaving = gspStatus.status === 'suspended' || gspStatus.status === 'not-covered'
    ? 'No GSP saving: MFN duty applies to this HS code (see below).'
    : savingCheckNote('EU')

  const handleGenerateGSP = async () => {
    setGspLoading(true)
    try {
      await generateGSPStatement({
        ...gsp,
        exporterName: companyProfile.name,
        exporterIEC: companyProfile.iec ?? '',
      })
    } finally {
      setGspLoading(false)
    }
  }

  // ── Section C: REX Declaration ──
  const [rex, setRex] = useState<REXData>({
    rexNumber: '',
    exporterName: companyProfile.name,
    exporterAddress: '',
    exporterIEC: companyProfile.iec ?? '',
    originCriteria: 'Wholly Obtained',
    invoiceNumber: '',
    invoiceDate: '',
    productDescription: selectedProduct,
    hsCode: '',
    shipmentValue: 0,
    currency: 'USD',
  })
  const [rexLoading, setRexLoading] = useState(false)
  const [rexAckFor, setRexAckFor] = useState<string | null>(null)
  const rexStatus = euGspStatusForIndia(rex.hsCode, today)
  const rexGate = documentGate(rexStatus, rex.hsCode, rexAckFor)

  // Copy one of the user's own EU shipments into both forms. A value is copied only
  // with a currency the shipment states and the forms offer; a field the shipment has
  // nothing for keeps what is already typed.
  const useShipment = (s: Shipment) => {
    const hasValue = (s.shipmentValue ?? 0) > 0 && isSupportedCurrency(s.valueCurrency)
    const value = hasValue ? { shipmentValue: s.shipmentValue as number, currency: s.valueCurrency as SupportedCurrency } : {}
    setGsp(p => ({
      ...p,
      hsCode: s.hsCode ?? p.hsCode,
      buyerName: s.buyerName ?? p.buyerName,
      productDescription: s.product || p.productDescription,
      ...value,
    }))
    setRex(p => ({
      ...p,
      hsCode: s.hsCode ?? p.hsCode,
      productDescription: s.product || p.productDescription,
      ...value,
    }))
  }

  const handleGenerateREX = async () => {
    setRexLoading(true)
    try {
      await generateREXDeclaration({ ...rex, exporterName: companyProfile.name })
    } finally {
      setRexLoading(false)
    }
  }

  return (
    <div>
      {/* Section A: GSP Statement on Origin */}
      <div style={{ marginBottom: spacing.xl }}>
        <SectionHeader
          title="GSP Statement on Origin"
          badge={gspStatus.status === 'suspended' || gspStatus.status === 'not-covered' ? 'GSP suspended for this HS' : 'Check GSP status'}
          badgeVariant={gspStatus.status === 'suspended' || gspStatus.status === 'not-covered' ? 'danger' : 'warning'}
        />
        <p style={sectionDescStyle}>
          EU GSP is suspended for India in 12 product sections from 1 Jan 2026 (Reg (EU) 2025/1909),
          including steel, machinery, chemicals and textiles. For other products, the exporter
          statement claims the GSP rate. From 1 Jan 2027 a new EU GSP regulation applies; India&apos;s
          status under it is unconfirmed.
        </p>
        <EuGspShipments shipments={euShipments} today={today} onUse={useShipment} />
        <Card>
          <CardContent>
            <Field label="Buyer Name">
              <input
                type="text"
                style={inputStyle}
                value={gsp.buyerName}
                placeholder="e.g. ABC GmbH"
                onChange={e => setGsp(p => ({ ...p, buyerName: e.target.value }))}
              />
            </Field>
            <Field label="Buyer Country">
              <input
                type="text"
                style={inputStyle}
                value={gsp.buyerCountry}
                onChange={e => setGsp(p => ({ ...p, buyerCountry: e.target.value }))}
              />
            </Field>
            <Field label="Product Description">
              <input
                type="text"
                style={inputStyle}
                value={gsp.productDescription}
                onChange={e => setGsp(p => ({ ...p, productDescription: e.target.value }))}
              />
            </Field>
            <Field label="HS Code">
              <input
                type="text"
                style={inputStyle}
                value={gsp.hsCode}
                placeholder="e.g. 6109.10"
                onChange={e => setGsp(p => ({ ...p, hsCode: e.target.value }))}
              />
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: spacing.md }}>
              <Field label="Invoice Number">
                <input
                  type="text"
                  style={inputStyle}
                  value={gsp.invoiceNumber}
                  placeholder="e.g. INV-2024-001"
                  onChange={e => setGsp(p => ({ ...p, invoiceNumber: e.target.value }))}
                />
              </Field>
              <Field label="Invoice Date">
                <input
                  type="date"
                  style={inputStyle}
                  value={gsp.invoiceDate}
                  onChange={e => setGsp(p => ({ ...p, invoiceDate: e.target.value }))}
                />
              </Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: spacing.md }}>
              <Field label="Shipment Value">
                <input
                  type="number"
                  style={inputStyle}
                  data-testid="gsp-shipment-value"
                  value={gsp.shipmentValue || ''}
                  placeholder="e.g. 500000"
                  min={0}
                  onChange={e => setGsp(p => ({ ...p, shipmentValue: Number(e.target.value) }))}
                />
              </Field>
              <Field label="Currency">
                <select
                  style={inputStyle}
                  data-testid="gsp-currency"
                  value={gsp.currency}
                  onChange={e => setGsp(p => ({ ...p, currency: e.target.value }))}
                >
                  {SUPPORTED_CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: spacing.md }}>
              <Field label="Quantity">
                <input
                  type="text"
                  style={inputStyle}
                  value={gsp.quantity}
                  placeholder="e.g. 500"
                  onChange={e => setGsp(p => ({ ...p, quantity: e.target.value }))}
                />
              </Field>
              <Field label="Unit">
                <input
                  type="text"
                  style={inputStyle}
                  value={gsp.unit}
                  placeholder="e.g. pcs / kg"
                  onChange={e => setGsp(p => ({ ...p, unit: e.target.value }))}
                />
              </Field>
            </div>

            {/* Info box */}
            <div
              style={{
                padding: spacing.md,
                backgroundColor: `${colors.risk.low}10`,
                border: `1px solid ${colors.risk.low}40`,
                borderRadius: borderRadius.md,
                fontSize: '0.8rem',
                color: colors.risk.low,
                marginBottom: spacing.md,
                fontWeight: 500,
              }}
            >
              <span data-testid="gsp-duty-saving">{gspDutySaving}</span>
            </div>
            <GspStatusNote result={gspStatus} />
            {gspGate.needsAck && (
              <AckTick
                checked={gspAckFor !== null && gspAckFor === hsDigits(gsp.hsCode)}
                onChange={on => setGspAckFor(on ? hsDigits(gsp.hsCode) : null)}
              />
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' }}>
              <Button
                variant="primary"
                onClick={handleGenerateGSP}
                disabled={gspLoading || gspGate.blocked}
                loading={gspLoading}
              >
                Generate GSP Statement
              </Button>
              {gspGate.reason && (
                <span data-testid="gsp-block-reason" style={blockReasonStyle}>{gspGate.reason}</span>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* The single-line EU commercial invoice was retired for the multi-line
          one in the Invoices view, which prints from an issued snapshot. */}
      <div style={{ marginBottom: spacing.xl }}>
        <SectionHeader title="Commercial Invoice & Packing List" />
        <p style={sectionDescStyle}>
          Commercial invoices now live under <strong>Invoices</strong> in the sidebar: multiple lines,
          packing list, bank details and the buyer&apos;s EORI / VAT number.
        </p>
      </div>

      {/* Section C: REX Supplier's Declaration */}
      <div style={{ marginBottom: spacing.xl }}>
        <SectionHeader title="REX Supplier's Declaration" />
        <p style={sectionDescStyle}>
          Registered Exporter (REX) declaration for EU preferential tariff. Any exporter may make out
          a statement on origin for a consignment of originating products worth up to EUR 6,000; above
          that the exporter must be registered (Art 78(1), Reg (EU) 2015/2447). Not usable for a product
          in a GSP section suspended for India.
        </p>
        <Card>
          <CardContent>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: spacing.md }}>
              <Field label="REX Number">
                <input
                  type="text"
                  style={inputStyle}
                  value={rex.rexNumber}
                  placeholder="e.g. IN/REX/12345"
                  onChange={e => setRex(p => ({ ...p, rexNumber: e.target.value }))}
                />
              </Field>
              <Field label="Origin Criteria">
                <select
                  style={inputStyle}
                  value={rex.originCriteria}
                  onChange={e =>
                    setRex(p => ({
                      ...p,
                      originCriteria: e.target.value as REXData['originCriteria'],
                    }))
                  }
                >
                  <option value="Wholly Obtained">Wholly Obtained</option>
                  <option value="Sufficient Processing">Sufficient Processing</option>
                  <option value="Specific Rule">Specific Rule</option>
                </select>
              </Field>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: spacing.md }}>
              <Field label="Invoice Number">
                <input
                  type="text"
                  style={inputStyle}
                  value={rex.invoiceNumber}
                  placeholder="e.g. INV-2024-001"
                  onChange={e => setRex(p => ({ ...p, invoiceNumber: e.target.value }))}
                />
              </Field>
              <Field label="Invoice Date">
                <input
                  type="date"
                  style={inputStyle}
                  value={rex.invoiceDate}
                  onChange={e => setRex(p => ({ ...p, invoiceDate: e.target.value }))}
                />
              </Field>
            </div>

            <Field label="Product Description">
              <input
                type="text"
                style={inputStyle}
                value={rex.productDescription}
                onChange={e => setRex(p => ({ ...p, productDescription: e.target.value }))}
              />
            </Field>
            <Field label="HS Code">
              <input
                type="text"
                style={inputStyle}
                value={rex.hsCode}
                placeholder="e.g. 6109.10"
                onChange={e => setRex(p => ({ ...p, hsCode: e.target.value }))}
              />
            </Field>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: spacing.md }}>
              <Field label="Shipment Value">
                <input
                  type="number"
                  style={inputStyle}
                  value={rex.shipmentValue || ''}
                  placeholder="0"
                  min={0}
                  onChange={e => setRex(p => ({ ...p, shipmentValue: Number(e.target.value) }))}
                />
              </Field>
              <Field label="Currency">
                <select
                  style={inputStyle}
                  value={rex.currency}
                  onChange={e =>
                    setRex(p => ({ ...p, currency: e.target.value as REXData['currency'] }))
                  }
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="INR">INR</option>
                </select>
              </Field>
            </div>

            <GspStatusNote result={rexStatus} />
            {rexGate.needsAck && (
              <AckTick
                checked={rexAckFor !== null && rexAckFor === hsDigits(rex.hsCode)}
                onChange={on => setRexAckFor(on ? hsDigits(rex.hsCode) : null)}
              />
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' }}>
              <Button
                variant="primary"
                onClick={handleGenerateREX}
                disabled={rexLoading || rexGate.blocked}
                loading={rexLoading}
              >
                Generate REX Declaration
              </Button>
              {rexGate.reason && (
                <span data-testid="rex-block-reason" style={blockReasonStyle}>{rexGate.reason}</span>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

// ─── Tab 2: Supply Chain Due Diligence ────────────────────────────────────────

const CSDDD_ITEMS = [
  'Human rights policy documented and published',
  'Environmental due diligence process in place',
  'Supplier code of conduct signed by tier-1 suppliers',
  'Grievance mechanism available for workers',
  'Climate transition plan aligned with 1.5°C pathway',
  'Supply chain mapping completed (tier-1 minimum)',
  'Annual sustainability report published',
  'Third-party audit conducted in last 2 years',
]

const FORCED_LABOUR_QUESTIONS = [
  'Do you have a documented recruitment policy prohibiting forced labour?',
  'Are all workers free to leave employment without penalty?',
  'Do workers retain their own identity documents?',
  'Is overtime voluntary and compensated per local law?',
  'Do you conduct annual audits of your supply chain for forced labour risks?',
]

function SupplyChainTab({ selectedProduct }: { selectedProduct: string }) {
  // ── Section A: EUDR ──
  const eudrInScope = isEUDRInScope(selectedProduct)
  const [eudr, setEudr] = useState<EUDRData>({
    operatorName: '',
    operatorAddress: '',
    productDescription: selectedProduct,
    hsCode: '',
    commodityType: selectedProduct,
    countryOfProduction: 'India',
    geoCoordinates: '',
    invoiceNumber: '',
    quantity: '',
    declarationDate: new Date().toISOString().split('T')[0],
    traceabilitySystem: '',
  })
  const [eudrLoading, setEudrLoading] = useState(false)

  const handleGenerateEUDR = async () => {
    setEudrLoading(true)
    try {
      await generateEUDRDueDiligenceStatement(eudr)
    } finally {
      setEudrLoading(false)
    }
  }

  // ── Section B: CSDDD ──
  const [csdddChecked, setCsdddChecked] = useState<Record<number, boolean>>({})
  const csdddCount = Object.values(csdddChecked).filter(Boolean).length
  const csdddPct = Math.round((csdddCount / CSDDD_ITEMS.length) * 100)

  const csdddBarColor =
    csdddPct >= 80 ? colors.risk.low : csdddPct >= 50 ? colors.risk.medium : colors.risk.high

  // ── Section C: Forced Labour ──
  const [flAnswers, setFlAnswers] = useState<Record<number, 'yes' | 'no' | null>>(
    Object.fromEntries(FORCED_LABOUR_QUESTIONS.map((_, i) => [i, null]))
  )

  const flAnswered = Object.values(flAnswers).filter(v => v !== null).length
  const flYes = Object.values(flAnswers).filter(v => v === 'yes').length
  const flNo = Object.values(flAnswers).filter(v => v === 'no').length

  type FlRisk = 'low' | 'medium' | 'high' | null
  let flRisk: FlRisk = null
  if (flAnswered === FORCED_LABOUR_QUESTIONS.length) {
    if (flNo > 0) flRisk = 'high'
    else if (flYes < FORCED_LABOUR_QUESTIONS.length) flRisk = 'medium'
    else flRisk = 'low'
  }

  const flRiskConfig: Record<
    NonNullable<FlRisk>,
    { label: string; color: string; bg: string; border: string }
  > = {
    low: {
      label: 'Low Risk',
      color: colors.risk.low,
      bg: `${colors.risk.low}10`,
      border: `${colors.risk.low}40`,
    },
    medium: {
      label: 'Medium Risk — address gaps before 2027',
      color: colors.risk.medium,
      bg: `${colors.risk.medium}10`,
      border: `${colors.risk.medium}40`,
    },
    high: {
      label: 'High Risk — immediate action required',
      color: colors.risk.high,
      bg: `${colors.risk.high}10`,
      border: `${colors.risk.high}40`,
    },
  }

  return (
    <div>
      {/* Section A: EUDR */}
      <div style={{ marginBottom: spacing.xl }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: spacing.sm,
            marginBottom: spacing.xs,
            flexWrap: 'wrap',
          }}
        >
          <h3 style={sectionTitleStyle}>EU Deforestation Regulation (EUDR) Check</h3>
          <Badge variant={eudrInScope ? 'danger' : 'success'} size="sm">
            {eudrInScope ? 'In Scope' : 'Not in Scope'}
          </Badge>
        </div>

        {eudrInScope ? (
          <>
            {/* Warning card */}
            <div
              style={{
                padding: spacing.md,
                backgroundColor: `${colors.risk.high}08`,
                border: `1px solid ${colors.risk.high}30`,
                borderRadius: borderRadius.lg,
                marginBottom: spacing.lg,
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  color: colors.risk.high,
                  fontSize: '0.9rem',
                  marginBottom: spacing.sm,
                }}
              >
                Your product category falls under EUDR scope. EU buyers will require a Due
                Diligence Statement before accepting shipment from Jan 2025.
              </div>
              <div
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: colors.text,
                  marginBottom: spacing.xs,
                }}
              >
                Required documents:
              </div>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: '1.2rem',
                  fontSize: '0.8rem',
                  color: colors.text,
                  lineHeight: 1.7,
                }}
              >
                <li>Geo-coordinates of production area</li>
                <li>Supply chain traceability records</li>
                <li>Non-deforestation declaration</li>
                <li>Third-party verification (recommended)</li>
              </ul>
            </div>

            {/* EUDR form */}
            <Card>
              <CardContent>
                <Field label="Product Description">
                  <input
                    type="text"
                    style={inputStyle}
                    value={eudr.productDescription}
                    onChange={e => setEudr(p => ({ ...p, productDescription: e.target.value }))}
                  />
                </Field>
                <Field label="Exporter Name">
                  <input
                    type="text"
                    style={inputStyle}
                    value={eudr.operatorName}
                    placeholder="Your company name"
                    onChange={e => setEudr(p => ({ ...p, operatorName: e.target.value }))}
                  />
                </Field>
                <Field label="Country of Production">
                  <input
                    type="text"
                    style={inputStyle}
                    value={eudr.countryOfProduction}
                    onChange={e => setEudr(p => ({ ...p, countryOfProduction: e.target.value }))}
                  />
                </Field>
                <Field label="Geo-coordinates (optional)">
                  <input
                    type="text"
                    style={inputStyle}
                    value={eudr.geoCoordinates ?? ''}
                    placeholder="e.g. 12.9716° N, 77.5946° E"
                    onChange={e => setEudr(p => ({ ...p, geoCoordinates: e.target.value }))}
                  />
                </Field>
                <Field label="Traceability System">
                  <input
                    type="text"
                    style={inputStyle}
                    value={eudr.traceabilitySystem}
                    placeholder="e.g. FSC Chain of Custody, Internal traceability records"
                    onChange={e => setEudr(p => ({ ...p, traceabilitySystem: e.target.value }))}
                  />
                </Field>
                <Field label="Quantity">
                  <input
                    type="text"
                    style={inputStyle}
                    value={eudr.quantity}
                    placeholder="e.g. 5000 kg"
                    onChange={e => setEudr(p => ({ ...p, quantity: e.target.value }))}
                  />
                </Field>

                <Button
                  variant="primary"
                  onClick={handleGenerateEUDR}
                  disabled={eudrLoading}
                  loading={eudrLoading}
                >
                  Generate EUDR Statement
                </Button>
              </CardContent>
            </Card>
          </>
        ) : (
          <div
            style={{
              padding: spacing.md,
              backgroundColor: `${colors.risk.low}10`,
              border: `1px solid ${colors.risk.low}40`,
              borderRadius: borderRadius.lg,
              fontSize: '0.875rem',
              color: colors.risk.low,
              fontWeight: 500,
            }}
          >
            Your current product is not in EUDR scope. No deforestation declaration required.
          </div>
        )}
      </div>

      {/* Section B: CSDDD */}
      <div style={{ marginBottom: spacing.xl }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: spacing.sm,
            marginBottom: spacing.xs,
            flexWrap: 'wrap',
          }}
        >
          <h3 style={sectionTitleStyle}>Corporate Sustainability Due Diligence (CSDDD)</h3>
          <Badge variant="warning" size="sm">
            Mandatory from 2027
          </Badge>
        </div>
        <p style={sectionDescStyle}>
          EU buyers (large companies) will require their Indian suppliers to demonstrate CSDDD
          readiness. Start preparing now.
        </p>

        <Card>
          <CardContent>
            {/* Progress bar */}
            <div style={{ marginBottom: spacing.lg }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.8rem',
                  color: colors.textMuted,
                  marginBottom: spacing.xs,
                  fontWeight: 600,
                }}
              >
                <span>Readiness</span>
                <span style={{ color: csdddBarColor, fontWeight: 700 }}>
                  {csdddCount}/{CSDDD_ITEMS.length} ({csdddPct}%)
                </span>
              </div>
              <div
                style={{
                  height: 8,
                  backgroundColor: colors.border,
                  borderRadius: borderRadius.full,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${csdddPct}%`,
                    backgroundColor: csdddBarColor,
                    borderRadius: borderRadius.full,
                    transition: 'width 0.3s ease, background-color 0.3s ease',
                  }}
                />
              </div>
            </div>

            {/* Checklist items */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.sm }}>
              {CSDDD_ITEMS.map((item, i) => {
                const checked = !!csdddChecked[i]
                return (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: spacing.sm,
                      padding: `${spacing.sm} ${spacing.md}`,
                      backgroundColor: checked ? `${colors.risk.low}08` : colors.surface,
                      border: `1px solid ${checked ? colors.risk.low + '40' : colors.border}`,
                      borderRadius: borderRadius.md,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                    onClick={() =>
                      setCsdddChecked(prev => ({ ...prev, [i]: !prev[i] }))
                    }
                  >
                    {/* Checkbox */}
                    <div
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: borderRadius.sm,
                        border: `2px solid ${checked ? colors.risk.low : colors.border}`,
                        backgroundColor: checked ? colors.risk.low : colors.white,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: 1,
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {checked && (
                        <svg
                          width="10"
                          height="8"
                          viewBox="0 0 10 8"
                          fill="none"
                          style={{ display: 'block' }}
                        >
                          <path
                            d="M1 4L3.5 6.5L9 1"
                            stroke="white"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </div>
                    <span
                      style={{
                        fontSize: '0.875rem',
                        color: checked ? colors.text : colors.textMuted,
                        lineHeight: 1.5,
                        userSelect: 'none',
                        textDecoration: checked ? 'none' : 'none',
                        fontWeight: checked ? 500 : 400,
                      }}
                    >
                      {item}
                    </span>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Section C: Forced Labour */}
      <div style={{ marginBottom: spacing.xl }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: spacing.sm,
            marginBottom: spacing.xs,
            flexWrap: 'wrap',
          }}
        >
          <h3 style={sectionTitleStyle}>EU Forced Labour Regulation</h3>
          <Badge variant="warning" size="sm">
            In Force 2027
          </Badge>
        </div>
        <p style={sectionDescStyle}>
          Products made with forced labour will be banned from EU market. Complete this
          self-assessment.
        </p>

        <Card>
          <CardContent>
            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
              {FORCED_LABOUR_QUESTIONS.map((q, i) => {
                const answer = flAnswers[i]
                return (
                  <div
                    key={i}
                    style={{
                      padding: spacing.md,
                      border: `1px solid ${
                        answer === 'yes'
                          ? colors.risk.low + '40'
                          : answer === 'no'
                          ? colors.risk.high + '40'
                          : colors.border
                      }`,
                      borderRadius: borderRadius.md,
                      backgroundColor:
                        answer === 'yes'
                          ? `${colors.risk.low}08`
                          : answer === 'no'
                          ? `${colors.risk.high}08`
                          : colors.white,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.875rem',
                        color: colors.text,
                        marginBottom: spacing.sm,
                        fontWeight: 500,
                        lineHeight: 1.5,
                      }}
                    >
                      {i + 1}. {q}
                    </div>
                    <div style={{ display: 'flex', gap: spacing.md }}>
                      {(['yes', 'no'] as const).map(val => (
                        <label
                          key={val}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: spacing.xs,
                            cursor: 'pointer',
                            fontSize: '0.875rem',
                            fontWeight: answer === val ? 600 : 400,
                            color:
                              answer === val
                                ? val === 'yes'
                                  ? colors.risk.low
                                  : colors.risk.high
                                : colors.textMuted,
                          }}
                        >
                          <input
                            type="radio"
                            name={`fl-q-${i}`}
                            value={val}
                            checked={answer === val}
                            onChange={() =>
                              setFlAnswers(prev => ({ ...prev, [i]: val }))
                            }
                            style={{ accentColor: val === 'yes' ? colors.risk.low : colors.risk.high }}
                          />
                          {val.charAt(0).toUpperCase() + val.slice(1)}
                        </label>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Risk result */}
            {flRisk !== null && (
              <div
                style={{
                  marginTop: spacing.lg,
                  padding: spacing.md,
                  backgroundColor: flRiskConfig[flRisk].bg,
                  border: `1px solid ${flRiskConfig[flRisk].border}`,
                  borderRadius: borderRadius.md,
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  color: flRiskConfig[flRisk].color,
                }}
              >
                {flRisk === 'low' && 'Low Risk — self-assessment passed'}
                {flRisk === 'medium' && 'Medium Risk — address gaps before 2027'}
                {flRisk === 'high' && 'High Risk — immediate action required'}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

// ─── EU GSP status (India) ───────────────────────────────────────────────────

function GspStatusNote({ result }: { result: EuGspResult }) {
  if (result.status === 'unknown-hs') return null
  const blocked = result.status === 'suspended' || result.status === 'not-covered'
  return (
    <div
      role={blocked ? 'alert' : undefined}
      style={{
        margin: `${spacing.sm} 0`, padding: '8px 12px', borderRadius: borderRadius.md, fontSize: '0.8rem',
        backgroundColor: blocked ? colors.surfaces.dangerBg : colors.surfaces.amberBg,
        color: blocked ? colors.surfaces.dangerText : colors.surfaces.amberText,
      }}
    >
      {result.note}
    </div>
  )
}

const blockReasonStyle: React.CSSProperties = {
  fontSize: '0.8rem',
  color: colors.surfaces.dangerText,
}

function AckTick({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: spacing.xs, fontSize: '0.8rem', color: colors.text, margin: `0 0 ${spacing.sm}`, cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      I have read this note
    </label>
  )
}

function EuGspShipments({ shipments, today, onUse }: { shipments: Shipment[]; today: string; onUse: (s: Shipment) => void }) {
  if (shipments.length === 0) return null
  return (
    <div data-testid="eu-gsp-shipments" style={{ marginBottom: spacing.md, fontSize: '0.8rem' }}>
      <div style={{ fontWeight: 600, color: colors.text, marginBottom: spacing.xs }}>Your EU shipments: GSP status for India</div>
      {shipments.map(s => {
        const r = euGspStatusForIndia(s.hsCode ?? '', today)
        const label = r.status === 'suspended' ? `Suspended (${r.section})`
          : r.status === 'not-covered' ? 'Not a GSP product'
          : r.status === 'available' ? 'Not suspended: check Annex V'
          : r.status === 'unconfirmed' ? 'Unconfirmed'
          : 'No HS code'
        const blocked = r.status === 'suspended' || r.status === 'not-covered'
        return (
          <div key={s.id} title={r.note} style={{ display: 'flex', gap: spacing.sm, padding: '4px 0', borderBottom: `1px solid ${colors.border}` }}>
            <span style={{ flex: 1, color: colors.text }}>{s.name}{s.hsCode ? ` · HS ${s.hsCode}` : ''}</span>
            <span style={{ fontWeight: 600, color: blocked ? colors.surfaces.dangerText : colors.textMuted }}>{label}</span>
            <Button variant="secondary" size="sm" aria-label={`Use this shipment: ${s.name}`} onClick={() => onUse(s)}>
              Use this shipment
            </Button>
          </div>
        )
      })}
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function EUCompliance({
  companyProfile,
  selectedProduct,
  selectedCountries,
  shipments,
}: EUComplianceProps) {
  const [activeTab, setActiveTab] = useState(0)

  // Guard: only relevant for EU market
  const isEUSelected = selectedCountries.includes('EU')

  if (!isEUSelected) {
    return (
      <div style={{ padding: spacing.lg }}>
        <div
          style={{
            padding: spacing.xl,
            backgroundColor: colors.surface,
            border: `1px solid ${colors.border}`,
            borderRadius: borderRadius.lg,
            textAlign: 'center',
            color: colors.textMuted,
          }}
        >
          <div style={{ marginBottom: spacing.sm }}><CountryChip code="EU" /></div>
          <h3 style={{ margin: 0, marginBottom: spacing.xs, color: colors.text, fontSize: '1.125rem', fontWeight: 600 }}>
            EU Compliance
          </h3>
          <p style={{ margin: 0, fontSize: '0.875rem' }}>
            Add the European Union as a target market in Settings to unlock EU-specific compliance
            tools and document drafting.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div style={{ padding: spacing.lg }}>
      {/* Page Header */}
      <div style={{ marginBottom: spacing.xl }}>
        <h2
          style={{
            fontSize: '1.5rem',
            fontWeight: 700,
            margin: 0,
            color: colors.text,
          }}
        >
          <CountryChip code="EU" /> EU Compliance
        </h2>
        <p
          style={{
            color: colors.textMuted,
            margin: `${spacing.xs} 0 0`,
            fontSize: '0.875rem',
          }}
        >
          EU supply chain compliance tools and commercial document drafting for Indian exporters
        </p>
      </div>

      <Tabs index={activeTab} onChange={setActiveTab}>
        <TabList>
          <Tab>Document Drafting</Tab>
          <Tab>Supply Chain Due Diligence</Tab>
        </TabList>
        <TabPanels>
          <TabPanel>
            <DocumentDraftingTab
              companyProfile={companyProfile}
              selectedProduct={selectedProduct}
              shipments={shipments}
            />
          </TabPanel>
          <TabPanel>
            <SupplyChainTab selectedProduct={selectedProduct} />
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  )
}
