// ============================================================================
// razorpay-create-link
// Creates a Razorpay Payment Link for a ComplianceOS plan upgrade.
//
// POST { plan: 'growth'|'enterprise', callback_url?: string }
// The amount and description come from ../_shared/plans.ts (the server's list
// price); the client chooses a plan, never an amount. An unknown or missing plan
// is a 400 { error: 'Unknown plan' }.
// callback_url must be https on www/apex complianceos.co.in (else 400).
// Returns { payment_link_url: string }
//
// Required Supabase secrets:
//   RAZORPAY_KEY_ID      — from Razorpay Dashboard → Settings → API Keys
//   RAZORPAY_KEY_SECRET  — same location
// ============================================================================

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { resolveCallbackUrl } from '../_shared/callback-url.ts'
import { checkoutPlanById } from '../_shared/plans.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: { user }, error: userErr } = await supabaseClient.auth.getUser()
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: profile } = await supabaseClient
      .from('user_profiles')
      .select('company_id, companies(name)')
      .eq('id', user.id)
      .single()

    // A body that is not JSON (or is null) is a request with no plan: 400, not 500.
    const { plan, callback_url } = (await req.json().catch(() => null)) ?? {}

    const chosen = checkoutPlanById(plan)
    if (!chosen) {
      return new Response(JSON.stringify({ error: 'Unknown plan' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const callbackUrl = resolveCallbackUrl(callback_url)
    if (!callbackUrl) {
      return new Response(JSON.stringify({ error: 'Invalid callback_url' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const keyId = Deno.env.get('RAZORPAY_KEY_ID')
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')
    if (!keyId || !keySecret) {
      return new Response(JSON.stringify({ error: 'Razorpay credentials not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Supabase secrets.' }), {
        status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const credentials = btoa(`${keyId}:${keySecret}`)
    const companyName = (profile?.companies as any)?.name ?? user.email

    const body = {
      amount: chosen.amountPaise,
      currency: 'INR',
      description: chosen.description,
      customer: { email: user.email, name: companyName },
      notify: { email: true },
      reminder_enable: false,
      notes: {
        company_id: profile?.company_id ?? '',
        plan: chosen.id,
        user_id: user.id,
      },
      callback_url: callbackUrl,
      callback_method: 'get',
    }

    const response = await fetch('https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${credentials}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      const errText = await response.text()
      throw new Error(`Razorpay API error ${response.status}: ${errText}`)
    }

    const link = await response.json()

    return new Response(
      JSON.stringify({ payment_link_url: link.short_url, payment_link_id: link.id }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (err: any) {
    console.error('razorpay-create-link error:', err)
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
