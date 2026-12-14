// EDPMS closure rules (Phase 9, STAGE-03). Pure: no React, no database.
// The database guard (migration 20261213000001) holds the same rules.

/** Shipping bills up to and including this may be closed on the exporter's declaration. */
export const DECLARATION_LIMIT_INR = 1000000

export interface ClosureFacts {
  shippingBillNo?: string
  shipmentValue?: number
  valueCurrency?: string
  sbValueInr?: number
  edpmsClosedOn?: string
}

export type ClosureBlock = 'no_shipping_bill' | 'not_realised' | 'already_closed'
export type DeclarationEligibility = 'eligible' | ClosureBlock | 'no_rupee_value' | 'over_limit'

/** Why a bill cannot go on a declaration. */
export const DECLARATION_REASON: Partial<Record<DeclarationEligibility, string>> = {
  over_limit: 'Over Rs 10 lakh: your bank marks it off after realisation.',
  no_rupee_value: 'Type the rupee value on the shipping bill in Customs first.',
}

/** The value on the shipping bill in rupees. No exchange rate is ever applied (D-09). */
export function sbRupeeValue(s: ClosureFacts): number | null {
  const value = s.valueCurrency?.toUpperCase() === 'INR' ? s.shipmentValue : s.sbValueInr
  return value !== undefined && value > 0 ? value : null
}

/** Any realised BRC record: the same rule that ticks the Realisation stage. */
export function isRealised(brc: ReadonlyArray<{ status: string }>): boolean {
  return brc.some((r) => r.status === 'realized')
}

export function closureBlock(s: ClosureFacts, realised: boolean): ClosureBlock | null {
  if (!s.shippingBillNo?.trim()) return 'no_shipping_bill'
  if (!realised) return 'not_realised'
  return s.edpmsClosedOn ? 'already_closed' : null
}

export function declarationEligibility(s: ClosureFacts, realised: boolean): DeclarationEligibility {
  const block = closureBlock(s, realised)
  if (block) return block
  const value = sbRupeeValue(s)
  if (value === null) return 'no_rupee_value'
  return value <= DECLARATION_LIMIT_INR ? 'eligible' : 'over_limit'
}

export function readyToClose(s: ClosureFacts, realised: boolean): boolean {
  return closureBlock(s, realised) === null
}

const QUARTERS = ['Jan to Mar', 'Apr to Jun', 'Jul to Sep', 'Oct to Dec']

/** The quarter of a shipping bill date (YYYY-MM-DD). Our grouping, not an RBI rule. */
export function fyQuarter(sbDate: string): { key: string; label: string } {
  const year = sbDate.slice(0, 4)
  const q = Math.floor((Number(sbDate.slice(5, 7)) - 1) / 3)
  return { key: `${year}-${String(q * 3 + 1).padStart(2, '0')}`, label: `${QUARTERS[q]} ${year}` }
}
