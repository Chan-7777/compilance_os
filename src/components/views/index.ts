// ============================================================================
// Views - Main application view components
// ============================================================================

export { ComplianceContext } from './Dashboard'
export type { ComplianceContextProps } from './Dashboard'

export { RiskAnalysis } from './RiskAnalysis'
export type { RiskAnalysisProps } from './RiskAnalysis'

export { Checklist } from './Checklist'
export type { ChecklistProps } from './Checklist'

export { Alerts } from './Alerts'
export type { AlertsProps } from './Alerts'

export { FTASchemes, FTADealsForShipment } from './FTASchemes'
export type { FTASchemesProps } from './FTASchemes'

export { Shipments } from './Shipments'
export type { ShipmentsProps } from './Shipments'

// Settings is lazy-loaded by App (it carries the DGFT port list); import it
// from './Settings' directly rather than re-exporting it here.
export type { SettingsProps } from './Settings'

export { LabelValidator, LabelValidatorForShipment } from './LabelValidator'
export type { LabelValidatorProps } from './LabelValidator'

export { EUCompliance, EUComplianceForShipment } from './EUCompliance'
export type { EUComplianceProps } from './EUCompliance'

export { Invoices } from './Invoices'
export type { InvoicesProps } from './Invoices'
export { Masters } from './Masters'
export type { MastersProps } from './Masters'

export { RoDTEPCalculator } from './RoDTEPCalculator'
export type { RoDTEPCalculatorProps } from './RoDTEPCalculator'

export { PublicCBAMChecker } from './PublicCBAMChecker'

export { DocumentReview, DocumentReviewForShipment } from './DocumentReview'
export type { DocumentReviewProps } from './DocumentReview'


export { IGSTTracker } from './IGSTTracker'
export { BRCFIRCTracker } from './BRCFIRCTracker'
export { LicenseTracker } from './LicenseTracker'

export { ContractReview, ContractReviewForShipment } from './ContractReview'
export type { ContractReviewProps } from './ContractReview'

export { Upgrade } from './Upgrade'
export type { UpgradeProps } from './Upgrade'
