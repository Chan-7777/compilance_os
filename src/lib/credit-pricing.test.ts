// The one place that holds every credit price, and the check that the database
// costs match it.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CREDIT_PRICING, packTotals } from '../../supabase/functions/_shared/plans'
import { creditRefusal } from './credits'

const migration = readFileSync(resolve(__dirname, '../../supabase/migrations/20261208000001_credit_ledger.sql'), 'utf8')

describe('credit pricing', () => {
  it('holds the decided values', () => {
    expect(CREDIT_PRICING).toStrictEqual({
      creditPriceInr: 210,
      gstPercent: 18,
      packCredits: 50,
      maxPacks: 10,
      cost: { shipment: 10, ai_check: 1, contract_review: 3 },
      free: { shipments: 1, aiChecks: 3 },
      expiryMonths: 12,
    })
  })

  it('totals a pack in integer paise', () => {
    expect(packTotals(1)).toStrictEqual({ basePaise: 1_050_000, gstPaise: 189_000, totalPaise: 1_239_000 })
    expect(packTotals(10)).toStrictEqual({ basePaise: 10_500_000, gstPaise: 1_890_000, totalPaise: 12_390_000 })
  })

  it.each([0, 11, 1.5, -1, NaN])('refuses %s packs', packs => {
    expect(() => packTotals(packs)).toThrow()
  })

  it('prices a shipment at Rs 2,100 + GST (Rs 2,478)', () => {
    const base = CREDIT_PRICING.cost.shipment * CREDIT_PRICING.creditPriceInr
    expect(base).toBe(2100)
    expect(base + (base * CREDIT_PRICING.gstPercent) / 100).toBe(2478)
  })

  it('charges in the database what the price file says', () => {
    const sqlCosts = Object.fromEntries(
      [...migration.matchAll(/when '(\w+)' then return (\d+);/g)].map(m => [m[1], Number(m[2])]),
    )
    expect(sqlCosts).toStrictEqual(CREDIT_PRICING.cost)
  })

  it('words the shipment refusal from the price file', () => {
    expect(creditRefusal({ code: 'PT402' })?.text)
      .toBe(`Not enough credits. A new shipment costs ${CREDIT_PRICING.cost.shipment} credits.`)
  })
})
