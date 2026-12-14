// ============================================================================
// ComplianceOS Type Definitions
// ============================================================================

// ----------------------------------------------------------------------------
// Country & Regulatory Types
// ----------------------------------------------------------------------------

export interface KeyDate {
  date: string
  event: string
}

export interface RegulationChange {
  date: string
  change: string
}

export interface CBAMConfig {
  active: boolean
  phase: string
  coveredSectors?: string[]
  reportingFrequency?: string
  penaltyPerTonne?: string
  keyDates?: KeyDate[]
  notes?: string
}

export interface ESGConfig {
  csrd?: boolean
  tcfd?: boolean
  secClimate?: boolean
  taxonomy?: boolean
  dueDiligence?: string
  reportingStandards: string[]
  scope3Required: boolean
  notes?: string
}

export interface CountryRegulation {
  name: string
  flag: string
  cbam: CBAMConfig
  esg: ESGConfig
  certifications: Record<string, string[]>
  packaging: string[]
  labeling: string[]
  customs: string[]
  sanctions: string[]
  recentChanges?: RegulationChange[]
}

// ----------------------------------------------------------------------------
// Product Types
// ----------------------------------------------------------------------------

export interface ProductCategory {
  id: string
  label: string
  hsPrefix: string[]
}

export type ProductCode = 'food' | 'textiles' | 'chemicals' | 'electronics' | 'steel' | 'pharma' | 'automotive' | 'machinery' | 'general'

// ----------------------------------------------------------------------------
// FTA Types
// ----------------------------------------------------------------------------

export interface FTASource {
  title: string
  url: string
  /** YYYY-MM-DD the page was read. */
  retrieved: string
  quote: string
}

export interface FTAStatus {
  /**
   * Where the status was read: an official government or EU page, the date it was
   * read and the line that was read. Never a news, consultancy or blog source.
   */
  source?: FTASource
  name: string
  status: 'Active' | 'Under Negotiation' | 'No FTA'
  effectiveDate?: string
  round?: string
  preferentialTariff: boolean
  notes: string
}

// ----------------------------------------------------------------------------
// Export Scheme Types
// ----------------------------------------------------------------------------

/** A primary-source citation: the official page, the date it was read and the line that was read (HR-9). */
export interface SchemeSource {
  title: string
  url: string
  retrieved: string
  quote: string
}

export interface ExportScheme {
  name: string
  desc: string
  status: string
  /** Set when the scheme has been replaced: the scheme that replaced it. */
  replacedBy?: string
  /** ISO date the replacement took effect; present only with a `source`. */
  replacedOn?: string
  /** Primary source for `replacedOn`. */
  source?: SchemeSource
  /** A second primary source, for the end of the replaced scheme. */
  supportingSource?: SchemeSource
}

// ----------------------------------------------------------------------------
// Company Profile Types
// ----------------------------------------------------------------------------

export type CompanySize = 'micro' | 'small' | 'medium' | 'large'

export type TradeRole = 'exporter' | 'importer' | 'both'

export interface CompanyProfile {
  name: string
  size: CompanySize
  /** Onboarding step 1. Persisted to companies.trade_role. */
  tradeRole?: TradeRole
  iec?: string
  gstin?: string
  // ICEGATE / customs filing fields
  address?: string
  city?: string
  state?: string
  pin?: string
  stateCode?: string
  portOfLoading?: string
  // Onboarding profile fields
  designation?: string
  whatsapp?: string
  turnoverRange?: string
  yearsExporting?: string
  knownRegulations?: string[]
  complianceConfidence?: number
  pastComplianceIssues?: string[]
  painPoints?: string[]
}

// ----------------------------------------------------------------------------
// Risk Assessment Types
// ----------------------------------------------------------------------------

export type RiskSeverity = 'high' | 'medium' | 'low' | 'info' | 'positive'
export type RiskLevel = 'high' | 'medium' | 'low'

export interface RiskFactor {
  category: string
  severity: RiskSeverity
  detail: string
}

export interface RiskResult {
  score: number
  level: RiskLevel
  factors: RiskFactor[]
  recommendations: string[]
}

// ----------------------------------------------------------------------------
// Checklist Types
// ----------------------------------------------------------------------------

export type ChecklistPriority = 'critical' | 'high' | 'medium' | 'low'
export type ChecklistPhase =
  | 'immediate'
  | 'one-time'
  | 'pre-production'
  | 'pre-shipment'
  | 'per-shipment'
  | 'annual'
  | 'quarterly'

export interface ChecklistItem {
  id: number | string
  category: string
  item: string
  priority: ChecklistPriority
  phase: ChecklistPhase
  required?: boolean
  details?: string
}

// ----------------------------------------------------------------------------
// Alert Types
// ----------------------------------------------------------------------------

export type AlertType = 'regulation_change' | 'deadline' | 'fta_update'
export type AlertSeverity = 'critical' | 'warning' | 'info'

export interface Alert {
  id: number
  type: AlertType
  severity: AlertSeverity
  country: string
  countryName: string
  flag: string
  date: string
  message: string
  /** regulatory_changes.product_tags, used to match the alert to shipments. */
  productTags?: string[]
  /** Set by classifyAlerts: open shipments the alert touches, and FYI when none. */
  matchedShipments?: string[]
  fyi?: boolean
}

// ----------------------------------------------------------------------------
// Shipment Types
// ----------------------------------------------------------------------------

export type ShipmentStatus = 'pending' | 'in_progress' | 'preparing' | 'in_transit' | 'delivered'
export type GateStatus = 'pending' | 'approved' | 'blocked'

export interface Shipment {
  id: string
  name: string
  product: string
  country: string
  date: string
  status: ShipmentStatus
  riskScore?: number
  checklist?: ChecklistItem[]
  completed?: number
  /** With an issued commercial invoice: HS code of its highest-value line. */
  hsCode?: string
  /**
   * Distinct HS codes on the shipment's issued commercial invoice lines.
   * Absent when there is no such invoice: the single-HS behaviour applies.
   */
  lineHsCodes?: string[]
  shipmentValue?: number
  /** Currency of shipmentValue (shipments.value_currency). Print it; never assume ₹. */
  valueCurrency?: string
  gateStatus?: GateStatus
  /** shipments.shipping_bill_no: written by the import, or typed once on Customs by the exporter. */
  shippingBillNo?: string
  /** Let export order date; ticks Customs. */
  leoDate?: string
  /** Export general manifest date; ticks Shipped. The number is optional. */
  egmDate?: string
  egmNo?: string
  /** EDPMS closure: the date and how the entry was marked off. */
  edpmsClosedOn?: string
  edpmsClosedHow?: 'bank_marked_off' | 'exporter_declaration'
  edpmsClosureRef?: string
  /** 'shipping_bill' when `date` is the shipping bill's own date. */
  dateSource?: 'shipping_bill' | 'entered'
  /** The rupee value on the shipping bill, typed for a foreign-currency shipment. */
  sbValueInr?: number
  buyerName?: string
  /** shipments.buyer_id: the Masters buyer this shipment is linked to. */
  buyerId?: string
  exporterName?: string
  buyer?: string
  quantity?: number
  transportMode?: string
  sanctionsRisk?: 'clear' | 'flag' | 'block'
  // Not columns on shipments yet: they belong to the invoice (see the
  // invoices migration) and will be read from there.
  portOfLoading?: string
  invoiceNumber?: string
  invoiceDate?: string
}

// ----------------------------------------------------------------------------
// DGFT Certificate of Origin (CoO) Types — Trade Notice 25/2026-27
// ----------------------------------------------------------------------------

/**
 * Input to the (frozen) DGFT CoO pre-flight validator and payload mapper.
 * These fields exist on no table; they were on Shipment, which made the type
 * claim columns the database doesn't have.
 */
export interface CoOShipmentInput extends Shipment {
  district?: string
  portOfDischarge?: string
  uom?: string
  packageMarksNumbers?: string
  importerAddress?: string
  importerEmail?: string
  producerDetails?: string
  originCriterion?: string
  isRetrospective?: boolean
  reasonRetrospective?: string
  isExhibition?: boolean
}

export type CoOApplicationStatus = 'DRAFT' | 'IN_PROCESS' | 'APPROVED' | 'CERTIFICATE_ISSUED' | 'REJECTED'

export interface CoOApplication {
  id: string
  shipmentId: string
  companyId: string
  requestId: string
  certificateNo?: string
  status: CoOApplicationStatus
  dgftResponse?: Record<string, unknown>
  certifiedPdfUrl?: string
  createdAt: string
  updatedAt: string
}

// ----------------------------------------------------------------------------
// Compliance Gate Types
// ----------------------------------------------------------------------------

export interface HSValidationResult {
  valid: boolean
  hs_code: string
  description: string
  suggestions: string[]
}

export interface FTAEligibilityResult {
  eligible: boolean
  /** An agreement is in force with this destination (FTA status 'Active'). */
  in_force: boolean
  /** The agreement name, or 'No FTA in force' where none is. */
  agreement: string
  /** null: no FTA in force, or no rate to show for this destination. */
  mfn_rate: number | null
  /** null: no preferential rate loaded for this HS line (no saving shown). */
  preferential_rate: number | null
  potential_savings: number | null
  /** Set when no rate is loaded: where to check the saving instead. */
  saving_note?: string
  /** EU GSP / UK DCTS status of this HS code for India, when it applies. */
  scheme_note?: string
  india_import_duty?: number  // India's own MFN rate on this product (for duty drawback)
}

export interface COORequirement {
  required: boolean
  agreement_name: string
  issuing_authority: string
  document_type: string
}

export interface RulesOfOriginResult {
  applicable: boolean
  rule_text: string
}

export interface ChecklistProgressResult {
  total_items: number
  completed_items: number
  critical_pending: number
  completion_percentage: number
}

export interface SanctionsMatch {
  uid: string
  name: string
  matched_as: string
  entity_type: string
  program: string
  score: number
}

export interface SanctionsCheckResult {
  risk_level: 'clear' | 'flag' | 'block'
  matches: SanctionsMatch[]
  query_name: string
  checked_at: string
}

export interface GateCheckResult {
  shipment_id: string
  gate_status: GateStatus
  blocking_reasons: string[]
  hs_validation: HSValidationResult
  fta_eligibility: FTAEligibilityResult
  coo_requirement: COORequirement
  rules_of_origin: RulesOfOriginResult
  checklist_progress: ChecklistProgressResult
  sanctions_check?: SanctionsCheckResult
  cbam_scope?: {
    applies: boolean
    sector: string | null
    co2e_tonnes?: number
    estimated_levy_eur?: number
    emissions_formatted?: string
  }
  /** One entry per distinct invoice-line HS code; absent on a single-HS check. */
  per_hs?: Array<{ hs_code: string; gate_status: GateStatus; reasons: string[] }>
  checked_at: string
}

// ----------------------------------------------------------------------------
// Landed Cost Types
// ----------------------------------------------------------------------------

export interface LandedCostLineItem {
  amount: number
  currency: string
  description: string
  type: string
}

export interface LandedCostResult {
  duties: LandedCostLineItem[]
  taxes: LandedCostLineItem[]
  fees: LandedCostLineItem[]
  total_duties: number
  total_taxes: number
  total_fees: number
  grand_total: number
  currency: string
}

// ----------------------------------------------------------------------------
// Application State Types
// ----------------------------------------------------------------------------

export type ViewType =
  | 'dashboard'
  | 'risk'
  | 'checklist'
  | 'alerts'
  | 'fta'
  | 'shipments'
  | 'doc-review'
  | 'ca-dashboard'
  | 'settings'
  | 'label-validator'
  | 'eu-compliance'
  | 'invoices'
  | 'masters'
  | 'rodtep'
  | 'igst-tracker'
  | 'brc-firc'
  | 'license-tracker'
  | 'contract-review'
  | 'upgrade'

export interface AppState {
  currentView: ViewType
  selectedProduct: string | null
  selectedHsCode: string | null       // specific HS code within the product category
  selectedHsProductName: string | null // display name for the selected HS product
  selectedCountries: string[]
  companyProfile: CompanyProfile
  checkedItems: Record<string, boolean>
  showOnboarding: boolean
  activeAlertFilter: 'all' | AlertSeverity
  searchQuery: string
  selectedShipment: Shipment | null
  shipments: Shipment[]
  showAddShipment: boolean
  newShipment: Partial<Shipment>
}

// ----------------------------------------------------------------------------
// Database Types (for type-safe access)
// ----------------------------------------------------------------------------

export type CountryCode = 'EU' | 'US' | 'UK' | 'UAE' | 'Japan' | 'Australia'

export type RegulatoryDatabase = Record<CountryCode, CountryRegulation>
export type FTADatabase = Record<CountryCode, FTAStatus>

// ----------------------------------------------------------------------------
// Label Validation Types
// ----------------------------------------------------------------------------

export type LabelRuleCategory =
  | 'Language'
  | 'Nutrition'
  | 'Safety'
  | 'Origin'
  | 'Product-Specific'
  | 'Religious'
  | 'Environmental'
  | 'Identification'

export type LabelRuleSeverity = 'mandatory' | 'recommended'

export interface LabelingRule {
  id: string
  rule: string
  category: LabelRuleCategory
  appliesTo: ProductCode | 'all'
  severity: LabelRuleSeverity
  reference: string
  guidance: string
}

export interface LabelRuleResult {
  rule: LabelingRule
  status: 'pass' | 'fail' | 'skipped'
}

export interface LabelValidationResult {
  score: number
  totalRules: number
  passedRules: number
  failedRules: number
  skippedRules: number
  results: LabelRuleResult[]
  overallStatus: 'compliant' | 'partially_compliant' | 'non_compliant'
}

export type LabelRulesDatabase = Record<CountryCode, LabelingRule[]>

