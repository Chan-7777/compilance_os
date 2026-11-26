import { describe, it, expect } from 'vitest'
import {
  isEUDRInScope, hsDigits, isSupportedCurrency, documentGate,
  CSDDD_ITEMS, FORCED_LABOUR_QUESTIONS, csdddPercent, forcedLabourRisk, gspShipmentLabel,
} from './EUCompliance.helpers'
import type { EuGspResult } from '@/lib/gsp'

describe('isEUDRInScope', () => {
  it.each([
    ['Cocoa powder', true], ['Coffee beans', true], ['Newspaper', true],
    ['Wooden crates', true], ['Palm oil', true], ['Leather bags', true],
    ['COCOA POWDER', true], ['Steel pipes', false], ['Cotton shirts', false], ['', false],
  ])('%s -> %s', (p, want) => { expect(isEUDRInScope(p)).toBe(want) })
})

describe('hsDigits and currency', () => {
  it('strips non-digits', () => { expect(hsDigits('6109.10')).toBe('610910') })
  it.each([['USD', true], ['EUR', true], ['INR', true], ['GBP', false], ['', false], [undefined, false]])(
    '%s -> %s', (c, want) => { expect(isSupportedCurrency(c)).toBe(want) })
})

describe('documentGate', () => {
  const r = (status: EuGspResult['status'], section?: string): EuGspResult => ({ status, section, note: '' })
  it('unknown-hs', () => {
    expect(documentGate(r('unknown-hs'), '', null)).toEqual({ blocked: true, reason: 'Enter a valid HS code first.', needsAck: false })
  })
  it('suspended names the section', () => {
    expect(documentGate(r('suspended', 'S-15a'), '7208', null)).toEqual({
      blocked: true,
      reason: 'GSP is suspended for India in section S-15a, so this cannot be generated for this HS code.',
      needsAck: false,
    })
  })
  it('not-covered', () => {
    expect(documentGate(r('not-covered'), '2709', null)).toEqual({
      blocked: true,
      reason: 'This HS code gets no EU GSP preference, so this cannot be generated for it.',
      needsAck: false,
    })
  })
  it('available', () => {
    expect(documentGate(r('available'), '6109', null)).toEqual({ blocked: false, reason: null, needsAck: false })
  })
  it('unconfirmed without acknowledgement', () => {
    expect(documentGate(r('unconfirmed'), '6109.10', null)).toEqual({
      blocked: true, reason: 'Tick "I have read this note" above to enable this button.', needsAck: true,
    })
  })
  it('unconfirmed acknowledged for the same digits', () => {
    expect(documentGate(r('unconfirmed'), '6109.10', '610910')).toEqual({ blocked: false, reason: null, needsAck: true })
  })
  it('unconfirmed acknowledged for different digits stays blocked', () => {
    const g = documentGate(r('unconfirmed'), '6203.42', '610910')
    expect(g.blocked).toBe(true)
    expect(g.reason).toBe('Tick "I have read this note" above to enable this button.')
    expect(g.needsAck).toBe(true)
  })
})

describe('checklists', () => {
  it('sizes', () => { expect(CSDDD_ITEMS).toHaveLength(8); expect(FORCED_LABOUR_QUESTIONS).toHaveLength(5) })
  it.each([[0, 0], [1, 13], [2, 25], [3, 38], [4, 50], [5, 63], [6, 75], [7, 88], [8, 100]])(
    'csdddPercent(%i) = %i', (n, want) => { expect(csdddPercent(n)).toBe(want) })

  const answers = (vals: ('yes' | 'no' | null)[]) => Object.fromEntries(vals.map((v, i) => [i, v])) as Record<number, 'yes' | 'no' | null>
  it('all yes is low', () => { expect(forcedLabourRisk(answers(['yes', 'yes', 'yes', 'yes', 'yes']))).toBe('low') })
  it('any no is high', () => { expect(forcedLabourRisk(answers(['yes', 'no', 'yes', 'yes', 'yes']))).toBe('high') })
  it('fewer than five answered is null', () => {
    expect(forcedLabourRisk(answers(['yes', 'yes', null, 'yes', 'yes']))).toBeNull()
    expect(forcedLabourRisk({})).toBeNull()
  })
  it('all 32 combinations are low only for all yes, else high', () => {
    for (let m = 0; m < 32; m++) {
      const a = answers([0, 1, 2, 3, 4].map(i => ((m >> i) & 1 ? 'yes' : 'no')))
      const got = forcedLabourRisk(a)
      expect(got).toBe(m === 31 ? 'low' : 'high')
    }
  })
})

describe('gspShipmentLabel', () => {
  const n = (status: EuGspResult['status'], section?: string): EuGspResult => ({ status, section, note: '' })
  it('labels', () => {
    expect(gspShipmentLabel(n('suspended', 'S-15a'))).toBe('Suspended (S-15a)')
    expect(gspShipmentLabel(n('not-covered'))).toBe('Not a GSP product')
    expect(gspShipmentLabel(n('available'))).toBe('Not suspended: check Annex V')
    expect(gspShipmentLabel(n('unconfirmed'))).toBe('Unconfirmed')
    expect(gspShipmentLabel(n('unknown-hs'))).toBe('No HS code')
  })
})
