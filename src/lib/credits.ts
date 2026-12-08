// Plain wording for the database and function refusals of prepaid credits.
// A refusal is recognised by its code (PT402 / PT403, as PostgREST returns it)
// or by its hint. Server message strings are never shown.

export type CreditRefusalKind = 'NOT_ENOUGH_CREDITS' | 'VIEW_ONLY'

export interface CreditRefusal {
  kind: CreditRefusalKind
  text: string
  /** Whether a "Buy credits" button helps. */
  buyCredits: boolean
}

import { CREDIT_PRICING } from '../../supabase/functions/_shared/plans'

export function creditRefusal(error: unknown): CreditRefusal | null {
  const { code, hint } = (error ?? {}) as { code?: unknown; hint?: unknown }
  if (code === 'PT402' || hint === 'NOT_ENOUGH_CREDITS') {
    return {
      kind: 'NOT_ENOUGH_CREDITS',
      text: `Not enough credits. A new shipment costs ${CREDIT_PRICING.cost.shipment} credits.`,
      buyCredits: true,
    }
  }
  if (code === 'PT403' || hint === 'VIEW_ONLY') {
    return { kind: 'VIEW_ONLY', text: 'You can view this account but not make changes.', buyCredits: false }
  }
  return null
}

/** Why the Add Shipment form could not save. */
export interface AddShipmentFailure {
  text: string
  buyCredits: boolean
}
