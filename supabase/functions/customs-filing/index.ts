import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { buildIcegatePayload, coerceIcegateFacts } from '../_shared/icegate-payload.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// ── ICEGATE OAuth2 token (client_credentials) ────────────────────────────────
async function getICEGATEToken(clientId: string, clientSecret: string, isUAT: boolean): Promise<string> {
  const tokenUrl = isUAT
    ? 'https://apiwso2uat.icegate.gov.in/token'
    : 'https://apiwso2.icegate.gov.in/token'                 // production URL (confirm at go-live)

  const credentials = btoa(`${clientId}:${clientSecret}`)
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10_000),
  })

  if (!res.ok) throw new Error(`ICEGATE token error: ${res.status} ${await res.text()}`)
  const json = await res.json()
  return json.access_token as string
}

// ── Upload file to ICEGATE custodian filing endpoint ─────────────────────────
async function submitToICEGATE(payload: object, token: string, isUAT: boolean): Promise<{ ack: string }> {
  // Sea cargo endpoint — switch to air/ICD variants based on shipment mode
  const baseUrl = isUAT
    ? 'https://seacustodianfiling-uat.icegate.gov.in'        // UAT sea endpoint
    : 'https://seacustodianfiling.icegate.gov.in'            // production

  const jsonBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' })
  const form = new FormData()
  form.append('fileData', jsonBlob, 'SB_CACHE01.json')
  form.append('messageId', 'CACHE01')                        // SB inbound message type

  const res = await fetch(`${baseUrl}/uploadingInbound`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}` },
    body: form,
    signal: AbortSignal.timeout(15_000),
  })

  const text = await res.text()
  if (!res.ok) throw new Error(`ICEGATE submit error: ${res.status} ${text}`)
  try { return JSON.parse(text) } catch { return { ack: text } }
}

// ── Main handler ──────────────────────────────────────────────────────────────
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // ── Auth ─────────────────────────────────────────────────────────────────
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser()
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // ── Parse Payload ─────────────────────────────────────────────────────────
    const body = await req.json()
    const { shipment, facts } = body

    if (!shipment || !shipment.id) {
      return new Response(JSON.stringify({ error: 'Missing shipment data' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // ── Get Company Profile ───────────────────────────────────────────────────
    // IEC, name and GSTIN are read here, never taken from the request body.
    const { data: profile } = await supabaseClient
      .from('user_profiles')
      .select('*, companies(*)')
      .eq('id', user.id)
      .single()

    // ── Determine ICEGATE endpoint ────────────────────────────────────────────
    const icegateClientId     = Deno.env.get('ICEGATE_CLIENT_ID')
    const icegateClientSecret = Deno.env.get('ICEGATE_CLIENT_SECRET')
    const isUAT               = Deno.env.get('ICEGATE_ENV') !== 'production'
    const isLive              = !!(icegateClientId && icegateClientSecret)
    const indicator           = Deno.env.get('ICEGATE_ENV') === 'production' ? 'P' : 'T'

    // Placeholder control number so the draft has a job number. ICEGATE issues the
    // real one on submission.
    const jobNumber = Math.floor(1000000 + Math.random() * 8999999)

    // ── Build the CACHE01 draft from stored facts only ────────────────────────
    // Every fact the app does not hold is null in the payload and named in `missing`.
    // The app holds no DSC, so the signature is null and every draft is a sample.
    const { payload: cache01Payload, missing, sample } = buildIcegatePayload(
      coerceIcegateFacts(shipment, facts, {
        iec:          profile?.companies?.iec ?? null,
        exporterName: profile?.companies?.name ?? null,
        chaLicence:   Deno.env.get('CHA_LICENSE') ?? null,
        gstin:        profile?.companies?.gstin ?? null,
      }),
      { jobNumber, now: new Date(), signature: null, indicator },
    )

    // ── Submit to ICEGATE (if credentials set) ────────────────────────────────
    let icegateResponse = null
    let submissionStatus = 'payload_ready'

    // A sample (any missing fact, or no real DSC signature) is never submitted,
    // whatever the live configuration says.
    if (isLive && !sample) {
      try {
        const token = await getICEGATEToken(icegateClientId!, icegateClientSecret!, isUAT)
        icegateResponse = await submitToICEGATE(cache01Payload, token, isUAT)
        submissionStatus = 'submitted'
      } catch (e: any) {
        icegateResponse = { error: e.message }
        submissionStatus = 'submission_failed'
      }
    }

    // Only surface a shipping bill reference when ICEGATE actually accepted the
    // submission. Anything else would be a locally invented number.
    const referenceNumber =
      submissionStatus === 'submitted'
        ? `SB-${new Date().getFullYear()}-${jobNumber}`
        : null

    return new Response(
      JSON.stringify({
        status:             submissionStatus,
        reference_number:   referenceNumber,
        icegate_job_number: submissionStatus === 'submitted' ? jobNumber : null,
        draft_job_number:   jobNumber,
        live_submission:    isLive,
        icegate_response:   icegateResponse,
        payload:            cache01Payload,
        sample,
        missing,
        schema_version:     'CACHE01 v1.1 (Jan 2026)',
        note:
          submissionStatus === 'submitted'
            ? 'Submitted to ICEGATE. Await acknowledgement.'
            : submissionStatus === 'submission_failed'
            ? 'ICEGATE rejected the submission. No shipping bill reference was issued.'
            : sample
            ? 'Sample - not for filing. Facts the app does not hold are left empty and listed as missing, and there is no DSC signature. Nothing was submitted and no shipping bill reference was issued.'
            : 'ICEGATE credentials not set — draft payload generated but not submitted, and no shipping bill reference was issued. Set ICEGATE_CLIENT_ID and ICEGATE_CLIENT_SECRET in Supabase secrets to enable live submission.',
        timestamp: new Date().toISOString(),
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )

  } catch (error: any) {
    console.error('Customs filing error:', error)
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500,
    })
  }
})
