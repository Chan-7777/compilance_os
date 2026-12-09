import type { ViewType } from '@/types'

// ============================================================================
// The one feature map (D-09, D-10). The keys are the screen ids. Three recovery
// screens open after the first credit purchase (D-22); the rest are open to all.
// This map is presentation only: no edge function reads it (D-10) and the database
// refuses recovery writes for accounts that never bought (07-07). No price is here.
// ============================================================================

/** A screen id, or one of the two features that are not screens. */
export type FeatureKey = ViewType | 'public-cbam-checker' | 'notifications'

export interface FeatureRule {
  label: string
  /** One plain sentence, shown on the locked card. Names no price and no plan. */
  description: string
  /**
   * 'recovery' means the screen opens for good after the account's first credit purchase (D-22).
   * Everything else is open to every account.
   */
  requires: 'every-plan' | 'recovery'
}

// Exhaustive: adding a view or feature without a plan rule is a compile error.
export const FEATURE_ACCESS: Readonly<Record<FeatureKey, FeatureRule>> = {
  dashboard: { label: 'Dashboard', requires: 'every-plan', description: 'Shows your compliance position and the next step at a glance.' },
  risk: { label: 'Risk Score', requires: 'every-plan', description: 'Scores your export risk for the product and markets you selected.' },
  checklist: { label: 'My Checklist', requires: 'every-plan', description: 'Ticks off the documents and steps your product and markets need.' },
  alerts: { label: 'Regulatory Updates', requires: 'every-plan', description: 'Lists regulatory changes that affect your product and markets.' },
  fta: { label: 'Trade Deals', requires: 'every-plan', description: 'Shows the duty you could save under trade agreements for your product.' },
  shipments: { label: 'Shipments', requires: 'every-plan', description: 'Tracks each shipment and runs the pre-shipment compliance gate.' },
  invoices: { label: 'Invoices', requires: 'every-plan', description: 'Creates, issues and downloads commercial and proforma invoices from saved buyers and products.' },
  masters: { label: 'Masters', requires: 'every-plan', description: 'Keeps buyers, products, bank accounts and signatories in one place.' },
  'doc-review': { label: 'Document Review', requires: 'every-plan', description: 'Reviews up to five uploaded export documents for mismatches between them.' },
  'ca-dashboard': { label: 'CA Dashboard', requires: 'every-plan', description: 'Requests access to a client and shows each linked client\'s unclaimed RoDTEP and shipments.' },
  'label-validator': { label: 'Label Checker', requires: 'every-plan', description: 'Checks a product label against the rules of the market it is going to.' },
  settings: { label: 'Settings', requires: 'every-plan', description: 'Holds your company details, notifications and accountant access.' },
  'eu-compliance': { label: 'EU Compliance', requires: 'every-plan', description: 'Prepares GSP and REX statements and checks EUDR, CSDDD and forced-labour readiness for EU sales.' },
  rodtep: { label: 'RoDTEP Recovery', requires: 'every-plan', description: 'Works out the RoDTEP amount you can claim on your shipments.' },
  'igst-tracker': { label: 'IGST Refunds', requires: 'recovery', description: 'Records IGST refund claims and what is still pending.' },
  'brc-firc': { label: 'BRC / FIRC', requires: 'recovery', description: 'Records each BRC or FIRC and what is still waiting to be realised.' },
  'license-tracker': { label: 'AA & EPCG', requires: 'recovery', description: 'Tracks advance authorisation and EPCG licences and their obligations.' },
  'contract-review': { label: 'Contract Review', requires: 'every-plan', description: 'Flags the risky clauses of a pasted or uploaded contract for your position.' },
  upgrade: { label: 'Buy credits', requires: 'every-plan', description: 'Shows your credit balance and lets you buy more.' },
  'public-cbam-checker': { label: 'CBAM checker', requires: 'every-plan', description: 'Checks whether the EU carbon border rules apply to your product, without signing in.' },
  notifications: { label: 'Notifications', requires: 'every-plan', description: 'Chooses which reminders and alerts reach you.' },
}

export interface AccessContext {
  /** True once the account has bought credits. Callers pass true while this is still unknown. */
  recoveryUnlocked: boolean
  paywallEnforced: boolean
}

/** Locked only for a 'recovery' screen, with the paywall on and nothing bought yet. */
export function isFeatureLocked(feature: FeatureKey, ctx: AccessContext): boolean {
  return FEATURE_ACCESS[feature].requires === 'recovery' && ctx.paywallEnforced && !ctx.recoveryUnlocked
}

/** The screens the Sidebar marks with a lock. */
export function lockedViews(ctx: AccessContext): ReadonlySet<ViewType> {
  const out = new Set<ViewType>()
  for (const key of Object.keys(FEATURE_ACCESS) as FeatureKey[]) {
    if (key === 'public-cbam-checker' || key === 'notifications') continue
    if (isFeatureLocked(key, ctx)) out.add(key)
  }
  return out
}
