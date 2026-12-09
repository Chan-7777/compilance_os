// ============================================================================
// Team roles and invites through the API (Phase 7, migration 20261208000006).
// LOCAL Supabase stack only: node scripts/local-test.mjs -- npx vitest ...
// The table-by-table rules are in scripts/sql/check_viewer_role.sql and
// check_invites.sql.
// ============================================================================

import { describe, it, expect, beforeAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const URL_ = process.env.LOCAL_SUPABASE_URL ?? ''
const ANON = process.env.LOCAL_SUPABASE_ANON_KEY ?? ''

if (!URL_ || !ANON) {
  throw new Error('Run through scripts/local-test.mjs so the local stack URL and keys are set.')
}
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(URL_)) {
  throw new Error(`Refusing to run database tests against ${URL_}: local stack only.`)
}

async function signUp() {
  const db = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false, storageKey: randomUUID() } })
  const email = `roles-${randomUUID()}@example.test`
  const { error } = await db.auth.signUp({ email, password: 'local-test-only-9x!' })
  if (error) throw error
  const { data, error: e2 } = await db.from('user_profiles').select('id, company_id').single()
  if (e2) throw e2
  return { db, email, userId: data.id as string, companyId: data.company_id as string }
}

type User = Awaited<ReturnType<typeof signUp>>

describe('a viewer joins by invite and can only read', () => {
  let owner: User
  let member: User
  let shipmentId: string
  const shipment = { name: 'roles', product: 'steel', country: 'EU', date: '2026-12-09' }

  beforeAll(async () => {
    owner = await signUp()
    member = await signUp()
    const s = await owner.db.from('shipments').insert({ ...shipment, company_id: owner.companyId }).select('id').single()
    if (s.error) throw s.error
    shipmentId = s.data.id as string
    const invite = await owner.db.rpc('create_invite', { p_email: member.email, p_role: 'viewer' })
    if (invite.error) throw invite.error
    const joined = await member.db.rpc('accept_invite', { p_token: invite.data as string })
    if (joined.error) throw joined.error
  })

  it('reads the shared data', async () => {
    const { data } = await member.db.from('shipments').select('id')
    expect(data).toEqual([{ id: shipmentId }])
    const team = await member.db.rpc('list_team')
    expect(team.data).toHaveLength(2)
  })

  it('cannot insert', async () => {
    const { error } = await member.db.from('shipments').insert({ ...shipment, company_id: owner.companyId })
    expect(error?.code).toBe('42501')
  })

  it('cannot update or delete, and the row survives', async () => {
    expect((await member.db.from('shipments').update({ name: 'changed' }).eq('id', shipmentId).select()).data).toEqual([])
    expect((await member.db.from('shipments').delete().eq('id', shipmentId).select()).data).toEqual([])
    const { data } = await owner.db.from('shipments').select('name').eq('id', shipmentId).single()
    expect(data?.name).toBe('roles')
  })

  it('writes again once made admin, and loses access when removed', async () => {
    expect((await owner.db.rpc('set_member_role', { p_user: member.userId, p_role: 'admin' })).error).toBeNull()
    const upd = await member.db.from('shipments').update({ name: 'by admin' }).eq('id', shipmentId).select()
    expect(upd.data).toHaveLength(1)
    expect((await owner.db.rpc('remove_member', { p_user: member.userId })).error).toBeNull()
    expect((await member.db.from('shipments').select('id')).data).toEqual([])
  })

  it('refuses the team functions to a signed-out caller', async () => {
    const anon = createClient(URL_, ANON, { auth: { persistSession: false, storageKey: randomUUID() } })
    expect((await anon.rpc('list_team')).error?.code).toBe('42501')
  })
})
