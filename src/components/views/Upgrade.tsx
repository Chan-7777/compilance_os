// ============================================================================
// Upgrade — plan selection + Razorpay payment link
// Shown when a free-plan user tries to access a gated feature.
// ============================================================================

import { useState } from 'react'
import { colors, spacing, borderRadius } from '@theme/index'
import { Banner } from '@/components/Banner'
import { functionErrorDetail } from '@/lib/api'
import type { ViewType } from '@/types'
import { CHECKOUT_PLANS, formatInr } from '../../../supabase/functions/_shared/plans.ts'
import type { CheckoutPlanId } from '../../../supabase/functions/_shared/plans.ts'

export interface UpgradeProps {
  onNavigate: (view: ViewType) => void
  currentPlan?: string
  blockedFeature?: string
}

type CheckoutFailure = { planId: CheckoutPlanId; text: string; canRetry: boolean }

/** HTTP status of a failed edge function call, or null when there is none. */
function failureStatus(error: unknown): number | null {
  const status = (error as { context?: { status?: unknown } } | null | undefined)?.context?.status
  return typeof status === 'number' ? status : null
}

export function Upgrade({ onNavigate, currentPlan = 'free', blockedFeature }: UpgradeProps) {
  const [loading, setLoading] = useState<string | null>(null)
  const [failure, setFailure] = useState<CheckoutFailure | null>(null)
  // Same expression as App.tsx. While it is off every screen is open, so this page
  // must not say that paying unlocks anything.
  const paywallEnforced = import.meta.env.VITE_ENFORCE_PAYWALL === 'true'

  const handleUpgrade = async (planId: CheckoutPlanId) => {
    setLoading(planId)
    setFailure(null)
    try {
      const { supabase } = await import('@/lib/supabase')
      const callbackUrl = `${window.location.origin}/?payment=success&plan=${planId}`
      // The server prices the plan; the client sends only which plan it wants.
      const { data, error } = await supabase.functions.invoke('razorpay-create-link', {
        body: { plan: planId, callback_url: callbackUrl },
      })
      if (error || !data?.payment_link_url) {
        console.error('Checkout failed:', error ? await functionErrorDetail(error) : 'no payment link returned')
        const notSetUp = failureStatus(error) === 503
        setFailure({
          planId,
          text: notSetUp ? 'Payments are not set up yet.' : "Couldn't start the payment.",
          canRetry: !notSetUp,
        })
        setLoading(null)
        return
      }
      window.location.href = data.payment_link_url
    } catch (err) {
      console.error('Checkout failed:', err)
      setFailure({ planId, text: "Couldn't start the payment.", canRetry: true })
      setLoading(null)
    }
  }

  return (
    <div style={{ padding: spacing.xl, maxWidth: 860, margin: '0 auto' }}>
      {blockedFeature && (
        <div style={{
          padding: '10px 16px',
          backgroundColor: colors.surfaces.amberBg,
          border: `1px solid ${colors.status.pending}44`,
          borderRadius: borderRadius.md,
          fontSize: '0.875rem',
          color: colors.surfaces.amberText,
          marginBottom: spacing.xl,
        }}>
          <strong>{blockedFeature}</strong> requires a paid plan.
        </div>
      )}

      <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: `0 0 ${spacing.xs}`, color: colors.text }}>
        {paywallEnforced ? 'Upgrade to unlock full access' : 'Plans'}
      </h2>
      {!paywallEnforced && (
        <p style={{ color: colors.textMuted, margin: `0 0 ${spacing.xs}`, fontSize: '0.875rem' }}>
          Every screen is open on every plan for now.
        </p>
      )}
      <p style={{ color: colors.textMuted, margin: `0 0 ${spacing.xl}`, fontSize: '0.95rem' }}>
        Current plan: <strong style={{ textTransform: 'capitalize' }}>{currentPlan}</strong>
      </p>

      {failure && (
        <Banner
          kind="error"
          text={failure.text}
          onRetry={failure.canRetry ? () => handleUpgrade(failure.planId) : undefined}
        />
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: spacing.lg }}>
        {CHECKOUT_PLANS.map(plan => (
          <div
            key={plan.id}
            style={{
              padding: spacing.xl,
              backgroundColor: plan.highlight ? colors.primary : colors.white,
              color: plan.highlight ? colors.white : colors.text,
              border: `2px solid ${plan.highlight ? colors.cta : colors.border}`,
              borderRadius: borderRadius.xl,
              display: 'flex',
              flexDirection: 'column',
              gap: spacing.md,
            }}
          >
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.7 }}>
                {plan.name}
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: 4 }}>
                {formatInr(plan.priceInr)}
                <span style={{ fontSize: '0.9rem', fontWeight: 400, opacity: 0.75 }}>{plan.period}</span>
              </div>
            </div>

            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
              {plan.features.map(f => (
                <li key={f} style={{ fontSize: '0.875rem', display: 'flex', alignItems: 'flex-start', gap: 8, opacity: 0.9 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ marginTop: 4, flexShrink: 0, color: colors.cta }}><polyline points="20 6 9 17 4 12" /></svg>
                  {f}
                </li>
              ))}
            </ul>

            <button
              onClick={() => handleUpgrade(plan.id)}
              disabled={loading !== null}
              style={{
                padding: '12px 20px',
                backgroundColor: colors.cta,
                color: colors.white,
                border: 'none',
                borderRadius: borderRadius.md,
                cursor: loading ? 'not-allowed' : 'pointer',
                fontFamily: 'inherit',
                fontSize: '0.9rem',
                fontWeight: 700,
                opacity: loading && loading !== plan.id ? 0.5 : 1,
                transition: 'opacity 0.15s, background-color 0.15s',
              }}
              onMouseEnter={e => { if (!loading) (e.currentTarget as HTMLButtonElement).style.backgroundColor = colors.ctaHover }}
              onMouseLeave={e => { if (!loading) (e.currentTarget as HTMLButtonElement).style.backgroundColor = colors.cta }}
            >
              {loading === plan.id ? 'Opening payment…' : `Upgrade to ${plan.name}`}
            </button>
          </div>
        ))}
      </div>

      <p style={{ marginTop: spacing.xl, fontSize: '0.75rem', color: colors.textMuted, textAlign: 'center' }}>
        Secure payment via Razorpay · Cancel anytime · GST invoice provided
      </p>

      <div style={{ marginTop: spacing.lg, textAlign: 'center' }}>
        <button
          onClick={() => onNavigate('dashboard')}
          style={{ background: 'none', border: 'none', color: colors.textMuted, cursor: 'pointer', fontSize: '0.875rem', textDecoration: 'underline' }}
        >
          Go back to dashboard
        </button>
      </div>
    </div>
  )
}
