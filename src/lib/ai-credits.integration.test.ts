// ============================================================================
// The six metered AI functions, served locally with invalid provider keys, so a
// call that passes every check still fails at the provider and costs nothing.
//   node scripts/local-test.mjs --functions -- npx vitest run --config vitest.integration.config.ts <this file>
// ============================================================================

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const URL_ = process.env.LOCAL_SUPABASE_URL ?? ''
const ANON = process.env.LOCAL_SUPABASE_ANON_KEY ?? ''

if (process.env.LOCAL_FUNCTIONS !== '1' || !URL_ || !ANON) {
  throw new Error('Needs LOCAL_FUNCTIONS=1: run through `node scripts/local-test.mjs --functions -- ...`.')
}
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(URL_)) {
  throw new Error(`Refusing to run against ${URL_}: local stack only.`)
}

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

function sql(query: string): string {
  return execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_complianceos', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAc', query],
    { encoding: 'utf8' },
  ).trim()
}

async function signUp() {
  const db = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false, storageKey: randomUUID() } })
  const { data, error } = await db.auth.signUp({ email: `ai-${randomUUID()}@example.test`, password: 'local-test-only-9x!' })
  if (error) throw error
  const { data: profile, error: e2 } = await db.from('user_profiles').select('id, company_id').single()
  if (e2) throw e2
  await db.rpc('credit_summary')
  sql(`delete from public.credit_lots where company_id = '${profile.company_id}' and source = 'free'`)
  return { token: data.session!.access_token, userId: profile.id as string, companyId: profile.company_id as string }
}
type User = Awaited<ReturnType<typeof signUp>>

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const FUNCTIONS: [name: string, cost: number, body: Record<string, unknown>][] = [
  ['document-review', 1, { documents: [{ name: 'a.png', base64: PNG, type: 'invoice' }] }],
  ['contract-review', 3, { contractText: 'Sale of goods.', contractType: 'sale_contract', partyPosition: 'exporter' }],
  ['hs-mismatch-check', 1, { hsCode: '7208', productDescription: 'steel coil' }],
  ['document-ocr', 1, { fileBase64: PNG, filename: 'a.png' }],
  ['label-vision', 1, { imageBase64: PNG, rules: [{ id: 'r1', rule: 'name', guidance: '' }], country: 'EU', product: 'steel' }],
  ['hs-checklist', 1, { hsCode: '0904', productName: 'chilli', countries: ['EU'] }],
]

async function call(name: string, body: unknown, token?: string) {
  const res = await fetch(`${URL_.replace(/\/$/, '')}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

const setBilling = (on: boolean) => sql(`update public.billing_settings set enforced = ${on}`)
const grant = (u: User, credits: number) =>
  sql(`insert into public.credit_lots (company_id, source, granted, remaining) values ('${u.companyId}', 'purchase', ${credits}, ${credits})`)
const balance = (u: User) => sql(`select coalesce(sum(remaining), 0) from public.credit_lots where company_id = '${u.companyId}'`)
const spends = (u: User) =>
  sql(`select coalesce(string_agg(action || ':' || credits || ':' || status, ',' order by created_at), '') from public.credit_spends where company_id = '${u.companyId}'`)

describe('free functions (D-19)', () => {
  const FREE: [string, Record<string, unknown>][] = [
    ['compliance-ai', { item: 'RCMC' }],
    ['hs-lookup', { query: 'guntur mirchi' }],
    ['sanctions-check', { name: 'Acme Trading' }],
    ['whatsapp-alert', { to: '+910000000000', message: 'test' }],
  ]

  it.each(FREE)('%s refuses a caller who is not signed in', async (name, body) => {
    expect((await call(name, body)).status).toBe(401)
    expect((await call(name, body, ANON)).status).toBe(401)
  })

  it('refuses the 21st explanation of the day', async () => {
    const u = await signUp()
    sql(`insert into public.rate_limits (user_id, fn_name, window_date, count) values ('${u.userId}', 'compliance-ai', current_date, 20)`)
    const res = await call('compliance-ai', { item: 'RCMC' }, u.token)
    expect(res.status).toBe(429)
    expect(res.body.code).toBe('RATE_LIMIT_EXCEEDED')
  })

  it('counts every call', async () => {
    const u = await signUp()
    await call('sanctions-check', { name: 'Acme Trading' }, u.token)
    await call('sanctions-check', { name: 'Acme Trading' }, u.token)
    expect(sql(`select count from public.rate_limits where user_id = '${u.userId}' and fn_name = 'sanctions-check'`)).toBe('2')
  })

  it("whatsapp-alert uses the caller's company, not the one in the body", async () => {
    const mine = await signUp()
    const other = await signUp()
    const log = (u: User, key: string) =>
      sql(`insert into public.whatsapp_alert_log (company_id, alert_key, phone_to) values ('${u.companyId}', '${key}', '+910000000000')`)
    log(other, 'theirs')
    log(mine, 'ours')
    const send = (alertKey: string) =>
      call('whatsapp-alert', { to: '+910000000000', message: 'test', alertKey, companyId: other.companyId }, mine.token)
    // No WhatsApp secrets locally, so an unsent alert is simulated.
    expect((await send('theirs')).body).toMatchObject({ simulated: true })
    expect((await send('ours')).body).toMatchObject({ skipped: true })
  })
})

describe('metered AI functions', () => {
  let broke: User, funded: User, viewer: User

  beforeAll(async () => {
    broke = await signUp()
    funded = await signUp()
    viewer = await signUp()
    grant(funded, 3)
    grant(viewer, 3)
    sql(`update public.user_profiles set role = 'viewer' where id = '${viewer.userId}'`)
    setBilling(true)
  })
  afterAll(() => { setBilling(false) })

  it.each(FUNCTIONS)('%s refuses a caller who is not signed in', async (name, _cost, body) => {
    expect((await call(name, body)).status).toBe(401)
    // The anon key is a valid JWT but not a user.
    expect((await call(name, body, ANON)).status).toBe(401)
  })

  it.each(FUNCTIONS)('%s refuses a short balance before the provider', async (name, _cost, body) => {
    const res = await call(name, body, broke.token)
    expect(res.status).toBe(402)
    expect(res.body.code).toBe('NOT_ENOUGH_CREDITS')
    expect(spends(broke)).toBe('')
  })

  it.each(FUNCTIONS)('%s gives the credits back when the provider fails', async (name, cost, body) => {
    const key = randomUUID()
    const res = await call(name, { ...body, requestKey: key }, funded.token)
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.body.code).toBeUndefined()
    const action = cost === 3 ? 'contract_review' : 'ai_check'
    expect(sql(`select action || ':' || credits || ':' || status from public.credit_spends where idempotency_key = '${key}'`))
      .toBe(`${action}:${cost}:released`)
    expect(balance(funded)).toBe('3')
  })

  it.each(FUNCTIONS)('%s refuses a viewer', async (name, _cost, body) => {
    const res = await call(name, body, viewer.token)
    expect(res.status).toBe(403)
    expect(res.body.code).toBe('VIEW_ONLY')
    expect(spends(viewer)).toBe('')
  })

  it.each(FUNCTIONS)('%s charges nothing for an invalid body', async (name) => {
    const before = spends(funded)
    expect((await call(name, {}, funded.token)).status).toBe(name === 'hs-checklist' ? 200 : 400)
    expect(spends(funded)).toBe(before)
  })

  it.each(FUNCTIONS)('%s with billing off spends nothing and still refuses', async (name, _cost, body) => {
    setBilling(false)
    const before = spends(broke)
    expect((await call(name, body, broke.token)).body.code).toBeUndefined()
    expect(spends(broke)).toBe(before)
    expect((await call(name, body)).status).toBe(401)
    expect((await call(name, body, viewer.token)).status).toBe(403)
  })
})
