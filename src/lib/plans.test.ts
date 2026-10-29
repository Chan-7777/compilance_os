// One file holds the checkout plans (supabase/functions/_shared/plans.ts). The
// Upgrade screen renders from it and razorpay-create-link charges from it, so
// the client can no longer choose the amount it is charged.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CHECKOUT_PLANS,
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
