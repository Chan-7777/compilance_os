import { describe, it, expect } from 'vitest'
import { PAGE_TITLES } from '@/components/page-titles'
import { FEATURE_ACCESS, isFeatureLocked, lockedViews } from '@/lib/feature-access'

const VIEWS = Object.keys(PAGE_TITLES)
// D-22: only the three recovery tools wait for a purchase.
const RECOVERY_LOCKED = ['igst-tracker', 'brc-firc', 'license-tracker'].sort()
const OPEN = [
  'alerts', 'fta', 'rodtep', 'public-cbam-checker', 'notifications', 'dashboard', 'risk', 'settings', 'upgrade',
  'checklist', 'shipments', 'label-validator', 'eu-compliance', 'invoices', 'masters', 'doc-review', 'ca-dashboard', 'contract-review',
]
const LOCKED_CTX = { recoveryUnlocked: false, paywallEnforced: true }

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
      expect(['every-plan', 'recovery']).toContain(rule.requires)
    }
  })

  it('SC4: with the paywall off nothing is locked, bought or not', () => {
    for (const recoveryUnlocked of [true, false]) {
      for (const key of Object.keys(FEATURE_ACCESS)) {
        expect(isFeatureLocked(key as never, { recoveryUnlocked, paywallEnforced: false }), `${recoveryUnlocked}/${key}`).toBe(false)
      }
      expect(lockedViews({ recoveryUnlocked, paywallEnforced: false }).size).toBe(0)
    }
  })

  it('D-22: paywall on and nothing bought locks exactly IGST, BRC/FIRC and AA & EPCG', () => {
    expect([...lockedViews(LOCKED_CTX)].sort()).toEqual(RECOVERY_LOCKED)
    for (const key of RECOVERY_LOCKED) expect(FEATURE_ACCESS[key as keyof typeof FEATURE_ACCESS].requires, key).toBe('recovery')
  })

  it('D-07: after a purchase nothing is locked', () => {
    expect(lockedViews({ recoveryUnlocked: true, paywallEnforced: true }).size).toBe(0)
  })

  it('NAV-06 and D-22: everything else is open while locked', () => {
    for (const key of OPEN) {
      expect(FEATURE_ACCESS[key as keyof typeof FEATURE_ACCESS].requires, key).toBe('every-plan')
      expect(isFeatureLocked(key as never, LOCKED_CTX), key).toBe(false)
    }
  })

  it('PLAN-10: the Upgrade screen is labelled Buy credits', () => {
    expect(FEATURE_ACCESS.upgrade.label).toBe('Buy credits')
  })
})
