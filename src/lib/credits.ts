import { useCallback, useEffect, useRef, useState } from 'react'
// Plain wording for the database and function refusals of prepaid credits.
// A refusal is recognised by its code (PT402 / PT403, as PostgREST returns it)
// or by its hint. Server message strings are never shown.

export type CreditRefusalKind =
  | 'NOT_ENOUGH_CREDITS' | 'VIEW_ONLY' | 'DUPLICATE_REQUEST' | 'IEC_OR_GSTIN_NEEDED'
  | 'FREE_IMPORT_LOCKED' | 'SB_NUMBER_LOCKED' | 'SIGNED_IN_ONLY' | 'RECOVERY_LOCKED'
  | 'TEAM_NEEDS_PURCHASE' | 'PAN_FREE_USED'

export interface CreditRefusal {
  kind: CreditRefusalKind
  text: string
  /** Whether a "Buy credits" button helps. */
  buyCredits: boolean
  /** Whether "Settings" is the next step (the free credits need an IEC or GSTIN). */
  settings?: boolean
  /** The request had already been made and saved: show no message at all. */
  alreadySaved?: boolean
}

import { CREDIT_PRICING } from '../../supabase/functions/_shared/plans'

const KINDS: ReadonlySet<string> = new Set<CreditRefusalKind>([
  'NOT_ENOUGH_CREDITS', 'VIEW_ONLY', 'DUPLICATE_REQUEST', 'IEC_OR_GSTIN_NEEDED', 'FREE_IMPORT_LOCKED',
  'SB_NUMBER_LOCKED', 'SIGNED_IN_ONLY', 'RECOVERY_LOCKED', 'TEAM_NEEDS_PURCHASE',
])

/** One new key per user action; a retry of the same action reuses it. */
export function newRequestKey(): string {
  return crypto.randomUUID()
}

/** A unique violation on client_request_id: billing is off and this save already happened. */
export function isAlreadySaved(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown }
  return code === '23505' && typeof message === 'string' && message.includes('client_request_id')
}

/**
 * Plain wording for a refusal, by code or hint. Server message strings are never
 * shown; the one case told apart by its message is a used PAN grant (PT402), which
 * gets fixed wording of its own.
 */
export function creditRefusal(error: unknown): CreditRefusal | null {
  const { code, hint, message } = (error ?? {}) as { code?: unknown; hint?: unknown; message?: unknown }
  const is = (state: string, h: CreditRefusalKind) => code === state || hint === h
  if (code === 'PT402' && typeof message === 'string' && /PAN/.test(message) && /already used/.test(message)) {
    return {
      kind: 'PAN_FREE_USED',
      text: 'The free credits for this PAN were already used. Buy credits to add this shipment.',
      buyCredits: true,
    }
  }
  if (is('PT402', 'NOT_ENOUGH_CREDITS')) {
    return {
      kind: 'NOT_ENOUGH_CREDITS',
      text: `Not enough credits. A new shipment costs ${CREDIT_PRICING.cost.shipment} credits.`,
      buyCredits: true,
    }
  }
  if (hint === 'RECOVERY_LOCKED') {
    return { kind: 'RECOVERY_LOCKED', text: 'Recovery tools unlock with your first credit purchase.', buyCredits: true }
  }
  if (hint === 'TEAM_NEEDS_PURCHASE') {
    return { kind: 'TEAM_NEEDS_PURCHASE', text: 'Adding team members unlocks with your first credit purchase.', buyCredits: true }
  }
  if (is('PT403', 'VIEW_ONLY')) {
    return { kind: 'VIEW_ONLY', text: 'View only - ask the owner to make this change.', buyCredits: false }
  }
  if (hint === 'SIGNED_IN_ONLY') {
    return { kind: 'SIGNED_IN_ONLY', text: 'Sign in to save shipments.', buyCredits: false }
  }
  if (is('PT409', 'DUPLICATE_REQUEST')) {
    return { kind: 'DUPLICATE_REQUEST', text: '', buyCredits: false, alreadySaved: true }
  }
  if (is('PT422', 'IEC_OR_GSTIN_NEEDED')) {
    return {
      kind: 'IEC_OR_GSTIN_NEEDED',
      text: 'Add a valid IEC or GSTIN in Settings to use your free credits. One free grant per PAN.',
      buyCredits: false,
      settings: true,
    }
  }
  if (hint === 'FREE_IMPORT_LOCKED') {
    return {
      kind: 'FREE_IMPORT_LOCKED',
      text: 'This shipping bill was imported free, so its number and date cannot be changed. Contact support if they are wrong.',
      buyCredits: false,
    }
  }
  if (hint === 'SB_NUMBER_LOCKED') {
    return {
      kind: 'SB_NUMBER_LOCKED',
      text: 'The shipping bill number of a paid shipment cannot be changed. Contact support if it is wrong.',
      buyCredits: false,
    }
  }
  return null
}

/** True for the codes a function body or a database error can carry. */
export function isCreditKind(value: unknown): value is CreditRefusalKind {
  return typeof value === 'string' && KINDS.has(value)
}

/**
 * The refusal behind a failed edge function call, from the body its credit step
 * sends ({ code }) and the status. 402/403/409/422 are credit refusals; 429 is the
 * daily limit. Returns null for anything else, so the caller keeps its own text.
 */
export function functionRefusal(
  status: number | undefined,
  code: unknown,
  action: 'ai_check' | 'contract_review' = 'ai_check',
): CreditRefusal | null {
  if (status === 402 || code === 'NOT_ENOUGH_CREDITS') {
    const n = CREDIT_PRICING.cost[action]
    return {
      kind: 'NOT_ENOUGH_CREDITS',
      text: `Not enough credits. This check costs ${n} credit${n === 1 ? '' : 's'}.`,
      buyCredits: true,
    }
  }
  if (status === 429) {
    return { kind: 'NOT_ENOUGH_CREDITS', text: "You've reached today's limit for this check. Try again tomorrow.", buyCredits: false }
  }
  if (isCreditKind(code)) return creditRefusal({ hint: code })
  return null
}

/** An Error whose message is the plain refusal text, carrying the refusal itself. */
export class CreditRefusalError extends Error {
  refusal: CreditRefusal
  constructor(refusal: CreditRefusal) {
    super(refusal.text)
    this.name = 'CreditRefusalError'
    this.refusal = refusal
  }
}

// One app-level listener shows the Buy credits / Settings button for any
// refusal raised below the screens (AI checks, CSV import).
type RefusalListener = (r: CreditRefusal) => void
const listeners = new Set<RefusalListener>()
export function onCreditRefusal(fn: RefusalListener): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
export function announceCreditRefusal(r: CreditRefusal): void {
  if (r.alreadySaved) return
  listeners.forEach(fn => fn(r))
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

// ---------------------------------------------------------------------------
// usePaymentReturnPoll: after a Razorpay return the app only asks the server for
// the balance. It reports "received" when the balance is higher than the first
// reading, "pending" after 60 s without a rise, and never assumes the payment
// went through.
// ---------------------------------------------------------------------------

export type PaymentReturnStatus = 'idle' | 'waiting' | 'received' | 'pending'

export const PAYMENT_POLL_MS = 3000
export const PAYMENT_POLL_LIMIT_MS = 60000

export function usePaymentReturnPoll(active: boolean): PaymentReturnStatus {
  const { data, refresh } = useCredits(active)
  const [status, setStatus] = useState<PaymentReturnStatus>('idle')
  const baseline = useRef<number | null>(null)
  const startedAt = useRef(Date.now())
  const balance = typeof data?.balance === 'number' ? data.balance : null

  useEffect(() => {
    if (!active || balance === null) return
    if (baseline.current === null) { baseline.current = balance; setStatus('waiting'); return }
    if (balance > baseline.current) setStatus('received')
  }, [active, balance])

  useEffect(() => {
    if (!active || status === 'received' || status === 'pending') return
    const id = setInterval(() => {
      if (Date.now() - startedAt.current >= PAYMENT_POLL_LIMIT_MS) {
        clearInterval(id)
        setStatus(s => (s === 'received' ? s : 'pending'))
      } else {
        refresh()
      }
    }, PAYMENT_POLL_MS)
    return () => clearInterval(id)
  }, [active, status, refresh])

  return status
}
