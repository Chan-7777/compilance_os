// ============================================================================
// Buy credits (prepaid credits, Phase 7). Shows the price list, the balance and
// a buy button. Every figure comes from CREDIT_PRICING; the balance comes only
// from credit_summary (never from the return URL); the server prices the
// purchase and refuses anyone but the owner (razorpay-create-link, 07-06).
// Built from the design-system parts (PageShell, PageHeader, Banner, Button,
// TextField, UsageMeter); the one h1 is the shared title (D-27), also when this
// page is the paywall fallback of another screen.
// ============================================================================

import { useState } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { TextField } from '@/components/ds/Field'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { UsageMeter } from '@/components/ds/plan'
import { PAGE_TITLES } from '@/components/page-titles'
import { functionErrorDetail } from '@/lib/api'
import { useCredits } from '@/lib/credits'
import type { CreditLot } from '@/lib/credits'
import { formatDate } from '@/lib/date'
import type { ViewType } from '@/types'
import { CREDIT_PRICING, formatInr, packTotals } from '../../../supabase/functions/_shared/plans.ts'

export interface UpgradeProps {
  onNavigate: (view: ViewType) => void
  /** The signed-in user's team role. Only 'owner' can buy. */
  teamRole?: string
  blockedFeature?: string
}

type CheckoutFailure = { text: string; canRetry: boolean }

/** HTTP status of a failed edge function call, or null when there is none. */
function failureStatus(error: unknown): number | null {
  const status = (error as { context?: { status?: unknown } } | null | undefined)?.context?.status
  return typeof status === 'number' ? status : null
}

const { cost, free, packCredits, maxPacks, expiryMonths } = CREDIT_PRICING

const rupees = (paise: number) => formatInr(paise / 100)

/** What a credit-priced action costs in rupees with GST, from the price file. */
const inrForCredits = (credits: number) => rupees(packTotals(1).totalPaise * credits / packCredits)

const sectionStyle = {
  boxSizing: 'border-box',
  padding: ds.spacing.lg,
  backgroundColor: ds.colors.surface,
  color: ds.colors.text,
  border: `1px solid ${ds.colors.divider}`,
  borderRadius: ds.radius.base,
  display: 'flex',
  flexDirection: 'column',
  gap: ds.spacing.md,
} as const

const headingStyle = { margin: 0, fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.strong } as const
const mutedStyle = { margin: 0, fontSize: ds.fontSize.body, color: ds.colors.textMuted } as const

/** Credits already used from the free lot for a bucket, or undefined when there is no such lot. */
function freeUsed(lots: CreditLot[], bucket: 'shipment' | 'ai', perUse: number): number | undefined {
  const lot = lots.find(l => l.source === 'free' && l.usable_for === bucket)
  return lot ? Math.round((lot.granted - lot.remaining) / perUse) : undefined
}

export function Upgrade({ onNavigate, teamRole, blockedFeature }: UpgradeProps) {
  // Same expression as App.tsx. While it is off every screen is open and nothing
  // is sold, so this page makes no call and has no buy button.
  const paywallEnforced = import.meta.env.VITE_ENFORCE_PAYWALL === 'true'
  const credits = useCredits(paywallEnforced)
  const [packsText, setPacksText] = useState('1')
  const [gstin, setGstin] = useState('')
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<CheckoutFailure | null>(null)

  const packs = Number(packsText)
  const packsValid = Number.isInteger(packs) && packs >= 1 && packs <= maxPacks
  const isOwner = teamRole === 'owner'
  const summary = credits.data

  const handleBuy = async () => {
    if (!packsValid) return
    setLoading(true)
    setFailure(null)
    try {
      const { supabase } = await import('@/lib/supabase')
      const callbackUrl = `${window.location.origin}/?payment=success`
      // The server prices the purchase; the client sends only how many packs.
      const { data, error } = await supabase.functions.invoke('razorpay-create-link', {
        body: { packs, buyerGstin: gstin.trim(), callbackUrl },
      })
      if (error || !data?.payment_link_url) {
        console.error('Checkout failed:', error ? await functionErrorDetail(error) : 'no payment link returned')
        const notSetUp = failureStatus(error) === 503
        setFailure({
          text: notSetUp ? 'Payments are not set up yet.' : "Couldn't start the payment.",
          canRetry: !notSetUp,
        })
        setLoading(false)
        return
      }
      window.location.href = data.payment_link_url
    } catch (err) {
      console.error('Checkout failed:', err)
      setFailure({ text: "Couldn't start the payment.", canRetry: true })
      setLoading(false)
    }
  }

  const subtitle = paywallEnforced
    ? 'Prepaid credits for new shipments and AI checks.'
    : 'Credits are not on sale yet. Every screen is open for now.'

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES.upgrade} subtitle={subtitle} />

      {blockedFeature && <Banner kind="warn" text={`${blockedFeature} needs credits.`} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: ds.spacing.md }}>
        <section aria-label="Price list" style={sectionStyle}>
          <h2 style={headingStyle}>What things cost</h2>
          <ul style={{ margin: 0, paddingLeft: ds.spacing.lg, display: 'flex', flexDirection: 'column', gap: ds.spacing.sm, fontSize: ds.fontSize.body }}>
            <li>A new shipment: {cost.shipment} credits ({inrForCredits(cost.shipment)} with GST)</li>
            <li>An AI check: {cost.ai_check} credit ({inrForCredits(cost.ai_check)} with GST)</li>
            <li>A contract review: {cost.contract_review} credits ({inrForCredits(cost.contract_review)} with GST)</li>
            <li>{packCredits} credits cost {rupees(packTotals(1).totalPaise)} with GST</li>
            <li>Your first {free.shipments} shipment and {free.aiChecks} AI checks are free</li>
          </ul>
          <p style={mutedStyle}>Shipping bills dated before you signed up import free, once each.</p>
          <p style={mutedStyle}>A shipment your CA adds for you costs your CA {cost.shipment} credits.</p>
          <p style={mutedStyle}>
            Your free shipment and {free.aiChecks} free AI checks need a valid IEC or GSTIN in Settings. One free grant per PAN.
          </p>
        </section>

        {paywallEnforced && (
          <section aria-label="Your credits" style={sectionStyle}>
            <h2 style={headingStyle}>Your credits</h2>
            {credits.loading && <p style={mutedStyle}>Loading your credits…</p>}
            {credits.error && (
              <Banner kind="error" text="Couldn't load your credits." onRetry={credits.refresh} />
            )}
            {summary && (
              <>
                <p style={{ margin: 0, fontFamily: ds.fontFamily.num, fontSize: ds.fontSize.display, fontWeight: ds.fontWeight.strong }}>
                  {summary.balance} credits
                </p>
                {summary.held > 0 && <p style={mutedStyle}>{summary.held} credits held by checks in progress</p>}
                <UsageMeter
                  label="Free shipment"
                  used={freeUsed(summary.lots, 'shipment', cost.shipment)}
                  limit={free.shipments}
                  unit={{ one: 'shipment', other: 'shipments' }}
                />
                <UsageMeter
                  label="Free AI checks"
                  used={freeUsed(summary.lots, 'ai', cost.ai_check)}
                  limit={free.aiChecks}
                  unit={{ one: 'check', other: 'checks' }}
                />
                {summary.next_expiry_at && (
                  <p style={mutedStyle}>
                    {summary.next_expiry_credits} credits expire on {formatDate(summary.next_expiry_at)}
                  </p>
                )}
              </>
            )}
          </section>
        )}
      </div>

      {paywallEnforced && (
        <section aria-label="Buy credits" style={{ ...sectionStyle, marginTop: ds.spacing.md }}>
          <h2 style={headingStyle}>Buy credits</h2>
          {failure && (
            <Banner kind="error" text={failure.text} onRetry={failure.canRetry ? handleBuy : undefined} />
          )}
          <TextField
            id="buy-packs"
            label={`Packs of ${packCredits} credits`}
            type="number"
            min={1}
            max={maxPacks}
            step={1}
            value={packsText}
            onChange={e => setPacksText(e.target.value)}
            error={packsValid ? undefined : `Choose a whole number from 1 to ${maxPacks}.`}
            hint={packsValid ? `Total with GST: ${rupees(packTotals(packs).totalPaise)}` : undefined}
            disabled={!isOwner}
          />
          <TextField
            id="buy-gstin"
            label="GSTIN (optional)"
            value={gstin}
            onChange={e => setGstin(e.target.value)}
            hint="Add it if you want it on the tax invoice."
            disabled={!isOwner}
          />
          <div>
            <Button
              variant="primary"
              loading={loading}
              disabled={!isOwner || !packsValid}
              onClick={handleBuy}
            >
              {loading ? 'Opening payment…' : `Buy ${packsValid ? packs * packCredits : packCredits} credits`}
            </Button>
          </div>
          {!isOwner && <p style={mutedStyle}>Only the account owner can buy credits</p>}
          <p style={mutedStyle}>Credits expire {expiryMonths} months after purchase. No refunds.</p>
          <p style={mutedStyle}>Secure payment via Razorpay · GST invoice provided</p>

          {summary?.orders && summary.orders.length > 0 && (
            <>
              <h3 style={headingStyle}>Purchase history</h3>
              <ul style={{ margin: 0, paddingLeft: ds.spacing.lg, display: 'flex', flexDirection: 'column', gap: ds.spacing.xs, fontSize: ds.fontSize.body }}>
                {summary.orders.map(o => (
                  <li key={o.razorpay_payment_id ?? o.paid_at}>
                    {formatDate(o.paid_at)}: {o.packs} {o.packs === 1 ? 'pack' : 'packs'}, {o.credits} credits, {rupees(o.amount_paise)} with GST
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <div style={{ marginTop: ds.spacing.md }}>
        <Button variant="ghost" onClick={() => onNavigate('dashboard')}>Go back to dashboard</Button>
      </div>
    </PageShell>
  )
}
