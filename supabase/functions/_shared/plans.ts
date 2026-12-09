// The one price file: every credit price, cost and grant, and the rupee format.
// Landing, the Buy credits page and razorpay-create-link all read it, so a
// figure can only be wrong in one place. Dependency-free on purpose: the browser
// build and the edge functions both import it. The monthly plans (CHECKOUT_PLANS,
// LANDING_TIERS) are gone; companies.plan stays in the database until PLAN-10.

/** Rupees with Indian digit grouping, e.g. 2999 -> "₹2,999". */
export function formatInr(amountInr: number): string {
  return `₹${amountInr.toLocaleString('en-IN')}`
}

// Prepaid credits (Phase 7): every credit price, cost and grant. The database
// function credit_cost() repeats `cost`; src/lib/credit-pricing.test.ts fails
// if they differ.
export const CREDIT_PRICING = {
  /** Whole rupees per credit, before GST. */
  creditPriceInr: 210,
  gstPercent: 18,
  packCredits: 50,
  maxPacks: 10,
  cost: { shipment: 10, ai_check: 1, contract_review: 3 },
  free: { shipments: 1, aiChecks: 3 },
  expiryMonths: 12,
}

/** What `packs` packs cost, in integer paise. Throws outside 1..maxPacks. */
export function packTotals(packs: number): { basePaise: number; gstPaise: number; totalPaise: number } {
  const { creditPriceInr, gstPercent, packCredits, maxPacks } = CREDIT_PRICING
  if (!Number.isInteger(packs) || packs < 1 || packs > maxPacks) {
    throw new Error(`packs must be a whole number from 1 to ${maxPacks}`)
  }
  const basePaise = creditPriceInr * 100 * packCredits * packs
  const gstPaise = Math.round((basePaise * gstPercent) / 100)
  return { basePaise, gstPaise, totalPaise: basePaise + gstPaise }
}
