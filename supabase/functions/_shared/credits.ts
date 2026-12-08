// Spends credits around one provider call: hold, run, then capture only a
// usable result and release everything else. No URL imports, so Vitest loads it.

export type CreditAction = 'ai_check' | 'contract_review'

type DbError = { code?: string; hint?: string; message?: string }
type RpcResult = { data: unknown; error: DbError | null }

// The part of the service-role client this file uses.
export type CreditAdmin = {
  // deno-lint-ignore no-explicit-any
  from: (table: string) => any // eslint-disable-line @typescript-eslint/no-explicit-any
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<RpcResult>
}

export type CreditRun = { response: Response; usable: boolean }

export function isUsableAnthropic(
  message?: { stop_reason?: string | null; content?: { type: string; text?: string }[] },
): boolean {
  if (message?.stop_reason !== 'end_turn' && message?.stop_reason !== 'stop_sequence') return false
  return !!message.content?.some((block) => block.type === 'text' && !!block.text)
}

export function isUsableJson(text: string, check: (value: unknown) => boolean): boolean {
  try {
    const value = JSON.parse(text)
    return value !== null && check(value)
  } catch {
    return false
  }
}

export function mapCreditError(error: DbError): { status: number; code: string; error: string } {
  const is = (state: string, hint: string) => error.code === state || error.hint === hint
  if (is('PT402', 'NOT_ENOUGH_CREDITS')) {
    // The database words the used-PAN case itself.
    return { status: 402, code: 'NOT_ENOUGH_CREDITS', error: error.message || 'Not enough credits' }
  }
  if (is('PT403', 'VIEW_ONLY')) {
    return { status: 403, code: 'VIEW_ONLY', error: 'You can view but not make changes' }
  }
  if (is('PT409', 'DUPLICATE_REQUEST')) {
    return { status: 409, code: 'DUPLICATE_REQUEST', error: 'This request was already made' }
  }
  if (is('PT422', 'IEC_OR_GSTIN_NEEDED')) {
    return { status: 422, code: 'IEC_OR_GSTIN_NEEDED', error: 'Add your GSTIN or IEC in Settings to use the free credits' }
  }
  return { status: 500, code: 'CREDIT_ERROR', error: 'Could not check your credits. Please try again.' }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The payer is always the company of the verified user, never anything the
// caller sent.
export async function withCredits(
  admin: CreditAdmin,
  opts: { userId: string; action: CreditAction; requestKey: unknown; headers: Record<string, string> },
  run: () => Promise<CreditRun>,
): Promise<Response> {
  const refuse = (status: number, code: string, error: string) =>
    new Response(JSON.stringify({ error, code }), {
      status, headers: { ...opts.headers, 'Content-Type': 'application/json' },
    })
  const refuseFor = (dbError: DbError) => {
    const mapped = mapCreditError(dbError)
    if (mapped.status === 500) console.error('credit error:', dbError.message)
    return refuse(mapped.status, mapped.code, mapped.error)
  }

  const key = opts.requestKey ?? crypto.randomUUID()
  if (typeof key !== 'string' || !UUID.test(key)) {
    return refuse(400, 'BAD_REQUEST_KEY', 'requestKey must be a UUID')
  }

  const profile = await admin.from('user_profiles').select('company_id').eq('id', opts.userId).maybeSingle()
  if (profile.error) return refuseFor(profile.error)

  const hold = await admin.rpc('credit_hold', {
    p_company: profile.data?.company_id ?? null,
    p_actor: opts.userId,
    p_action: opts.action,
    p_key: key,
  })
  if (hold.error) return refuseFor(hold.error)
  const spend = hold.data // null while billing is off

  // A failure here leaves the hold, which is released as stale later, so the
  // user is not charged.
  const settle = async (fn: 'credit_capture' | 'credit_release') => {
    if (!spend) return
    try {
      const { error } = await admin.rpc(fn, { p_spend: spend })
      if (error) console.error(`${fn} failed for ${spend}:`, error.message)
    } catch (e) {
      console.error(`${fn} failed for ${spend}:`, e)
    }
  }

  let result: CreditRun
  try {
    result = await run()
  } catch (e) {
    await settle('credit_release')
    throw e
  }
  await settle(result.usable ? 'credit_capture' : 'credit_release')
  return result.response
}
