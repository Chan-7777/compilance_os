import { describe, it, expect } from 'vitest'
import { FTA_DATABASE } from './fta'
import { US_GSP_NOTE, UK_TRADE_NOTE } from '@/lib/gsp'

describe('built-in FTA entries corrected in Run 7b', () => {
  it('US no longer claims GSP was restored', () => {
    expect(FTA_DATABASE.US.notes).not.toMatch(/restored/i)
    expect(FTA_DATABASE.US.notes).toBe(US_GSP_NOTE)
    expect(FTA_DATABASE.US.preferentialTariff).toBe(false)
  })
  it('UK: CETA in force 15 July 2026, without the generic MFN-3.5 estimate', () => {
    expect(FTA_DATABASE.UK).toMatchObject({ status: 'Active', effectiveDate: '2026-07-15', preferentialTariff: false, notes: UK_TRADE_NOTE })
    expect(FTA_DATABASE.UK.notes).not.toMatch(/Expected conclusion 2025/)
  })
  it('EU: concluded, not in force; no longer "negotiations ongoing"', () => {
    expect(FTA_DATABASE.EU.notes).toContain('27 Jan 2026')
    expect(FTA_DATABASE.EU.notes).toMatch(/not in force/i)
    expect(FTA_DATABASE.EU.notes).not.toMatch(/Negotiations ongoing/)
  })
})
