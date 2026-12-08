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

describe('data entry (migration 20261207000002)', () => {
  let firm: User
  let owner: User
  let link: string
  let claimId: string
  let shipmentId: string
  const setRodtep = () => firm.db.rpc('ca_set_rodtep_claim', { p_shipment: shipmentId, p_status: 'filed', p_note: 'by CA' })

  beforeAll(async () => {
    firm = await signUp()
    owner = await signUp()
    const company_id = owner.companyId
    const ship = await ok(owner.db.from('shipments')
      .insert({ company_id, name: 'ca-write', product: 'steel', country: 'EU', date: today, shipping_bill_no: 'SB9' })
      .select('id').single()) as { id: string }
    shipmentId = ship.id
    const claim = await ok(owner.db.from('igst_claims')
      .insert({ company_id, shipping_bill_no: 'SB9', shipping_bill_date: today, invoice_value: 100, igst_paid: 18 })
      .select('id').single()) as { id: string }
    claimId = claim.id
    await ok(firm.db.rpc('request_ca_link', { p_email: owner.email }))
    link = (await ok(owner.db.rpc('list_incoming_ca_links')) as Array<{ id: string }>)[0].id
    await ok(owner.db.rpc('respond_ca_link', { p_link_id: link, p_accept: true, p_scope: 2 }))
  })

  it('without the grant the RPC raises and an update changes nothing', async () => {
    expect((await setRodtep()).error?.message).toBe('No access to change this claim')
    expect(await ok(firm.db.from('igst_claims').update({ notes: 'x' }).eq('id', claimId).select('id'))).toEqual([])
  })

  it('with the grant the CA updates the claim and sets the RoDTEP status', async () => {
    await ok(owner.db.rpc('set_ca_write', { p_link_id: link, p_on: true }))
    expect(await ok(firm.db.from('igst_claims').update({ notes: 'x' }).eq('id', claimId).select('id'))).toHaveLength(1)
    expect((await setRodtep()).error).toBeNull()
    const row = await ok(owner.db.from('shipments').select('rodtep_claim_status, rodtep_claimed').eq('id', shipmentId).single())
    expect(row).toEqual({ rodtep_claim_status: 'filed', rodtep_claimed: true })
  })

  it('a CA delete returns no error and leaves the row', async () => {
    expect((await firm.db.from('igst_claims').delete().eq('id', claimId)).error).toBeNull()
    expect(await ok(owner.db.from('igst_claims').select('id').eq('id', claimId))).toHaveLength(1)
  })

  it('both sides read the change log, and neither can write it', async () => {
    const mine = await ok(owner.db.from('ca_change_log').select('table_name, op, user_id')) as Array<{ table_name: string }>
    expect(mine.map(r => r.table_name).sort()).toEqual(['igst_claims', 'shipments'])
    expect(await ok(firm.db.from('ca_change_log').select('id'))).toHaveLength(2)
    expect((await owner.db.from('ca_change_log').delete().eq('table_name', 'shipments')).error).not.toBeNull()
  })
})

describe('review and sign-off (migration 20261207000003)', () => {
  let firm: User
  let owner: User
  let claimId: string

  beforeAll(async () => {
    firm = await signUp()
    owner = await signUp()
    const claim = await ok(owner.db.from('igst_claims')
      .insert({ company_id: owner.companyId, shipping_bill_no: 'SB7', shipping_bill_date: today, invoice_value: 100, igst_paid: 18 })
      .select('id').single()) as { id: string }
    claimId = claim.id
    await ok(firm.db.rpc('request_ca_link', { p_email: owner.email }))
    const [link] = await ok(owner.db.rpc('list_incoming_ca_links')) as Array<{ id: string }>
    await ok(owner.db.rpc('respond_ca_link', { p_link_id: link.id, p_accept: true, p_scope: 2 }))
  })

  it('the CA owner signs off, and the client reads it and replies', async () => {
    await ok(firm.db.rpc('ca_sign_off', { p_item_type: 'igst', p_item_id: claimId, p_status: 'signed' }))
    expect(await ok(owner.db.from('ca_signoffs').select('status, changed_at'))).toEqual([{ status: 'signed', changed_at: null }])
    await ok(owner.db.rpc('add_item_comment', { p_item_type: 'igst', p_item_id: claimId, p_body: 'thanks', p_ca_company: firm.companyId }))
    expect(await ok(firm.db.from('ca_comments').select('body'))).toEqual([{ body: 'thanks' }])
  })

  it('a direct insert is refused', async () => {
    const { error } = await firm.db.from('ca_signoffs').insert({
      client_company_id: owner.companyId, ca_company_id: firm.companyId, item_type: 'igst',
      item_id: claimId, status: 'signed', signed_by: randomUUID(),
    })
    expect(error?.message).toMatch(/permission denied/)
  })
})
