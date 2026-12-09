import { useCallback, useEffect, useState } from 'react'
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

// ---------------------------------------------------------------------------
// useCredits: the one read of public.credit_summary() for every screen. The
// balance is never computed in the browser and never taken from a URL.
// ---------------------------------------------------------------------------

export interface CreditLot {
  source: 'free' | 'purchase' | 'adjustment'
  usable_for: 'shipment' | 'ai' | null
  granted: number
  remaining: number
  expires_at?: string | null
}

export interface CreditOrder {
  paid_at: string
  packs: number
  credits: number
  base_paise: number
  gst_paise: number
  amount_paise: number
  buyer_gstin: string | null
  razorpay_payment_id: string | null
}

export interface CreditSummary {
  balance: number
  held: number
  next_expiry_at: string | null
  next_expiry_credits: number
  ever_bought?: boolean
  recovery_unlocked?: boolean
  lots: CreditLot[]
  /** Paid orders: present for owner and admin only. */
  orders?: CreditOrder[]
}

export interface UseCredits {
  data: CreditSummary | null
  loading: boolean
  error: boolean
  refresh: () => void
}

/** Reads credit_summary once on mount. `enabled` false makes no call at all. */
export function useCredits(enabled = true): UseCredits {
  const [data, setData] = useState<CreditSummary | null>(null)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!enabled) { setLoading(false); return }
    let cancelled = false
    setLoading(true)
    setError(false)
    void (async () => {
      try {
        const { supabase } = await import('@/lib/supabase')
        const { data: row, error: err } = await supabase.rpc('credit_summary')
        if (cancelled) return
        if (err || !row) {
          if (err) console.error('credit_summary failed:', err)
          setData(null)
          setError(true)
        } else {
          setData(row as CreditSummary)
        }
      } catch (e) {
        if (cancelled) return
        console.error('credit_summary failed:', e)
        setData(null)
        setError(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [enabled, tick])

  const refresh = useCallback(() => setTick(t => t + 1), [])
  return { data, loading, error, refresh }
}
