// ============================================================================
// Table grants against a real database (Run 9, migration 20261006000001).
// Every write the app makes still works for a signed-in user; the writes no
// policy permits are refused by privilege ("permission denied"), not only by
// RLS. Runs only against a LOCAL Supabase stack (`npm run test:integration`).
// ============================================================================

import { describe, it, expect, beforeAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const URL_ = process.env.LOCAL_SUPABASE_URL ?? ''
const ANON = process.env.LOCAL_SUPABASE_ANON_KEY ?? ''

if (!URL_ || !ANON) {
  throw new Error('Set LOCAL_SUPABASE_URL and LOCAL_SUPABASE_ANON_KEY to a local stack (supabase status) to run these tests.')
}
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(URL_)) {
  throw new Error(`Refusing to run database tests against ${URL_}: local stack only.`)
}

const client = () => createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false, storageKey: randomUUID() } })

let db: SupabaseClient
let companyId: string

beforeAll(async () => {
  db = client()
  const { error } = await db.auth.signUp({ email: `grants-${randomUUID()}@example.test`, password: 'local-test-only-9x!' })
  if (error) throw error
  const { data, error: e2 } = await db.from('user_profiles').select('company_id').single()
  if (e2) throw e2
  companyId = data.company_id as string
})

async function ok<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T> | undefined> {
  const { data, error } = await p
  if (error) throw new Error(error.message)
  return data ?? undefined
}

/** Like ok(), for writes with .select(): the rows must come back. */
async function rows<T>(p: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const data = await ok(p)
  if (!data) throw new Error('expected rows back, got none')
  return data
}

/** Refused by a missing table privilege, not by RLS or a constraint. */
async function denied(p: PromiseLike<{ error: { code?: string; message: string } | null }>) {
  const { error } = await p
  expect(error?.code).toBe('42501')
  expect(error?.message).toMatch(/permission denied/)
}

const today = '2026-10-06'

describe('signed-in app writes still work', () => {
  it('shipments insert / update / delete', async () => {
    const [s] = await rows(db.from('shipments').insert({ company_id: companyId, name: 'grants', product: 'steel', country: 'EU', date: today }).select('id'))
    const upd = await rows(db.from('shipments').update({ name: 'grants 2' }).eq('id', s.id).select('id'))
    expect(upd).toHaveLength(1)
    const del = await rows(db.from('shipments').delete().eq('id', s.id).select('id'))
    expect(del).toHaveLength(1)
  })

  it('user_settings and checklist_progress upserts', async () => {
    await ok(db.from('user_settings').upsert({ company_id: companyId, selected_product: 'steel', selected_countries: ['EU'] }, { onConflict: 'company_id' }))
    await ok(db.from('user_settings').upsert({ company_id: companyId, selected_product: 'textiles', selected_countries: ['UK'] }, { onConflict: 'company_id' }))
    const [s] = await rows(db.from('shipments').insert({ company_id: companyId, name: 'cl', product: 'steel', country: 'EU', date: today }).select('id'))
    const row = { company_id: companyId, shipment_id: s.id, country_code: 'EU', product: 'steel', checked_items: { 1: true } }
    await ok(db.from('checklist_progress').upsert(row, { onConflict: 'company_id,shipment_id,country_code' }))
    await ok(db.from('checklist_progress').upsert({ ...row, checked_items: { 1: false } }, { onConflict: 'company_id,shipment_id,country_code' }))
  })

  // FIX-24: shipment_id is nullable and the constraint is NULLS NOT DISTINCT
  // (migration 20261027000001), so the app's upsert with no shipment must hit
  // the same row the second time instead of inserting a duplicate.
  it('checklist_progress upsert with a NULL shipment_id leaves exactly one row', async () => {
    const key = 'company_id,shipment_id,country_code'
    const row = { company_id: companyId, shipment_id: null, country_code: 'EU', product: 'steel', checked_items: { 'documentation:packing-list': true } }
    await ok(db.from('checklist_progress').upsert(row, { onConflict: key }))
    await ok(db.from('checklist_progress').upsert({ ...row, checked_items: { 'documentation:packing-list': false } }, { onConflict: key }))
    const found = await rows(db.from('checklist_progress').select('checked_items').eq('company_id', companyId).eq('country_code', 'EU').is('shipment_id', null))
    expect(found).toHaveLength(1)
    expect(found[0].checked_items).toEqual({ 'documentation:packing-list': false })
  })

  it('companies update (profile save)', async () => {
    const updated = await rows(db.from('companies').update({ name: 'Grants Test Pvt Ltd' }).eq('id', companyId).select('id'))
    expect(updated).toHaveLength(1)
  })

  const trackers: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
    ['aa_licenses', { license_no: 'AA1', issue_date: today, validity_date: today }, { license_no: 'AA2' }],
    ['epcg_licenses', { license_no: 'EP1', issue_date: today, validity_date: today, duty_saved: 1, export_obligation: 6 }, { license_no: 'EP2' }],
    ['brc_firc_records', { invoice_amount: 100 }, { invoice_amount: 200 }],
    ['igst_claims', { shipping_bill_no: 'SB1', shipping_bill_date: today, invoice_value: 100, igst_paid: 18 }, { igst_paid: 12 }],
  ]
  it.each(trackers)('%s insert / update / delete', async (table, row, patch) => {
    const [r] = await rows(db.from(table).insert({ ...row, company_id: companyId }).select('id'))
    expect(await rows(db.from(table).update(patch).eq('id', r.id).select('id'))).toHaveLength(1)
    expect(await rows(db.from(table).delete().eq('id', r.id).select('id'))).toHaveLength(1)
  })

  it('anon can still submit a CBAM lead (public checker)', async () => {
    await ok(client().from('cbam_leads').insert({ email: `lead-${randomUUID()}@example.test`, hs_codes: ['7304'] }))
  })
})

describe('writes no policy permits are refused by privilege', () => {
  it('reference data is read-only to signed-in users', async () => {
    await denied(db.from('fta_agreements').update({ notes: 'x' }).eq('country_code', 'EU'))
    await denied(db.from('countries').delete().neq('code', ''))
    await denied(db.from('sanctions_entries').insert({}))
  })

  it('companies cannot be created or deleted; profiles not edited; settings not deleted', async () => {
    await denied(db.from('companies').delete().eq('id', companyId))
    await denied(db.from('companies').insert({ name: 'x' }))
    await denied(db.from('user_profiles').update({ company_id: companyId }).eq('company_id', companyId))
    await denied(db.from('user_settings').delete().eq('company_id', companyId))
    await denied(db.from('audit_log').delete().eq('company_id', companyId))
  })

  it('signed-in users cannot write cbam_leads; anon cannot write user tables', async () => {
    await denied(db.from('cbam_leads').insert({ email: 'x@example.test' }))
    await denied(client().from('shipments').insert({ name: 'x' }))
    await denied(client().from('igst_claims').delete().neq('company_id', companyId))
  })
})
