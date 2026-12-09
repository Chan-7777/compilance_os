// ============================================================================
// Credit ledger against a real database (Phase 7, migrations 20261208000001 and 000002).
// LOCAL Supabase stack only: node scripts/local-test.mjs -- npx vitest ...
// ============================================================================

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { validateGstin } from './gstin'

const URL_ = process.env.LOCAL_SUPABASE_URL ?? ''
const ANON = process.env.LOCAL_SUPABASE_ANON_KEY ?? ''
const SERVICE = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY ?? ''

if (!URL_ || !ANON || !SERVICE) {
  throw new Error('Run through scripts/local-test.mjs so the local stack URL and keys are set.')
}
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(URL_)) {
  throw new Error(`Refusing to run database tests against ${URL_}: local stack only.`)
}

const client = (key: string) =>
  createClient(URL_, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: randomUUID() } })

// The credit tables refuse every client role, so the test reads and sets them
// through the database itself.
import { execFileSync } from 'node:child_process'
function sql(query: string): string {
  return execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_complianceos', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAc', query],
    { encoding: 'utf8' },
  ).trim()
}

async function signUp(email = `credits-${randomUUID()}@example.test`) {
  const db = client(ANON)
  const { error } = await db.auth.signUp({ email, password: 'local-test-only-9x!' })
  if (error) throw error
  const { data, error: e2 } = await db.from('user_profiles').select('id, company_id').single()
  if (e2) throw e2
  return { db, userId: data.id as string, companyId: data.company_id as string }
}

type User = Awaited<ReturnType<typeof signUp>>

// For the cases that count purchased credit only: take the free grant, then empty it.
async function dropFreeCredits(u: User) {
  await u.db.rpc('credit_summary')
  sql(`delete from public.credit_lots where company_id = '${u.companyId}' and source = 'free'`)
}
const setBilling = (on: boolean) => sql(`update public.billing_settings set enforced = ${on}`)
const grant = (companyId: string, credits: number) =>
  sql(`insert into public.credit_lots (company_id, source, granted, remaining) values ('${companyId}', 'purchase', ${credits}, ${credits})`)
const addShipment = (u: User) =>
  u.db.from('shipments').insert({ company_id: u.companyId, name: 'credits', product: 'steel', country: 'EU', date: '2026-12-08' })
const shipmentCount = async (u: User) =>
  (await u.db.from('shipments').select('id').eq('company_id', u.companyId)).data!.length

describe('a new shipment costs 10 credits', () => {
  let owner: User

  beforeAll(async () => {
    owner = await signUp()
    await dropFreeCredits(owner)
    setBilling(true)
    grant(owner.companyId, 10)
  })
  afterAll(() => { setBilling(false) })

  it('charges the first insert', async () => {
    const { error } = await addShipment(owner)
    expect(error).toBeNull()
    expect(sql(`select remaining from public.credit_lots where company_id = '${owner.companyId}'`)).toBe('0')
    expect(sql(`select action || ':' || credits || ':' || status from public.credit_spends where company_id = '${owner.companyId}'`))
      .toBe('shipment:10:captured')
  })

  it('refuses the next one with 402 / PT402 and adds no row', async () => {
    const res = await addShipment(owner)
    expect(res.status).toBe(402)
    expect(res.error?.code).toBe('PT402')
    expect(res.error?.hint).toBe('NOT_ENOUGH_CREDITS')
    expect(await shipmentCount(owner)).toBe(1)
  })

  it('charges nothing with billing off', async () => {
    setBilling(false)
    const { error } = await addShipment(owner)
    expect(error).toBeNull()
    expect(sql(`select count(*) from public.credit_spends where company_id = '${owner.companyId}'`)).toBe('1')
    expect(await shipmentCount(owner)).toBe(2)
  })
})

describe('the ledger through the API', () => {
  let owner: User

  beforeAll(async () => {
    owner = await signUp()
    await dropFreeCredits(owner)
    setBilling(true)
  })
  afterAll(() => { setBilling(false) })

  it('ten parallel holds against credit for three succeed exactly three times', async () => {
    grant(owner.companyId, 3)
    const service = client(SERVICE)
    const results = await Promise.all(Array.from({ length: 10 }, () =>
      service.rpc('credit_hold', { p_company: owner.companyId, p_actor: owner.userId, p_action: 'ai_check', p_key: randomUUID() })))
    expect(results.filter(r => !r.error)).toHaveLength(3)
    // Refused for lack of credit, not by a constraint tripping behind a race.
    expect(results.filter(r => r.error).map(r => r.error!.code)).toEqual(Array(7).fill('PT402'))
    expect(sql(`select sum(remaining) from public.credit_lots where company_id = '${owner.companyId}'`)).toBe('0')
  })

  it('gives clients no direct access to any credit table or money function', async () => {
    for (const db of [owner.db, client(ANON)]) {
      for (const table of ['billing_settings', 'credit_accounts', 'credit_lots', 'credit_spends', 'credit_spend_lots']) {
        expect((await db.from(table).select('*')).error?.code, table).toBe('42501')
        expect((await db.from(table).delete().not('company_id', 'is', null)).error, table).not.toBeNull()
      }
      expect((await db.rpc('credit_hold', { p_company: owner.companyId, p_actor: owner.userId, p_action: 'ai_check', p_key: 'x' })).error?.code).toBe('42501')
    }
    expect((await client(ANON).rpc('credit_summary')).error).not.toBeNull()
    expect((await owner.db.rpc('credit_summary')).data).toMatchObject({ balance: 0, held: 3 })
  })
})

// ---------------------------------------------------------------------------
// 07-03: free imports, retries, the billing guard
// ---------------------------------------------------------------------------
const row = (u: User, extra: Record<string, unknown> = {}) =>
  ({ company_id: u.companyId, name: 'credits', product: 'steel', country: 'EU', date: '2099-01-01', ...extra })
const put = (u: User, extra: Record<string, unknown> = {}) =>
  u.db.from('shipments').insert(row(u, extra)).select('id, billing').single()
const spent = (u: User) =>
  Number(sql(`select coalesce(sum(credits), 0) from public.credit_spends where company_id = '${u.companyId}' and status = 'captured'`))
const signupDay = (u: User) =>
  sql(`select (created_at at time zone 'Asia/Kolkata')::date from public.companies where id = '${u.companyId}'`)
const dayBefore = (d: string) => new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10)

async function buyer(credits: number) {
  const u = await signUp()
  await dropFreeCredits(u)
  if (credits) grant(u.companyId, credits)
  return u
}

describe('free imports of past shipping bills', () => {
  beforeAll(() => { setBilling(true) })
  afterAll(() => { setBilling(false) })

  it('is free only for a bill dated before sign-up, once per bill number, even after deletion', async () => {
    const u = await buyer(30)
    const C = signupDay(u)
    const past = await put(u, { shipping_bill_no: 'SB1', date: dayBefore(C) })
    expect(past.data?.billing).toBe('free_import')
    expect(spent(u)).toBe(0)
    expect((await put(u, { shipping_bill_no: 'SB2', date: C })).data?.billing).toBe('charged')
    expect((await put(u, { shipping_bill_no: '   ', date: dayBefore(C) })).data?.billing).toBe('charged')
    expect(spent(u)).toBe(20)
    await u.db.from('shipments').delete().eq('id', past.data!.id)
    expect((await put(u, { shipping_bill_no: ' s b1 ', date: dayBefore(C) })).data?.billing).toBe('charged')
    expect(spent(u)).toBe(30)
  })

  it('charges a batch all or nothing, and one bill number is free once inside a batch', async () => {
    const u = await buyer(10)
    const old = { date: '2020-01-01' }
    const batch = [
      row(u, { ...old, shipping_bill_no: 'B1' }), row(u, { ...old, shipping_bill_no: 'B2' }),
      row(u, { ...old, shipping_bill_no: 'B2' }), row(u, { shipping_bill_no: 'N1' }),
    ]
    expect((await u.db.from('shipments').insert(batch)).error?.code).toBe('PT402')
    expect(await shipmentCount(u)).toBe(0)
    expect(sql(`select count(*) from public.free_import_claims where company_id = '${u.companyId}'`)).toBe('0')
    grant(u.companyId, 10)
    expect((await u.db.from('shipments').insert(batch)).error).toBeNull()
    expect(spent(u)).toBe(20)
    expect(sql(`select count(*) from public.shipments where company_id = '${u.companyId}' and billing = 'free_import'`)).toBe('2')
  })

  it('treats a retry with the same client_request_id as already saved', async () => {
    const u = await buyer(20)
    for (const extra of [{}, { shipping_bill_no: 'R1', date: '2020-01-01' }]) {
      const client_request_id = randomUUID()
      expect((await put(u, { ...extra, client_request_id })).error).toBeNull()
      expect((await put(u, { ...extra, client_request_id })).error?.code).toBe('PT409')
    }
    expect(await shipmentCount(u)).toBe(2)
    expect(spent(u)).toBe(10)
    setBilling(false)
    const client_request_id = randomUUID()
    await put(u, { client_request_id })
    expect((await put(u, { client_request_id })).error?.code).toBe('23505')
    setBilling(true)
    expect(await shipmentCount(u)).toBe(3)
  })

  it('locks the bill number, the pre-sign-up date and the billing marker', async () => {
    const u = await buyer(10)
    const free = (await put(u, { shipping_bill_no: 'F1', date: '2020-01-01' })).data!
    const paid = (await put(u)).data!
    const patch = (id: string, v: Record<string, unknown>) => u.db.from('shipments').update(v).eq('id', id)
    for (const v of [{ shipping_bill_no: 'F2' }, { shipping_bill_no: null }, { date: signupDay(u) }]) {
      expect((await patch(free.id, v)).error?.hint, JSON.stringify(v)).toBe('FREE_IMPORT_LOCKED')
    }
    expect((await patch(free.id, { date: '2021-01-01', shipping_bill_no: 'f1' })).error).toBeNull()
    expect((await patch(paid.id, { shipping_bill_no: 'P1' })).error).toBeNull()
    expect((await patch(paid.id, { shipping_bill_no: 'P2' })).error?.hint).toBe('SB_NUMBER_LOCKED')
    for (const id of [free.id, paid.id]) {
      expect((await patch(id, { billing: 'not_billed' })).error?.hint).toBe('BILLING_LOCKED')
    }
    sql(`update public.shipments set shipping_bill_no = 'P2' where id = '${paid.id}'`)
    // D-09: with nothing left, other fields stay editable and cost nothing.
    sql(`update public.credit_lots set expires_at = now() - interval '1 day' where company_id = '${u.companyId}'`)
    expect((await patch(paid.id, { date: '2099-02-02', buyer_name: 'B', shipment_value: 5 })).error).toBeNull()
    expect(spent(u)).toBe(10)
  })

  it('does not let a user move the sign-up date the rule reads', async () => {
    const u = await buyer(0)
    const before = signupDay(u)
    await u.db.from('companies').update({ created_at: '2199-01-01' }).eq('id', u.companyId)
    expect(signupDay(u)).toBe(before)
  })

  it('refuses another company, and the service role, but not support', async () => {
    const u = await buyer(10)
    const other = await buyer(0)
    expect((await u.db.from('shipments').insert(row(other))).error?.code).toBe('PT403')
    const service = client(SERVICE)
    expect((await service.from('shipments').insert(row(u))).error?.hint).toBe('SIGNED_IN_ONLY')
    sql(`insert into public.shipments (company_id, name, product, country, date) values ('${u.companyId}', 's', 's', 'EU', '2099-01-01')`)
    setBilling(false)
    expect((await service.from('shipments').insert(row(u))).error).toBeNull()
    setBilling(true)
    expect(sql(`select string_agg(distinct billing, ',') from public.shipments where company_id = '${u.companyId}'`)).toBe('not_billed')
  })

  it('never charges for an invoice', async () => {
    const u = await buyer(0)
    sql(`update public.billing_settings set enforced = false`)
    const s = (await put(u)).data!
    setBilling(true)
    for (const shipment_id of [null, s.id]) {
      const { error } = await u.db.from('invoices').insert({
        company_id: u.companyId, shipment_id, invoice_number: randomUUID().slice(0, 12), invoice_date: '2026-12-08',
        currency: 'USD', buyer_name: 'B', buyer_country: 'DE',
      })
      expect(error).toBeNull()
    }
    expect(spent(u)).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// 07-03: the free grant
// ---------------------------------------------------------------------------
const letters = (n: number) => Array.from({ length: n }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('')
const newPan = () => `${letters(5)}${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}${letters(1)}`
const gstinFor = (pan: string) =>
  [...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c => `27${pan}1Z${c}`).find(g => validateGstin(g).valid)!
const setCompany = (u: User, v: { gstin?: string | null; iec?: string | null }) =>
  u.db.from('companies').update(v).eq('id', u.companyId)
const summary = async (u: User) => (await u.db.rpc('credit_summary')).data as {
  shipment_balance: number; ai_balance: number; recovery_unlocked: boolean
  lots: { source: string; usable_for: string; granted: number; expires_at: string | null }[]
}
const holdFor = (u: User, action: string) =>
  client(SERVICE).rpc('credit_hold', { p_company: u.companyId, p_actor: u.userId, p_action: action, p_key: randomUUID() })

describe('the free grant', () => {
  beforeAll(() => { setBilling(true) })
  afterAll(() => { setBilling(false) })

  it('gives an owner 10 shipment and 3 AI credits once', async () => {
    const u = await signUp()
    await summary(u)
    const s = await summary(u)
    expect(s.lots.map(l => `${l.source}:${l.usable_for}:${l.granted}:${l.expires_at}`).sort())
      .toEqual(['free:ai:3:null', 'free:shipment:10:null'])
  })

  it('gives nothing to a non-owner, or before the email is confirmed', async () => {
    const u = await signUp()
    sql(`update public.user_profiles set role = 'admin' where id = '${u.userId}'`)
    expect((await summary(u)).lots).toHaveLength(0)
    sql(`update public.user_profiles set role = 'owner' where id = '${u.userId}'`)
    sql(`update auth.users set email_confirmed_at = null where id = '${u.userId}'`)
    expect((await summary(u)).lots).toHaveLength(0)
    sql(`update auth.users set email_confirmed_at = now() where id = '${u.userId}'`)
    expect((await summary(u)).lots).toHaveLength(2)
  })

  it('is once per email, across delete-and-recreate and gmail aliases', async () => {
    const n = letters(10).toLowerCase()
    const first = await signUp(`${n}@gmail.com`)
    expect((await summary(first)).lots).toHaveLength(2)
    await client(SERVICE).auth.admin.deleteUser(first.userId)
    expect((await summary(await signUp(`${n}@gmail.com`))).lots).toHaveLength(0)
    expect((await summary(await signUp(`${n.slice(0, 5)}.${n.slice(5)}+x@gmail.com`))).lots).toHaveLength(0)
    expect((await summary(await signUp(`${n}@example.test`))).lots).toHaveLength(2)
  })

  it('needs a valid GSTIN or IEC before any free credit is spent', async () => {
    const u = await signUp()
    const good = gstinFor(newPan())
    await setCompany(u, { gstin: good.slice(0, 14) + (good[14] === 'A' ? 'B' : 'A') })
    expect((await put(u)).error?.hint).toBe('IEC_OR_GSTIN_NEEDED')
    expect((await holdFor(u, 'ai_check')).error?.code).toBe('PT422')
    expect(await summary(u)).toMatchObject({ shipment_balance: 10, ai_balance: 3 })
    await setCompany(u, { gstin: good })
    expect((await put(u)).data?.billing).toBe('charged')
    expect((await holdFor(u, 'contract_review')).error).toBeNull()
    expect(await summary(u)).toMatchObject({ shipment_balance: 0, ai_balance: 0, recovery_unlocked: false })
  })

  it('is once per PAN, for the shipment and the AI checks together', async () => {
    const pan = newPan()
    const first = await signUp()
    await setCompany(first, { gstin: gstinFor(pan) })
    expect((await holdFor(first, 'ai_check')).error).toBeNull()

    const second = await signUp()
    await setCompany(second, { iec: pan.toLowerCase() })
    for (const res of [await put(second), await holdFor(second, 'ai_check')]) {
      expect(res.error?.code).toBe('PT402')
      expect(res.error?.message).toMatch(/PAN/)
    }
    grant(second.companyId, 10)
    expect((await put(second)).error).toBeNull()
    expect(sql(`select string_agg(remaining::text, ',' order by granted) from public.credit_lots where company_id = '${second.companyId}' and source = 'free'`)).toBe('3,10')
    // the first company keeps its own
    expect((await put(first)).error).toBeNull()
  })
})

describe('a CA pays for a client shipment (07-07)', () => {
  it('only through the function: the direct insert is refused, the RPC returns the new id', async () => {
    setBilling(true)
    const firm = await buyer(10)
    const target = await signUp()
    sql(`insert into public.ca_relationships (ca_company_id, client_company_id, requested_email, requested_by, ca_display_name, status, scope_version, can_write, decided_at)
         values ('${firm.companyId}', '${target.companyId}', 'c@example.test', '${firm.userId}', 'Firm', 'accepted', 2, true, now())`)
    sql(`update public.user_profiles set role = 'owner' where id = '${firm.userId}'`)
    const fields = { name: 'ca-made', product: 'steel', country: 'EU', date: '2026-01-01' }

    const direct = await firm.db.from('shipments').insert({ ...fields, company_id: target.companyId })
    expect(direct.error?.code).toBe('42501')

    const made = await firm.db.rpc('ca_create_client_shipment', { p_client: target.companyId, p_request_id: randomUUID(), p_fields: fields })
    expect(made.error).toBeNull()
    expect(sql(`select company_id || ' ' || billing from public.shipments where id = '${made.data}'`)).toBe(`${target.companyId} charged`)
    setBilling(false)
  })
})
