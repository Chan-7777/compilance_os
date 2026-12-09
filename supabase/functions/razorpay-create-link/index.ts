// ============================================================================
// razorpay-create-link
// A Razorpay Payment Link for prepaid credit packs. Company owner only.
//
// POST { packs: 1..10, buyerGstin?: string, callbackUrl?: string }
// The amount comes from CREDIT_PRICING; the client chooses packs, never money.
// callbackUrl must be https on www/apex complianceos.co.in. Returning to it
// grants nothing: only razorpay-webhook adds credits.
// Returns { payment_link_url: string }
//
// Required Supabase secrets:
//   RAZORPAY_KEY_ID      — from Razorpay Dashboard → Settings → API Keys
//   RAZORPAY_KEY_SECRET  — same location
// ============================================================================

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { resolveCallbackUrl } from '../_shared/callback-url.ts'
import { CREDIT_PRICING, packTotals } from '../_shared/plans.ts'
import { requireUser } from '../_shared/require-user.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const user = await requireUser(req)
    if (!user) return json(401, { error: 'Unauthorized' })

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: profile, error: profileErr } = await admin
      .from('user_profiles').select('company_id, role, companies(name)').eq('id', user.id).single()
    if (profileErr) throw profileErr
    if (profile.role !== 'owner') return json(403, { error: 'Only the company owner can buy credits' })

    const { packs, buyerGstin, callbackUrl } = (await req.json().catch(() => null)) ?? {}
    let totals
    try {
      totals = packTotals(packs)
    } catch (e) {
      return json(400, { error: (e as Error).message })
    }

    let gstin: string | null = null
    if (buyerGstin !== undefined && buyerGstin !== null && buyerGstin !== '') {
      gstin = String(buyerGstin).trim().toUpperCase()
      const { data: valid, error } = await admin.rpc('gstin_valid', { p: gstin })
      if (error) throw error
      if (!valid) return json(400, { error: 'Invalid GSTIN' })
    }

    const returnTo = resolveCallbackUrl(callbackUrl)
    if (!returnTo) return json(400, { error: 'Invalid callbackUrl' })

    const keyId = Deno.env.get('RAZORPAY_KEY_ID')
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')
    if (!keyId || !keySecret) return json(503, { error: 'Payments are not set up yet' })

    // Order first: its id is the only thing of ours Razorpay gets.
    const credits = packs * CREDIT_PRICING.packCredits
    const { data: order, error: orderErr } = await admin.from('payment_orders').insert({
      company_id: profile.company_id,
      user_id: user.id,
      packs,
      credits,
      base_paise: totals.basePaise,
      gst_paise: totals.gstPaise,
      amount_paise: totals.totalPaise,
      buyer_gstin: gstin,
      test_mode: keyId.startsWith('rzp_test_'),
    }).select('id').single()
    if (orderErr) throw orderErr

    try {
      const response = await fetch('https://api.razorpay.com/v1/payment_links', {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: totals.totalPaise,
          currency: 'INR',
          accept_partial: false,
          reference_id: order.id,
          description: `ComplianceOS: ${credits} credits (incl. ${CREDIT_PRICING.gstPercent}% GST)`,
          customer: { email: user.email, name: (profile.companies as any)?.name ?? user.email },
          notify: { email: true },
          reminder_enable: false,
          expire_by: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
          callback_url: returnTo,
          callback_method: 'get',
        }),
      })
      if (!response.ok) throw new Error(`Razorpay API error ${response.status}: ${await response.text()}`)
      const link = await response.json()
      // Without the link id stored the webhook would refuse the payment, so no
      // URL is handed out unless this succeeds.
      const { error } = await admin.from('payment_orders').update({ razorpay_link_id: link.id }).eq('id', order.id)
      if (error) throw error
      return json(200, { payment_link_url: link.short_url })
    } catch (e) {
      console.error('razorpay-create-link: link failed', order.id, e)
      await admin.from('payment_orders').update({ status: 'failed' }).eq('id', order.id)
      return json(502, { error: 'Could not start the payment. Please try again.' })
    }
  } catch (err) {
    console.error('razorpay-create-link error:', err)
    return json(500, { error: 'Could not start the payment. Please try again.' })
  }
})
