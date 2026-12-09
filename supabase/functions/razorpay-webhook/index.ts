// ============================================================================
// razorpay-webhook
// The only path by which a payment adds credits. No Supabase JWT
// (verify_jwt = false): the signature is the proof of origin.
//
// Razorpay Dashboard → Webhooks → add this function URL.
// Subscribe to: payment_link.paid
//
// 200 for anything a retry cannot change (duplicate, mismatch, unknown), 5xx
// only for database or network trouble: Razorpay disables a webhook that keeps
// failing.
//
// Required Supabase secrets:
//   RAZORPAY_WEBHOOK_SECRET — the secret you set in Razorpay webhook settings
// ============================================================================

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { decideWebhook, verifySignature } from '../_shared/razorpay-decision.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

serve(async (req) => {
  try {
    const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')
    if (!secret) {
      console.error('RAZORPAY_WEBHOOK_SECRET not set')
      return json(500, { error: 'Webhook secret not configured' })
    }

    const raw = await req.text()
    if (!await verifySignature(raw, req.headers.get('x-razorpay-signature') ?? '', secret)) {
      console.warn('Invalid Razorpay webhook signature')
      return json(401, { error: 'Invalid signature' })
    }
    const eventId = req.headers.get('x-razorpay-event-id')

    let event
    try {
      event = JSON.parse(raw)
    } catch {
      return json(200, { received: true, action: 'ignore' })
    }

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const reference = String(event?.payload?.payment_link?.entity?.reference_id ?? '')
    let order = null
    if (UUID.test(reference)) {
      const { data, error } = await admin.from('payment_orders')
        .select('status, amount_paise, razorpay_link_id').eq('id', reference).maybeSingle()
      if (error) throw error
      order = data
    }

    const decision = decideWebhook(event, order)
    if (decision.action === 'ignore' || decision.action === 'duplicate') {
      console.log('razorpay-webhook', decision, { eventId, reference })
      return json(200, { received: true, action: decision.action })
    }

    const { data: result, error } = await admin.rpc('credit_apply_purchase', {
      p_order: reference,
      p_payment_id: decision.paymentId,
      p_link_id: decision.linkId,
      p_amount: decision.amount,
      p_currency: decision.currency,
    })
    // This payment id already paid another order: a retry cannot change that.
    if (error && error.code !== '23505') throw error
    const outcome = error ? 'payment already used' : result
    if (outcome !== 'applied' && outcome !== 'duplicate') {
      console.error('razorpay-webhook: payment needs a manual look', { outcome, eventId, reference, paymentId: decision.paymentId })
    } else {
      console.log('razorpay-webhook', { outcome, eventId, reference })
    }
    return json(200, { received: true, action: outcome })
  } catch (err) {
    console.error('razorpay-webhook error:', err)
    return json(500, { error: 'Temporary error' })
  }
})
