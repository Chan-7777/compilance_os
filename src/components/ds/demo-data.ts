// Built-in Meridian dummy data for the design-system preview (D-13). Fictional
// exporter; no real company data, no imports, no network.

const MONTH_DATES_2026: readonly string[] = Object.freeze(
  Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}-15`),
)

export const MERIDIAN = Object.freeze({
  company: 'Meridian Tubes & Alloys Pvt Ltd',
  money: Object.freeze([
    Object.freeze({ amount: 500000, currency: 'INR' }),
    Object.freeze({ amount: 48500, currency: 'USD' }),
    Object.freeze({ amount: 125000, currency: 'EUR' }),
    Object.freeze({ amount: 95000, currency: 'INR' }),
    Object.freeze({ amount: 103400, currency: 'INR' }),
    Object.freeze({ amount: 24000000, currency: 'INR' }),
    Object.freeze({ amount: 10340000, currency: 'INR' }),
  ]),
  dates: MONTH_DATES_2026,
  longInvoiceId: 'EXP/2026-27/MTA/000123456789',
})
