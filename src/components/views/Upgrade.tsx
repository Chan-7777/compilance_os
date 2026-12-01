// ============================================================================
// Upgrade — plan selection + Razorpay payment link
// Shown when a free-plan user tries to access a gated feature, and as the
// Plans page. Built from the design-system parts (PageShell, PageHeader, Banner,
// Button); the one h1 is the shared title (D-27), also when this page is the
// paywall fallback of another screen.
// ============================================================================

import { useState } from 'react'
import { Check } from 'lucide-react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DsIcon } from '@/components/ds/icons'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { PAGE_TITLES } from '@/components/page-titles'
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

  const subtitle = paywallEnforced ? 'Upgrade to unlock full access.' : 'Every screen is open on every plan for now.'

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES.upgrade} subtitle={subtitle} />

      {blockedFeature && <Banner kind="warn" text={`${blockedFeature} requires a paid plan.`} />}

      <p style={{ margin: `0 0 ${ds.spacing.md}`, color: ds.colors.textMuted, fontSize: ds.fontSize.body }}>
        Current plan: <strong style={{ fontWeight: ds.fontWeight.strong, textTransform: 'capitalize' }}>{currentPlan}</strong>
      </p>

      {failure && (
        <Banner
          kind="error"
          text={failure.text}
          onRetry={failure.canRetry ? () => handleUpgrade(failure.planId) : undefined}
        />
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: ds.spacing.md }}>
        {CHECKOUT_PLANS.map(plan => (
          <section
            key={plan.id}
            aria-label={plan.name}
            style={{
              boxSizing: 'border-box',
              padding: ds.spacing.lg,
              backgroundColor: ds.colors.surface,
              color: ds.colors.text,
              border: `${plan.highlight ? 2 : 1}px solid ${plan.highlight ? ds.colors.accent : ds.colors.divider}`,
              borderRadius: ds.radius.base,
              display: 'flex',
              flexDirection: 'column',
              gap: ds.spacing.md,
            }}
          >
            <div>
              <div style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted, textTransform: 'uppercase' }}>
                {plan.name}
              </div>
              <div style={{ fontFamily: ds.fontFamily.num, fontSize: ds.fontSize.display, fontWeight: ds.fontWeight.strong, marginTop: ds.spacing.xs }}>
                {formatInr(plan.priceInr)}
                <span style={{ fontFamily: ds.fontFamily.ui, fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.regular, color: ds.colors.textMuted }}>{plan.period}</span>
              </div>
            </div>

            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: ds.spacing.sm, flex: 1 }}>
              {plan.features.map(f => (
                <li key={f} style={{ fontSize: ds.fontSize.body, display: 'flex', alignItems: 'flex-start', gap: ds.spacing.sm }}>
                  <span style={{ color: ds.colors.accent, flexShrink: 0, display: 'inline-flex', height: '1.5em', alignItems: 'center' }}>
                    <DsIcon icon={Check} size={16} />
                  </span>
                  {f}
                </li>
              ))}
            </ul>

            <Button
              variant={plan.highlight ? 'primary' : 'secondary'}
              fullWidth
              loading={loading === plan.id}
              disabled={loading !== null && loading !== plan.id}
              onClick={() => handleUpgrade(plan.id)}
            >
              {loading === plan.id ? 'Opening payment…' : `Upgrade to ${plan.name}`}
            </Button>
          </section>
        ))}
      </div>

      <p style={{ margin: `${ds.spacing.lg} 0 0`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
        Secure payment via Razorpay · Cancel anytime · GST invoice provided
      </p>

      <div style={{ marginTop: ds.spacing.md }}>
        <Button variant="ghost" onClick={() => onNavigate('dashboard')}>Go back to dashboard</Button>
      </div>
    </PageShell>
  )
}
