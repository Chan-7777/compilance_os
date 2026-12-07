// ============================================================================
// CA scope and consent against a real database (Phase 6, migration
// 20261207000001). Two real users. LOCAL Supabase stack only.
// ============================================================================

import { describe, it, expect, beforeAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const URL_ = process.env.LOCAL_SUPABASE_URL ?? ''
const ANON = process.env.LOCAL_SUPABASE_ANON_KEY ?? ''

if (!URL_ || !ANON) {
  throw new Error('Set LOCAL_SUPABASE_URL and LOCAL_SUPABASE_ANON_KEY to a local stack (supabase status) to run these tests.')
}
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(URL_)) {
  throw new Error(`Refusing to run database tests against ${URL_}: local stack only.`)
}

async function signUp() {
  const db = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false, storageKey: randomUUID() } })
  const email = `ca-access-${randomUUID()}@example.test`
  const { error } = await db.auth.signUp({ email, password: 'local-test-only-9x!' })
  if (error) throw error
  const { data, error: e2 } = await db.from('user_profiles').select('company_id').single()
  if (e2) throw e2
  return { db, email, companyId: data.company_id as string }
}

type User = Awaited<ReturnType<typeof signUp>>
let ca: User
let cl: User
let linkId: string

async function ok(p: PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const { data, error } = await p
  if (error) throw new Error(error.message)
  return data
}

/** How many of the client's rows the CA reads. */
async function caReads(table: string): Promise<number> {
  const rows = await ok(ca.db.from(table).select('id').eq('company_id', cl.companyId))
  return (rows as unknown[]).length
}

const WIDER = ['igst_claims', 'brc_firc_records', 'aa_licenses', 'epcg_licenses', 'checklist_progress']
const today = '2026-12-07'

beforeAll(async () => {
  ca = await signUp()
  cl = await signUp()
  const company_id = cl.companyId
  await ok(cl.db.from('shipments').insert({ company_id, name: 'ca-access', product: 'steel', country: 'EU', date: today }))
  await ok(cl.db.from('igst_claims').insert({ company_id, shipping_bill_no: 'SB1', shipping_bill_date: today, invoice_value: 100, igst_paid: 18 }))
  await ok(ca.db.rpc('request_ca_link', { p_email: cl.email, p_label: 'Client' }))
  const incoming = await ok(cl.db.rpc('list_incoming_ca_links')) as Array<{ id: string }>
  linkId = incoming[0].id
})

describe('consent path', () => {
  it('the old two-argument accept grants the old scope only', async () => {
    await ok(cl.db.rpc('respond_ca_link', { p_link_id: linkId, p_accept: true }))
    expect(await caReads('shipments')).toBe(1)
    expect(await caReads('igst_claims')).toBe(0)
  })

  it('list_ca_links keeps the old column names', async () => {
    const [row] = await ok(ca.db.rpc('list_ca_links')) as Array<Record<string, unknown>>
    for (const k of ['id', 'client_label', 'requested_email', 'status', 'added_at', 'decided_at', 'client_company_id']) {
      expect(row).toHaveProperty(k)
    }
    expect(row.scope_version).toBe(1)
    expect(row.can_write).toBe(false)
  })

  it('the CA cannot widen its own access or switch data entry on', async () => {
    expect((await ca.db.rpc('approve_ca_scope', { p_link_id: linkId })).error?.message).toBe('No access to change')
    expect((await ca.db.rpc('set_ca_write', { p_link_id: linkId, p_on: true })).error?.message).toBe('No access to change')
    expect(await caReads('igst_claims')).toBe(0)
  })

  it('after the client approves, the CA reads the IGST claim', async () => {
    await ok(cl.db.rpc('approve_ca_scope', { p_link_id: linkId }))
    expect(await caReads('igst_claims')).toBe(1)
  })

  it('after revoke the CA reads nothing', async () => {
    await ok(cl.db.rpc('revoke_ca_link', { p_link_id: linkId }))
    for (const t of [...WIDER, 'shipments']) expect(await caReads(t)).toBe(0)
  })

  it('a company can save its account role and membership number', async () => {
    await ok(ca.db.from('companies').update({ account_role: 'ca', ca_membership_no: '123456' }).eq('id', ca.companyId))
  })
})
