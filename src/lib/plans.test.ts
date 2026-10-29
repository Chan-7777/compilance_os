// One file holds the checkout plans (supabase/functions/_shared/plans.ts). The
// Upgrade screen renders from it and razorpay-create-link charges from it, so
// the client can no longer choose the amount it is charged.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CHECKOUT_PLANS,
  LANDING_TIERS,
  checkoutPlanById,
  formatInr,
} from '../../supabase/functions/_shared/plans.ts'

describe('CHECKOUT_PLANS', () => {
  it('has exactly the two checkout plan ids, in order', () => {
    expect(CHECKOUT_PLANS.map(p => p.id)).toEqual(['growth', 'enterprise'])
  })

  it.each(CHECKOUT_PLANS.map(p => [p.id, p] as const))('%s: amountPaise is an integer equal to priceInr x 100', (_id, plan) => {
    expect(Number.isInteger(plan.amountPaise)).toBe(true)
    expect(plan.amountPaise).toBe(plan.priceInr * 100)
  })
})

describe('checkoutPlanById', () => {
  it('returns the plan for a known id', () => {
    expect(checkoutPlanById('growth')?.name).toBe('Growth')
    expect(checkoutPlanById('enterprise')?.name).toBe('Enterprise')
  })

  it.each([['x'], [undefined], [null], [''], [42], [{}], ['Growth'], ['__proto__'], ['constructor']])(
    'returns null for %s',
    id => {
      expect(checkoutPlanById(id)).toBeNull()
    },
  )
})

describe('formatInr', () => {
  it('groups digits the Indian way', () => {
    expect(formatInr(2999)).toBe('₹2,999')
    expect(formatInr(9999)).toBe('₹9,999')
    expect(formatInr(100000)).toBe('₹1,00,000')
  })
})

// Upgrade lists only features that exist. Evidence per remaining line is in
// 01-15-SUMMARY.md; "Priority support" and "Custom product checklists" have no
// code behind them and stay by owner decision (kept 29 Oct 2026, HANDOFF Release A-11).
const UNBACKED = /\bapi\b|white[\s-]?label|multi[\s-]?user|treds|live\s+icegate/i

describe('feature honesty', () => {
  it('the unbacked-feature check is case-insensitive and catches spelling variants', () => {
    for (const bad of ['API access', 'Api access', 'api access for lenders', 'White-label deal packs', 'White Label', 'WHITE LABEL packs',
      'Multi-user accounts', 'multi user company accounts', 'TReDS financing', 'treds', 'Live ICEGATE submission', 'live icegate filing']) {
      expect(bad).toMatch(UNBACKED)
    }
    for (const fine of ['Label Validator (AI vision)', 'PDF deal packs for lenders', 'Unlimited shipment tracking']) {
      expect(fine).not.toMatch(UNBACKED)
    }
  })

  it.each(CHECKOUT_PLANS.map(p => [p.id, p] as const))('%s lists no feature without working code behind it', (_id, plan) => {
    for (const f of plan.features) expect(f).not.toMatch(UNBACKED)
    expect(plan.description).not.toMatch(UNBACKED)
  })

  it.each(CHECKOUT_PLANS.map(p => [p.id, p] as const))('%s has at least one feature, so no card renders empty', (_id, plan) => {
    expect(plan.features.length).toBeGreaterThan(0)
  })

  it('keeps the remaining features in their previous relative order', () => {
    expect(checkoutPlanById('growth')?.features).toEqual([
      'Unlimited shipment tracking',
      'Pre-shipment compliance gate check',
      'OFAC sanctions screening',
      'FTA tariff savings calculator',
      'Compliance checklist for your product and markets',
      'Label Validator (AI vision)',
      'EU CBAM readiness tools',
      'RoDTEP calculator',
      'PDF deal packs for lenders',
    ])
    expect(checkoutPlanById('enterprise')?.features).toEqual([
      'Everything in Growth',
      'Priority support',
      'Custom product checklists',
    ])
  })

  it('no longer claims a fixed checklist count or calls RoDTEP duty drawback', () => {
    const all = CHECKOUT_PLANS.flatMap(p => p.features).join('\n')
    expect(all).not.toMatch(/40\+/)
    expect(all).not.toMatch(/drawback/i)
  })
})

describe('razorpay-create-link source', () => {
  const src = readFileSync(resolve(__dirname, '../../supabase/functions/razorpay-create-link/index.ts'), 'utf8')
  const code = src.split('\n').filter(l => !l.trim().startsWith('//')).join('\n')

  it('looks the plan up in the shared plans file', () => {
    expect(src).toContain("from '../_shared/plans.ts'")
    expect(code).toMatch(/checkoutPlanById\(/)
  })

  it('answers 400 Unknown plan for a missing or unknown plan', () => {
    expect(code).toContain("'Unknown plan'")
    expect(code).toMatch(/Unknown plan[\s\S]{0,160}status: 400/)
  })

  it('never reads amount_paise from the request body', () => {
    expect(code).not.toContain('amount_paise')
  })

  it('charges the server list price and tags the link with the server plan id', () => {
    expect(code).toMatch(/amount:\s*chosen\.amountPaise/)
    expect(code).toMatch(/plan:\s*chosen\.id/)
  })
})

// The landing page's pricing tiers live in the same file, so every price shown
// anywhere in the app comes from plans.ts. Their values differ from
// CHECKOUT_PLANS until owner decision D2 (FIX-28).
describe('LANDING_TIERS', () => {
  it('has the three landing tiers, in order, with unchanged prices', () => {
    expect(LANDING_TIERS.map(t => t.key)).toEqual(['free', 'exporter', 'ca'])
    expect(LANDING_TIERS.map(t => t.name)).toEqual(['Free', 'Exporter', 'CA / Professional'])
    expect(LANDING_TIERS.map(t => t.priceInr)).toEqual([0, 999, 2499])
    expect(LANDING_TIERS.map(t => formatInr(t.priceInr))).toEqual(['₹0', '₹999', '₹2,499'])
  })

  it('lists no WhatsApp alerts (sending is not live) and offers no trial', () => {
    for (const t of LANDING_TIERS) {
      for (const f of t.features) expect(f).not.toMatch(/whatsapp/i)
      expect(`${t.cta} ${t.description}`).not.toMatch(/trial|14-day/i)
    }
    expect(LANDING_TIERS.find(t => t.key === 'exporter')?.cta).toBe('Sign up')
  })

  it('keeps "Priority support" on the CA tier, as on Enterprise (owner decision 29 Oct 2026)', () => {
    expect(LANDING_TIERS.find(t => t.key === 'ca')?.features).toContain('Priority support')
  })

  it('marks exactly one tier as recommended', () => {
    expect(LANDING_TIERS.filter(t => t.recommended).map(t => t.key)).toEqual(['exporter'])
  })
})

describe('LandingPage source', () => {
  const src = readFileSync(resolve(__dirname, '../components/LandingPage.tsx'), 'utf8')

  it('reads the tiers and the price format from the plans file', () => {
    expect(src).toMatch(/import\s*\{[^}]*LANDING_TIERS[^}]*\}\s*from\s*'[./]+supabase\/functions\/_shared\/plans\.ts'/)
    expect(src).toMatch(/import\s*\{[^}]*formatInr[^}]*\}\s*from\s*'[./]+supabase\/functions\/_shared\/plans\.ts'/)
  })

  it('has no hard-coded paid price', () => {
    expect(src).not.toContain('₹999')
    expect(src).not.toContain('₹2,499')
  })
})
