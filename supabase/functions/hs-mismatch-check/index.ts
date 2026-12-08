import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import Anthropic from "npm:@anthropic-ai/sdk@latest"
import { checkRateLimit, rateLimitResponse } from '../_shared/rate-limit.ts'
import { isUsableAnthropic, withCredits } from '../_shared/credits.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const SYSTEM_PROMPT = `You are a senior CESTAT (Customs, Excise, Service Tax Appellate Tribunal) classification expert specialising in Indian export compliance under the Customs Act 1962 and the Harmonized System of Nomenclature (HSN).

Your task: determine whether a declared HS code accurately describes the product. You must flag misdeclaration, misclassification, and potential Customs investigation triggers.

Common misdeclaration patterns you must catch:
- Declaring processed goods as raw materials to claim higher RoDTEP or drawback
- Using a lower-duty chapter code for a higher-duty product (e.g., coding steel articles as scrap)
- Splitting shipments across HS codes to avoid scrutiny thresholds
- Incorrect chapter headings for dual-use items (e.g., chemicals that could be pharma vs industrial)
- Textile articles misdeclared to avoid quota or anti-dumping duties
- Electronics classified as components instead of finished goods`

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    mismatch: { type: 'boolean' },
    risk: { type: 'string', enum: ['high', 'medium', 'low', 'clear'] },
    confidence: { type: 'integer', description: '0-100' },
    currentCode: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Declared code, formatted XXXX.XX' },
        description: { type: 'string', description: 'Official HSN description for the declared code' },
      },
      required: ['code', 'description'],
      additionalProperties: false,
    },
    suggestedCodes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Formatted XXXX.XX' },
          description: { type: 'string', description: 'Official HSN description' },
          reason: { type: 'string', description: 'Why this is a better fit' },
          confidence: { type: 'integer', description: '0-100' },
        },
        required: ['code', 'description', 'reason', 'confidence'],
        additionalProperties: false,
      },
    },
    findings: { type: 'array', items: { type: 'string' } },
    penaltyRisk: { type: 'string', description: 'Potential penalty under Section 111/112/114AA of the Customs Act if misdeclaration is confirmed' },
    summary: { type: 'string', description: 'One-sentence plain-language summary of the verdict' },
  },
  required: ['mismatch', 'risk', 'confidence', 'currentCode', 'suggestedCodes', 'findings', 'penaltyRisk', 'summary'],
  additionalProperties: false,
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const anonClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    )
    const { data: { user } } = await anonClient.auth.getUser()
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const rl = await checkRateLimit(user.id, 'hs-mismatch-check')
    if (!rl.allowed) return rateLimitResponse(rl.limit)

    const {
      hsCode,
      productDescription,
      product,
      invoiceValue,
      destinationCountry,
      quantity,
      unit,
      requestKey,
    } = await req.json()

    if (!hsCode || !productDescription) {
      throw new Error('Missing required fields: hsCode, productDescription')
    }

    const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY not configured')

    const client = new Anthropic({ apiKey: anthropicKey })

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )
    return await withCredits(admin, { userId: user.id, action: 'ai_check', requestKey, headers: corsHeaders }, async () => {
      const userMessage = [
        `Declared HS Code: ${hsCode}`,
        `Product Description: ${productDescription}`,
        product     ? `Product Category: ${product}` : null,
        invoiceValue ? `Invoice Value: USD ${invoiceValue}` : null,
        destinationCountry ? `Destination: ${destinationCountry}` : null,
        quantity && unit ? `Quantity: ${quantity} ${unit}` : null,
      ].filter(Boolean).join('\n')

      const response = await client.messages.create({
        model: 'claude-opus-4-8',
        max_tokens: 16000,
        thinking: { type: 'adaptive' },
        output_config: { format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userMessage }],
      })
      console.log('hs-mismatch-check usage:', JSON.stringify(response.usage))

      if (!isUsableAnthropic(response)) {
        throw new Error(`Claude stopped early (${response.stop_reason})`)
      }
      const textBlock = response.content.find((b) => b.type === 'text')
      if (!textBlock || textBlock.type !== 'text') {
        throw new Error('No text response from Claude')
      }

      const result = JSON.parse(textBlock.text)

      return { usable: true, response: new Response(
        JSON.stringify({ success: true, data: result }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      ) }
    })

  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    )
  }
})
