import { describe, it, expect } from 'vitest'
import { formatMoney, formatMoneyCompact, totalsByCurrency } from './money'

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

  // Review WR-01: the minus sign goes before the rupee sign, a zero-rounding
  // amount has no sign, and a number that is not finite prints the dash.
  describe('sign and non-finite input (WR-01)', () => {
    it('puts the minus sign before the rupee sign', () => {
      expect(formatMoney(-99999, 'INR')).toBe('-₹99,999')
      expect(formatMoney(500000, 'INR')).toBe('₹5,00,000')
    })

    it('prints no sign for an amount that rounds to zero', () => {
      expect(formatMoney(-0.001, 'INR')).toBe('₹0')
      expect(formatMoney(-0, 'INR')).toBe('₹0')
    })

    it('prints the em dash for NaN and Infinity, never a rupee sign with NaN', () => {
      expect(formatMoney(NaN, 'INR')).toBe('—')
      expect(formatMoney(Infinity, 'USD')).toBe('—')
      expect(formatMoney(-Infinity, 'INR')).toBe('—')
      expect(formatMoney(NaN, null)).toBe('—')
    })

    it('keeps the code first for other currencies', () => {
      expect(formatMoney(-500, 'USD')).toBe('USD -500')
      expect(formatMoney(48500, 'USD')).toBe('USD 48,500')
    })
  })
})

// Lakh and crore on one line (DS-02). The rupee sign is U+20B9 and the gap
// before L or Cr is U+00A0, so the figure cannot break from its unit. Rounding
// is half-up in hundredths using integer arithmetic on the rupee amount.
const R = '\u20b9'
const SP = '\u00a0'

describe('formatMoneyCompact', () => {
  describe('boundaries (EP-04)', () => {
    it.each([
      [99_999, `${R}99,999`],
      [1_00_000, `${R}1${SP}L`],
      [1_03_400, `${R}1.03${SP}L`],
      [99_94_999, `${R}99.95${SP}L`],
      [99_99_999, `${R}1${SP}Cr`],
      [1_00_00_000, `${R}1${SP}Cr`],
      [1_03_40_000, `${R}1.03${SP}Cr`],
      [2_40_00_000, `${R}2.4${SP}Cr`],
      [-2_50_000, `-${R}2.5${SP}L`],
    ])('%s prints %s', (amount, expected) => {
      expect(formatMoneyCompact(amount, 'INR')).toBe(expected)
    })

    it('puts the minus sign before the rupee sign below one lakh too (WR-01)', () => {
      expect(formatMoneyCompact(-99_999, 'INR')).toBe(`-${R}99,999`)
      expect(formatMoneyCompact(-2_50_000, 'INR')).toBe(`-${R}2.5${SP}L`)
    })

    it('a value that rounds to 100 L prints in crore', () => {
      expect(formatMoneyCompact(99_99_500, 'INR')).toBe(`${R}1${SP}Cr`)
    })

    it('treats a lower-case inr code as INR', () => {
      expect(formatMoneyCompact(1_03_400, 'inr')).toBe(`${R}1.03${SP}L`)
      expect(formatMoneyCompact(1_03_400, ' Inr ')).toBe(`${R}1.03${SP}L`)
    })
  })

  describe('rounding (EP-09)', () => {
    it('rounds half up in hundredths of a lakh', () => {
      expect(formatMoneyCompact(1_00_500, 'INR')).toBe(`${R}1.01${SP}L`)
      expect(formatMoneyCompact(1_00_499, 'INR')).toBe(`${R}1${SP}L`)
    })

    it('trims trailing zeros', () => {
      expect(formatMoneyCompact(1_50_000, 'INR')).toBe(`${R}1.5${SP}L`)
      expect(formatMoneyCompact(3_00_00_000, 'INR')).toBe(`${R}3${SP}Cr`)
    })
  })

  describe('encoding and adjacency (EP-05, EP-07)', () => {
    it('uses one U+20B9 and a U+00A0 before the unit, with no U+0020 anywhere', () => {
      for (const amount of [1_00_000, 1_03_400, 2_40_00_000, -2_50_000, 1_00_00_000]) {
        const out = formatMoneyCompact(amount, 'INR')
        expect(out).not.toContain(' ')
        expect(out.split('\u20b9')).toHaveLength(2)
        expect(out).toMatch(/\u00a0(L|Cr)$/)
      }
    })
  })

  describe('empty input (EP-06)', () => {
    it('returns the no-value dash for null, undefined and NaN amounts', () => {
      expect(formatMoneyCompact(null, 'INR')).toBe('\u2014')
      expect(formatMoneyCompact(undefined, 'INR')).toBe('\u2014')
      expect(formatMoneyCompact(NaN, 'INR')).toBe('\u2014')
      expect(formatMoneyCompact(Infinity, 'INR')).toBe('\u2014')
    })

    it('keeps formatMoney wording when the currency is not recorded', () => {
      expect(formatMoneyCompact(48500, null)).toBe('48,500 (currency not recorded)')
      expect(formatMoneyCompact(48500, '')).toBe('48,500 (currency not recorded)')
    })
  })

  describe('other currencies', () => {
    it('returns exactly what formatMoney returns, never converted', () => {
      expect(formatMoneyCompact(48500, 'USD')).toBe(formatMoney(48500, 'USD'))
      expect(formatMoneyCompact(1_25_00_000, 'EUR')).toBe(formatMoney(1_25_00_000, 'EUR'))
    })
  })
})

// D-25 (B-3.1): one money formatter app-wide. The optional third argument is
// number-format options for the places the full amount is printed (INR below one
// lakh, and any other currency). The L and Cr branches ignore it.
describe('formatMoneyCompact options argument (D-25)', () => {
  const whole = { maximumFractionDigits: 0 }

  describe('boundary edge', () => {
    it.each([
      [99_999, `${R}99,999`],
      [1_00_000, `${R}1${SP}L`],
      [99_99_999, `${R}1${SP}Cr`],
      [1_00_00_000, `${R}1${SP}Cr`],
    ])('%s prints %s with whole-rupee options', (amount, expected) => {
      expect(formatMoneyCompact(amount, 'INR', whole)).toBe(expected)
    })
  })

  describe('precision edge', () => {
    it.each([
      [1_00_500, `${R}1.01${SP}L`],
      [1_04_999, `${R}1.05${SP}L`],
      [15_00_00_000, `${R}15${SP}Cr`],
    ])('%s prints %s', (amount, expected) => {
      expect(formatMoneyCompact(amount, 'INR', whole)).toBe(expected)
    })

    it('below one lakh the options choose the decimals: whole rupees round, the default keeps two', () => {
      expect(formatMoneyCompact(18_000.5, 'INR', whole)).toBe(`${R}18,001`)
      expect(formatMoneyCompact(18_000.5, 'INR')).toBe(`${R}18,000.5`)
    })

    it('the L and Cr branches ignore the options', () => {
      expect(formatMoneyCompact(1_03_400, 'INR', whole)).toBe(formatMoneyCompact(1_03_400, 'INR'))
      expect(formatMoneyCompact(2_40_00_000, 'INR', { minimumFractionDigits: 3 })).toBe(`${R}2.4${SP}Cr`)
    })
  })

  describe('encoding and adjacency edge', () => {
    it('the gap before L and Cr is U+00A0 and the sign is U+20B9, by code point', () => {
      for (const [amount, unit] of [[1_00_000, 'L'], [15_00_00_000, 'Cr']] as const) {
        const out = formatMoneyCompact(amount, 'INR', whole)
        const chars = [...out]
        expect(chars[0].codePointAt(0)).toBe(0x20b9)
        expect(chars[chars.length - unit.length - 1].codePointAt(0)).toBe(0xa0)
        expect(out.endsWith(unit)).toBe(true)
        expect(out).not.toContain(' ')
      }
    })

    it('a non-INR currency is printed in full with its code, never converted', () => {
      expect(formatMoneyCompact(48_500, 'USD', whole)).toBe('USD 48,500')
      expect(formatMoneyCompact(1_25_00_000, 'EUR', whole)).toBe('EUR 12,500,000')
    })
  })

  describe('empty edge', () => {
    it('null, undefined and NaN print the em dash with options too', () => {
      expect(formatMoneyCompact(null, 'INR', whole)).toBe('\u2014')
      expect(formatMoneyCompact(undefined, 'INR', whole)).toBe('\u2014')
      expect(formatMoneyCompact(NaN, 'INR', whole)).toBe('\u2014')
    })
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

describe('formatMoney parity with the old en-IN screen strings (02.5)', () => {
  // The old screens printed `₹${x.toLocaleString('en-IN')}` (the locale default of 3 decimals).
  const oldString = (x: number) => `₹${x.toLocaleString('en-IN')}`

  it.each([12000, 75000, 1000000, 1234567, 1800000])('%d prints the same as the old string', (x) => {
    expect(formatMoney(x, 'INR')).toBe(oldString(x))
  })

  it('accepted difference: 12345.678 printed three decimals before, two now', () => {
    expect(oldString(12345.678)).toBe('₹12,345.678')
    expect(formatMoney(12345.678, 'INR')).toBe('₹12,345.68')
  })
})
