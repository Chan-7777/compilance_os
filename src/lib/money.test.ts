import { describe, it, expect } from 'vitest'
import { formatMoney, totalsByCurrency } from './money'

describe('formatMoney', () => {
  it('a USD shipment prints USD, not ₹', () => {
    expect(formatMoney(48500, 'USD')).toBe('USD 48,500')
  })

  it('INR prints ₹ in Indian grouping', () => {
    expect(formatMoney(500000, 'INR')).toBe('₹5,00,000')
  })

  it('normalises the stored code', () => {
    expect(formatMoney(61200, ' eur ')).toBe('EUR 61,200')
  })

  it('keeps up to two decimals', () => {
    expect(formatMoney(39800.5, 'GBP')).toBe('GBP 39,800.5')
  })

  it('passes number options through', () => {
    expect(formatMoney(165000, 'USD', { minimumFractionDigits: 2 })).toBe('USD 165,000.00')
  })

  it('says so when no currency is recorded instead of guessing one', () => {
    expect(formatMoney(48500, null)).toBe('48,500 (currency not recorded)')
    expect(formatMoney(48500, '')).toBe('48,500 (currency not recorded)')
  })
})

describe('totalsByCurrency', () => {
  // The Meridian demo BRC/FIRC rows.
  const rows = [
    { amount: 72400, currency: 'USD' },
    { amount: 39800, currency: 'GBP' },
    { amount: 33900, currency: 'EUR' },
    { amount: 48500, currency: 'USD' },
    { amount: 44100, currency: 'USD' },
  ]

  it('a USD + GBP + EUR set gives three totals, never one converted sum', () => {
    const { totals } = totalsByCurrency(rows, r => r.amount, r => r.currency)
    expect(totals).toEqual([
      { currency: 'EUR', total: 33900, count: 1 },
      { currency: 'GBP', total: 39800, count: 1 },
      { currency: 'USD', total: 165000, count: 3 },
    ])
  })

  it('merges codes that differ only in case or spacing', () => {
    const { totals } = totalsByCurrency([{ a: 1, c: 'usd' }, { a: 2, c: 'USD ' }], r => r.a, r => r.c)
    expect(totals).toEqual([{ currency: 'USD', total: 3, count: 2 }])
  })

  it('counts rows with no amount separately instead of substituting another figure', () => {
    const { totals, missingAmount } = totalsByCurrency(
      [{ a: 100, c: 'INR' }, { a: null, c: 'INR' }, { a: undefined, c: 'INR' }],
      r => r.a, r => r.c,
    )
    expect(totals).toEqual([{ currency: 'INR', total: 100, count: 1 }])
    expect(missingAmount).toBe(2)
  })

  it('keeps rows with no currency in their own bucket', () => {
    const { totals } = totalsByCurrency([{ a: 5, c: null }], r => r.a, r => r.c)
    expect(totals).toEqual([{ currency: '', total: 5, count: 1 }])
  })

  it('an empty set gives no totals', () => {
    expect(totalsByCurrency([], () => 1, () => 'USD')).toEqual({ totals: [], missingAmount: 0 })
  })
})
