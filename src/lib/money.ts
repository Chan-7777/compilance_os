// ============================================================================
// Money display. An amount is printed with the currency it was recorded in:
// never a hard-coded ₹ or USD, and never converted to make a total. Adding
// USD to EUR needs a dated rate per row; src/lib/fx.ts is not that.
// ============================================================================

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
  const code = normalise(currency)
  const numOpts: Intl.NumberFormatOptions = { maximumFractionDigits: 2, ...opts }
  if (code === 'INR') return `₹${amount.toLocaleString('en-IN', numOpts)}`
  const n = amount.toLocaleString('en-US', numOpts)
  return code ? `${code} ${n}` : `${n} (currency not recorded)`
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
