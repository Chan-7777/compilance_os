// Shared rate limiting helper for expensive edge functions
// Uses the rate_limits table — 1 row per (user, function, day)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const DAILY_LIMITS: Record<string, number> = {
  'climatiq-emissions': 50,
  'document-ocr':       20,
  'label-vision':       30,
  'hs-lookup':         200,
  'sanctions-check':   200,
  'compliance-ai':      20,
  'hs-checklist':       20,
}

export async function checkRateLimit(
  userId: string,
  fnName: string
): Promise<{ allowed: boolean; limit: number }> {
  const limit = DAILY_LIMITS[fnName] ?? 100

  const serviceClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  )

  const { data, error } = await serviceClient.rpc('rate_limit_hit', {
    p_user: userId, p_key: fnName, p_limit: limit,
  })
  // A broken counter must not open an unlimited tap on a paid provider.
  if (error) throw new Error(`rate limit check failed: ${error.message}`)

  return { allowed: data === true, limit }
}

export function rateLimitResponse(limit: number) {
  return new Response(
    JSON.stringify({
      error: `Daily limit of ${limit} requests reached. Resets at midnight UTC.`,
      code: 'RATE_LIMIT_EXCEEDED',
    }),
    // CORS headers so the browser can read why it was refused.
    { status: 429, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
  )
}
