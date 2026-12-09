// The one price file (supabase/functions/_shared/plans.ts). Landing, the Buy
// credits page and razorpay-create-link all read CREDIT_PRICING, so no price can
// be wrong in one place and right in another.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as plans from '../../supabase/functions/_shared/plans.ts'
import { CREDIT_PRICING, formatInr, packTotals } from '../../supabase/functions/_shared/plans.ts'

const read = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf8')

describe('formatInr', () => {
  it('groups digits the Indian way', () => {
    expect(formatInr(2999)).toBe('₹2,999')
    expect(formatInr(12390)).toBe('₹12,390')
    expect(formatInr(100000)).toBe('₹1,00,000')
  })
})

describe('the price list', () => {
  it('is Rs 2,100 + GST per shipment and 50 credits for Rs 10,500 + GST (Rs 12,390)', () => {
    expect(CREDIT_PRICING.creditPriceInr * CREDIT_PRICING.cost.shipment).toBe(2100)
    const one = packTotals(1)
    expect(one.basePaise / 100).toBe(10500)
    expect(one.totalPaise / 100).toBe(12390)
    expect(CREDIT_PRICING.free.shipments).toBe(1)
  })

  it('no longer exports the monthly plans', () => {
    expect(Object.keys(plans)).not.toContain('CHECKOUT_PLANS')
    expect(Object.keys(plans)).not.toContain('LANDING_TIERS')
    expect(Object.keys(plans)).not.toContain('checkoutPlanById')
  })

  it('leaves no reader of the old exports under src or supabase/functions', () => {
    for (const f of ['../components/LandingPage.tsx', '../components/views/Upgrade.tsx', '../../supabase/functions/razorpay-create-link/index.ts']) {
      expect(read(f)).not.toMatch(/CHECKOUT_PLANS|LANDING_TIERS|checkoutPlanById/)
    }
  })
})

describe('razorpay-create-link source', () => {
  const src = read('../../supabase/functions/razorpay-create-link/index.ts')
  const code = src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n')

  it('prices credit packs from the shared plans file, not a plan', () => {
    expect(src).toContain("from '../_shared/plans.ts'")
    expect(code).toContain('packTotals(packs)')
  })

  it('never reads an amount from the request body, and sends no ids in notes', () => {
    expect(code).toContain('const { packs, buyerGstin, callbackUrl } =')
    expect(code).toContain('amount: totals.totalPaise')
    expect(code).not.toContain('notes:')
  })
})

// A literal figure instead of a value from CREDIT_PRICING (T-07-47).
const LITERAL_RUPEES = /Rs\.?\s*\d|\b(?:2100|2,100|10500|10,500|12390|12,390)\b/
// The Buy credits page shows no demo figures, so it may not hold a rupee sign before a digit either.
const LITERAL_RUPEE_SIGN = /(?:₹|&#8377;)\s*\d/

describe.each([
  ['LandingPage.tsx', '../components/LandingPage.tsx', LITERAL_RUPEES],
  ['Upgrade.tsx', '../components/views/Upgrade.tsx', new RegExp(`${LITERAL_RUPEES.source}|${LITERAL_RUPEE_SIGN.source}`)],
])('%s holds no literal rupee figure', (_name, rel, banned) => {
  const src = read(rel)
  // Comments may name a figure; code and JSX text may not.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n')

  it('has no "Rs", rupee sign or digit string for a price', () => {
    expect(code).not.toMatch(banned)
  })

  it('reads CREDIT_PRICING and formatInr from the price file', () => {
    expect(src).toMatch(/import\s*\{[^}]*CREDIT_PRICING[^}]*\}\s*from\s*'[./]+supabase\/functions\/_shared\/plans\.ts'/)
    expect(src).toMatch(/import\s*\{[^}]*formatInr[^}]*\}\s*from\s*'[./]+supabase\/functions\/_shared\/plans\.ts'/)
  })

  it('the check itself catches a literal figure', () => {
    for (const bad of ['Rs 2,100', 'Rs.12390', '10500', '12,390']) expect(bad).toMatch(LITERAL_RUPEES)
    expect('₹999').toMatch(LITERAL_RUPEE_SIGN)
    expect('formatInr(SHIPMENT_BASE_INR)').not.toMatch(LITERAL_RUPEES)
  })
})
