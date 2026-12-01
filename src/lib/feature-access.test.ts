import { describe, it, expect } from 'vitest'
import { PAGE_TITLES } from '@/components/page-titles'
import { FEATURE_ACCESS, isFeatureLocked, lockedViews } from '@/lib/feature-access'

const VIEWS = Object.keys(PAGE_TITLES)
const FREE_LOCKED = [
  'checklist', 'shipments', 'label-validator', 'eu-compliance', 'invoices', 'masters',
  'doc-review', 'ca-dashboard', 'igst-tracker', 'brc-firc', 'license-tracker', 'contract-review',
].sort()
const OPEN = ['alerts', 'fta', 'rodtep', 'public-cbam-checker', 'notifications', 'dashboard', 'risk', 'settings', 'upgrade']

describe('feature access map', () => {
  it('D-09: has a rule for every view plus the two non-screen features', () => {
    for (const v of VIEWS) expect(FEATURE_ACCESS, v).toHaveProperty(v)
    expect(FEATURE_ACCESS).toHaveProperty('public-cbam-checker')
    expect(FEATURE_ACCESS).toHaveProperty('notifications')
    expect(Object.keys(FEATURE_ACCESS)).toHaveLength(VIEWS.length + 2)
    expect(VIEWS).toHaveLength(19)
  })

  it('each rule has a label, a one-sentence description with no price or plan name', () => {
    for (const [key, rule] of Object.entries(FEATURE_ACCESS)) {
      expect(rule.label, key).toBeTruthy()
      expect(rule.description, key).toMatch(/\.$/)
      expect(rule.description, key).not.toMatch(/\u20B9|\bRs\b|\bINR\b|\bfree\b|\bgrowth\b|\benterprise\b|\bpro\b/i)
      expect(['every-plan', 'paid-plan']).toContain(rule.requires)
    }
  })

  it('SC4: with the paywall off nothing is locked on any plan', () => {
    for (const plan of ['free', 'growth', 'enterprise', '']) {
      for (const key of Object.keys(FEATURE_ACCESS)) {
        expect(isFeatureLocked(key as never, { plan, paywallEnforced: false }), `${plan}/${key}`).toBe(false)
      }
      expect(lockedViews({ plan, paywallEnforced: false }).size).toBe(0)
    }
  })

  it('D-09: paywall on and plan free locks exactly the twelve screens', () => {
    const locked = [...lockedViews({ plan: 'free', paywallEnforced: true })].sort()
    expect(locked).toEqual(FREE_LOCKED)
  })

  it('paywall on, any non-free plan string unlocks everything (today\'s rule)', () => {
    for (const plan of ['growth', 'enterprise', 'anything']) {
      expect(lockedViews({ plan, paywallEnforced: true }).size).toBe(0)
    }
  })

  it('NAV-06: Trade Deals, RoDTEP, Regulatory Updates, the public checker and Notifications are open to every plan', () => {
    for (const key of OPEN) {
      expect(FEATURE_ACCESS[key as keyof typeof FEATURE_ACCESS].requires, key).toBe('every-plan')
      expect(isFeatureLocked(key as never, { plan: 'free', paywallEnforced: true }), key).toBe(false)
    }
  })
})
