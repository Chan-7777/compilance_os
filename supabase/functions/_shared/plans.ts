// The checkout plans: the one place that holds their names, prices, amounts,
// descriptions and feature lists. The Upgrade screen renders from this file and
// razorpay-create-link charges from it, so a client can no longer choose what it
// pays. Dependency-free on purpose: the browser build and the edge function both
// import it.
//
// Prices and names are pending owner decision D2 (FIX-28); do not change them
// here without that decision. The ids 'growth' and 'enterprise' are fixed until
// PLAN-10: companies_plan_check and razorpay-webhook depend on them.

export type CheckoutPlanId = 'growth' | 'enterprise'

export interface CheckoutPlan {
  id: CheckoutPlanId
  name: string
  /** Whole rupees per period. The displayed price is derived from this. */
  priceInr: number
  /** Always priceInr x 100 (paise), an integer. */
  amountPaise: number
  period: string
  /** The line shown to the payer on the Razorpay payment link. */
  description: string
  features: string[]
  highlight: boolean
}

function plan(p: Omit<CheckoutPlan, 'amountPaise'>): CheckoutPlan {
  return { ...p, amountPaise: p.priceInr * 100 }
}

export const CHECKOUT_PLANS: CheckoutPlan[] = [
  plan({
    id: 'growth',
    name: 'Growth',
    priceInr: 2999,
    period: '/month',
    description: 'ComplianceOS Growth Plan — Monthly (unlimited shipments, gate check, FTA, CBAM)',
    features: [
      'Unlimited shipment tracking',
      'Pre-shipment compliance gate check',
      'OFAC sanctions screening',
      'FTA tariff savings calculator',
      'Compliance checklist for your product and markets',
      'Label Validator (AI vision)',
      'EU CBAM readiness tools',
      'RoDTEP calculator',
      'PDF deal packs for lenders',
    ],
    highlight: true,
  }),
  plan({
    id: 'enterprise',
    name: 'Enterprise',
    priceInr: 9999,
    period: '/month',
    description: 'ComplianceOS Enterprise Plan — Monthly (Growth + priority support)',
    // Removed with no code behind them: lender API access, multi-user company
    // accounts (returns with PLAN-12), white-label deal packs. "Priority support"
    // and "Custom product checklists" stay until the owner answers (HANDOFF A-11).
    features: [
      'Everything in Growth',
      'Priority support',
      'Custom product checklists',
    ],
    highlight: false,
  }),
]

/** The plan for a client-sent id, or null for anything that is not exactly a plan id. */
export function checkoutPlanById(id: unknown): CheckoutPlan | null {
  if (typeof id !== 'string') return null
  return CHECKOUT_PLANS.find(p => p.id === id) ?? null
}

/** Rupees with Indian digit grouping, e.g. 2999 -> "₹2,999". */
export function formatInr(amountInr: number): string {
  return `₹${amountInr.toLocaleString('en-IN')}`
}

export interface LandingTier {
  key: string
  name: string
  priceInr: number
  period: string
  description: string
  features: string[]
  cta: string
  recommended: boolean
}

export const LANDING_TIERS: LandingTier[] = []
