import { describe, it, expect, vi } from 'vitest'
import {
  isUsableAnthropic,
  isUsableJson,
  mapCreditError,
  withCredits,
} from '../../supabase/functions/_shared/credits'

const message = (stop_reason: string, text = '{"a":1}') => ({
  stop_reason,
  content: [{ type: 'text', text }],
})

describe('isUsableAnthropic', () => {
  it('accepts a finished answer with text', () => {
    expect(isUsableAnthropic(message('end_turn'))).toBe(true)
    expect(isUsableAnthropic(message('stop_sequence'))).toBe(true)
  })
  it('refuses a truncated, refused, empty or missing answer', () => {
    expect(isUsableAnthropic(message('max_tokens'))).toBe(false)
    expect(isUsableAnthropic(message('refusal'))).toBe(false)
    expect(isUsableAnthropic(message('end_turn', ''))).toBe(false)
    expect(isUsableAnthropic({ stop_reason: 'end_turn', content: [] })).toBe(false)
    expect(isUsableAnthropic(undefined)).toBe(false)
  })
})

describe('isUsableJson', () => {
  const hasItems = (v: unknown) => ((v as { items?: unknown[] })?.items?.length ?? 0) > 0
  it('needs JSON that passes the check', () => {
    expect(isUsableJson('{"items":[1]}', hasItems)).toBe(true)
    expect(isUsableJson('{"items":[]}', hasItems)).toBe(false)
    expect(isUsableJson('{"items":', hasItems)).toBe(false)
    expect(isUsableJson('null', hasItems)).toBe(false)
  })
})

describe('mapCreditError', () => {
  it.each([
    [{ code: 'PT402' }, 402, 'NOT_ENOUGH_CREDITS'],
    [{ hint: 'NOT_ENOUGH_CREDITS' }, 402, 'NOT_ENOUGH_CREDITS'],
    [{ code: 'PT403' }, 403, 'VIEW_ONLY'],
    [{ hint: 'VIEW_ONLY' }, 403, 'VIEW_ONLY'],
    [{ code: 'PT409' }, 409, 'DUPLICATE_REQUEST'],
    [{ code: 'PT422', hint: 'IEC_OR_GSTIN_NEEDED' }, 422, 'IEC_OR_GSTIN_NEEDED'],
    [{ code: 'XX000', message: 'relation "credit_lots" does not exist' }, 500, 'CREDIT_ERROR'],
  ])('%o gives %i %s', (error, status, code) => {
    const mapped = mapCreditError(error)
    expect(mapped.status).toBe(status)
    expect(mapped.code).toBe(code)
    expect(mapped.error).not.toMatch(/relation|PT\d/)
  })
  it('says when the free credits of a PAN were already used', () => {
    expect(mapCreditError({ code: 'PT402', message: 'The free credits for this PAN were already used' }).error)
      .toBe('The free credits for this PAN were already used')
  })
})

type RpcResult = { data: unknown; error: { code?: string; hint?: string; message?: string } | null }

function fakeAdmin(results: Record<string, RpcResult> = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const lookups: unknown[] = []
  const admin = {
    from: (table: string) => ({
      select: () => ({
        eq: (column: string, value: string) => ({
          maybeSingle: async () => {
            lookups.push([table, column, value])
            return { data: { company_id: 'company-of-caller' }, error: null }
          },
        }),
      }),
    }),
    rpc: async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => {
      calls.push({ fn, args })
      return results[fn] ?? { data: fn === 'credit_hold' ? 'spend-1' : true, error: null }
    },
  }
  return { admin, calls, lookups, names: () => calls.map((c) => c.fn) }
}

const opts = { userId: 'user-1', action: 'ai_check' as const, requestKey: undefined, headers: {} }
const ok = (usable = true, status = 200) => async () => ({ response: new Response('r', { status }), usable })

describe('withCredits', () => {
  it('holds for the caller\'s own company, then captures a usable result once', async () => {
    const f = fakeAdmin()
    const res = await withCredits(f.admin, opts, ok())
    expect(res.status).toBe(200)
    expect(f.lookups).toEqual([['user_profiles', 'id', 'user-1']])
    expect(f.calls[0].args).toMatchObject({ p_company: 'company-of-caller', p_actor: 'user-1', p_action: 'ai_check' })
    expect(f.calls[0].args.p_key).toMatch(/^[0-9a-f-]{36}$/)
    expect(f.names()).toEqual(['credit_hold', 'credit_capture'])
    expect(f.calls[1].args).toEqual({ p_spend: 'spend-1' })
  })

  it('releases and rethrows when the run throws', async () => {
    const f = fakeAdmin()
    await expect(withCredits(f.admin, opts, async () => { throw new Error('provider down') }))
      .rejects.toThrow('provider down')
    expect(f.names()).toEqual(['credit_hold', 'credit_release'])
  })

  it('releases an unusable result and returns the function\'s own response', async () => {
    const f = fakeAdmin()
    const res = await withCredits(f.admin, opts, ok(false, 400))
    expect(res.status).toBe(400)
    expect(f.names()).toEqual(['credit_hold', 'credit_release'])
  })

  it('never runs when the balance is short', async () => {
    const f = fakeAdmin({ credit_hold: { data: null, error: { code: 'PT402' } } })
    const run = vi.fn(ok())
    const res = await withCredits(f.admin, { ...opts, headers: { 'Access-Control-Allow-Origin': '*' } }, run)
    expect(res.status).toBe(402)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(await res.json()).toMatchObject({ code: 'NOT_ENOUGH_CREDITS' })
    expect(run).not.toHaveBeenCalled()
    expect(f.names()).toEqual(['credit_hold'])
  })

  it('runs without capture or release when billing is off', async () => {
    const f = fakeAdmin({ credit_hold: { data: null, error: null } })
    const res = await withCredits(f.admin, opts, ok())
    expect(res.status).toBe(200)
    expect(f.names()).toEqual(['credit_hold'])
  })

  it('still returns the result when capture fails, and logs it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const f = fakeAdmin({ credit_capture: { data: null, error: { message: 'timeout' } } })
    const res = await withCredits(f.admin, opts, ok())
    expect(res.status).toBe(200)
    expect(f.names()).toEqual(['credit_hold', 'credit_capture'])
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })

  it('uses a supplied UUID request key and refuses anything else before a hold', async () => {
    const key = '3f2b8c1e-5d4a-4b7e-9a11-0c2d3e4f5a6b'
    const good = fakeAdmin()
    await withCredits(good.admin, { ...opts, requestKey: key }, ok())
    expect(good.calls[0].args.p_key).toBe(key)

    for (const bad of ['abc', 42, '']) {
      const f = fakeAdmin()
      const run = vi.fn(ok())
      const res = await withCredits(f.admin, { ...opts, requestKey: bad }, run)
      expect(res.status).toBe(400)
      expect(run).not.toHaveBeenCalled()
      expect(f.calls).toEqual([])
    }
  })
})
