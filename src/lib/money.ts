// ============================================================================
// Money display. An amount is printed with the currency it was recorded in:
// never a hard-coded ₹ or USD, and never converted to make a total. Adding
// USD to EUR needs a dated rate per row; src/lib/fx.ts is not that.
// ============================================================================
import { NBSP, NO_VALUE } from './glyphs'

function normalise(currency: string | null | undefined): string {
  return (currency ?? '').trim().toUpperCase()
}

/**
 * `USD 48,500`, `₹5,00,000`. With no currency recorded the amount is printed
 * bare and says so, rather than borrowing a default.
 */
export function formatMoney(
  amount: number,
  currency: string | null | undefined,
  opts: Intl.NumberFormatOptions = {},
): string {
  // A number that is not finite has no amount to print: the dash, never `₹NaN` (WR-01).
  if (!Number.isFinite(amount)) return NO_VALUE
  const code = normalise(currency)
  const numOpts: Intl.NumberFormatOptions = { maximumFractionDigits: 2, ...opts }
  if (code === 'INR') {
    // The minus sign comes before the rupee sign (-₹99,999), and an amount that
    // rounds to zero prints no sign at all (WR-01).
    const neg = amount < 0 && Math.abs(amount) >= 0.005
    return `${neg ? '-' : ''}₹${Math.abs(amount).toLocaleString('en-IN', numOpts)}`
  }
  const n = amount.toLocaleString('en-US', numOpts)
  return code ? `${code} ${n}` : `${n} (currency not recorded)`
}

/** Hundredths as a decimal with trailing zeros trimmed: 103 -> `1.03`, 250 -> `2.5`, 100 -> `1`. */
function hundredthsToText(h: number): string {
  const whole = Math.floor(h / 100)
  const frac = h % 100
  if (frac === 0) return String(whole)
  return `${whole}.${String(frac).padStart(2, '0').replace(/0+$/, '')}`
}

/**
 * Lakh and crore on one line: `₹1.03 L`, `₹2.4 Cr`. INR only; any other currency
 * is returned exactly as formatMoney prints it (no conversion). Below one lakh
 * the full amount is printed. The figure is rounded half-up in hundredths using
 * integer arithmetic on the rupee amount, and a value that rounds to 100 L
 * prints in crore. The rupee sign is U+20B9 and the gap before L or Cr is
 * U+00A0, so the figure cannot break from its unit.
 *
 * `opts` is number-format options, applied only where the full amount is
 * printed (INR below one lakh, and any other currency): a screen that shows
 * whole rupees passes `{ maximumFractionDigits: 0 }`. The L and Cr branches
 * always print up to two decimals and ignore it.
 */
export function formatMoneyCompact(
  amount: number | null | undefined,
  currency: string | null | undefined,
  opts: Intl.NumberFormatOptions = {},
): string {
  if (amount == null || !Number.isFinite(amount)) return NO_VALUE
  if (normalise(currency) !== 'INR') return formatMoney(amount, currency, opts)
  const abs = Math.abs(amount)
  if (abs < 1_00_000) return formatMoney(amount, 'INR', opts)
  const sign = amount < 0 ? '-' : ''
  const lakhHundredths = Math.round(abs / 1000)
  if (lakhHundredths < 10000) {
    return `${sign}\u20b9${hundredthsToText(lakhHundredths)}${NBSP}L`
  }
  return `${sign}\u20b9${hundredthsToText(Math.round(abs / 100000))}${NBSP}Cr`
}

export interface CurrencyTotal { currency: string; total: number; count: number }

/**
 * One total per currency, sorted by code. Rows with no amount are counted in
 * `missingAmount`, never filled in from another column.
 */
export function totalsByCurrency<T>(
  rows: T[],
  amountOf: (r: T) => number | null | undefined,
  currencyOf: (r: T) => string | null | undefined,
): { totals: CurrencyTotal[]; missingAmount: number } {
  const by = new Map<string, CurrencyTotal>()
  let missingAmount = 0
  for (const r of rows) {
    const raw = amountOf(r)
    const amount = raw == null ? NaN : Number(raw)
    if (!Number.isFinite(amount)) { missingAmount++; continue }
    const currency = normalise(currencyOf(r))
    const t = by.get(currency) ?? { currency, total: 0, count: 0 }
    t.total += amount
    t.count++
    by.set(currency, t)
  }
  const totals = [...by.values()].sort((a, b) => a.currency.localeCompare(b.currency))
  return { totals, missingAmount }
}
