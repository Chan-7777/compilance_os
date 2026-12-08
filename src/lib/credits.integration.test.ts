// ============================================================================
// Credit ledger against a real database (Phase 7, migration 20261208000001).
// LOCAL Supabase stack only: node scripts/local-test.mjs -- npx vitest ...
// ============================================================================

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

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

async function signUp() {
  const db = client(ANON)
  const { error } = await db.auth.signUp({ email: `credits-${randomUUID()}@example.test`, password: 'local-test-only-9x!' })
  if (error) throw error
  const { data, error: e2 } = await db.from('user_profiles').select('id, company_id').single()
  if (e2) throw e2
  return { db, userId: data.id as string, companyId: data.company_id as string }
}

type User = Awaited<ReturnType<typeof signUp>>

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
