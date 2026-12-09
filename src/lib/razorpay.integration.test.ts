// ============================================================================
// Signed fake webhooks and purchase requests through the served functions and
// the local database. No Razorpay keys are set, so nothing leaves this machine.
//   node scripts/local-test.mjs --functions -- npx vitest run --config vitest.integration.config.ts <this file>
// ============================================================================

import { describe, it, expect, vi } from 'vitest'
import { randomUUID, createHmac } from 'node:crypto'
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
    ['exec', '-i', 'supabase_db_complianceos', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qtAc', query],
    { encoding: 'utf8' },
  ).trim()
}

async function signUp() {
  const db = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false, storageKey: randomUUID() } })
  const { data, error } = await db.auth.signUp({ email: `pay-${randomUUID()}@example.test`, password: 'local-test-only-9x!' })
  if (error) throw error
  const { data: profile, error: e2 } = await db.from('user_profiles').select('id, company_id').single()
  if (e2) throw e2
  return { token: data.session!.access_token, userId: profile.id as string, companyId: profile.company_id as string }
}
type User = Awaited<ReturnType<typeof signUp>>

async function call(name: string, raw: string, headers: Record<string, string> = {}) {
  const res = await fetch(`${URL_.replace(/\/$/, '')}/functions/v1/${name}`, {
    method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json', ...headers }, body: raw,
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

const createLink = (body: unknown, u?: User) =>
  call('razorpay-create-link', JSON.stringify(body), u ? { Authorization: `Bearer ${u.token}` } : {})

// One pack: 50 credits, Rs 10,500 plus 18% GST.
function seedOrder(u: User) {
  const link = `plink_${randomUUID().slice(0, 14)}`
  const id = sql(`insert into public.payment_orders
    (company_id, user_id, packs, credits, base_paise, gst_paise, amount_paise, test_mode, razorpay_link_id)
    values ('${u.companyId}', '${u.userId}', 1, 50, 1050000, 189000, 1239000, true, '${link}') returning id`)
  return { id, link }
}

// No Authorization header: Razorpay has no Supabase login.
function paid(order: { id: string; link: string }, amount = 1239000, signWith = 'test-webhook-secret') {
  const raw = JSON.stringify({
    event: 'payment_link.paid',
    payload: {
      payment_link: { entity: { id: order.link, reference_id: order.id, amount, amount_paid: amount } },
      payment: { entity: { id: `pay_${order.id.slice(0, 14)}`, status: 'captured', currency: 'INR', amount } },
    },
  })
  const signature = createHmac('sha256', signWith).update(raw).digest('hex')
  return call('razorpay-webhook', raw, { 'x-razorpay-signature': signature, 'x-razorpay-event-id': randomUUID() })
}

const lots = (u: User) => sql(`select coalesce(string_agg(remaining::text, ','), '') from public.credit_lots
  where company_id = '${u.companyId}' and source = 'purchase'
    and expires_at between now() + interval '12 months' - interval '5 minutes' and now() + interval '12 months'`)
const orderStatus = (id: string) => sql(`select status from public.payment_orders where id = '${id}'`)
const unlocked = (u: User) => sql(`select count(*) from public.credit_accounts
  where company_id = '${u.companyId}' and recovery_unlocked_at is not null`)

describe('razorpay-webhook', () => {
  it('adds one lot for a paid order, once, however often it is delivered', async () => {
    const u = await signUp()
    const order = seedOrder(u)
    expect((await paid(order)).status).toBe(200)
    expect(lots(u)).toBe('50')
    expect(unlocked(u)).toBe('1')
    expect((await paid(order)).status).toBe(200)
    expect(lots(u)).toBe('50')
  })

  it('adds one lot when two identical deliveries arrive together', async () => {
    const u = await signUp()
    const order = seedOrder(u)
    const both = await Promise.all([paid(order), paid(order)])
    expect(both.map(r => r.status)).toEqual([200, 200])
    expect(lots(u)).toBe('50')
  })

  it('refuses a bad signature', async () => {
    const u = await signUp()
    const order = seedOrder(u)
    expect((await paid(order, 1239000, 'wrong-secret')).status).toBe(401)
    expect(lots(u)).toBe('')
    expect(orderStatus(order.id)).toBe('created')
  })

  it('marks a wrong amount and adds nothing', async () => {
    const u = await signUp()
    const order = seedOrder(u)
    expect((await paid(order, 100)).status).toBe(200)
    expect(orderStatus(order.id)).toBe('mismatch')
    expect(lots(u)).toBe('')
    expect(unlocked(u)).toBe('0')
  })

  it('answers 200 to a reference it does not know', async () => {
    expect((await paid({ id: randomUUID(), link: 'plink_none' })).status).toBe(200)
    expect((await paid({ id: 'not-a-uuid', link: 'plink_none' })).status).toBe(200)
  })
})

describe('razorpay-create-link', () => {
  const orders = (u: User) => sql(`select count(*) from public.payment_orders where company_id = '${u.companyId}'`)

  it('refuses a caller who is not signed in', async () => {
    expect((await createLink({ packs: 1 })).status).toBe(401)
    expect((await call('razorpay-create-link', '{"packs":1}', { Authorization: `Bearer ${ANON}` })).status).toBe(401)
  })

  it.each(['admin', 'viewer'])('refuses a %s', async role => {
    const u = await signUp()
    sql(`update public.user_profiles set role = '${role}' where id = '${u.userId}'`)
    expect((await createLink({ packs: 1 }, u)).status).toBe(403)
    expect(orders(u)).toBe('0')
  })

  it('refuses bad input', async () => {
    const u = await signUp()
    for (const body of [{ packs: 0 }, { packs: 11 }, { packs: 1.5 }, { packs: '1' }, {}, null,
      { packs: 1, buyerGstin: '27AAECM4512R1ZA' }, { packs: 1, callbackUrl: 'https://evil.example/' }]) {
      expect((await createLink(body, u)).status, JSON.stringify(body)).toBe(400)
    }
    expect(orders(u)).toBe('0')
  })

  it('says payments are not set up when there are no keys, and writes no order', async () => {
    const u = await signUp()
    const res = await createLink({ packs: 1, buyerGstin: '27AAECM4512R1Z2' }, u)
    expect(res).toEqual({ status: 503, body: { error: 'Payments are not set up yet' } })
    expect(orders(u)).toBe('0')
  })
})
