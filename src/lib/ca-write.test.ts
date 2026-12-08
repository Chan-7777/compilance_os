import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  result: { data: [] as unknown, error: null as unknown },
  calls: [] as unknown[][],
}))

vi.mock('@/lib/supabase', () => {
  const b: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown) => Promise.resolve(h.result).then(ok),
  }
  for (const m of ['select', 'eq', 'in', 'order']) b[m] = (...a: unknown[]) => { h.calls.push([m, ...a]); return b }
  return { supabase: { rpc: h.rpc, from: (t: string) => { h.calls.push(['from', t]); return b } } }
})

import {
  enteredByLabel, historyLines, loadCaChanges, requireWritten, setRodtepClaimAsCa, type CaChange,
} from './ca-write'

const change = (over: Partial<CaChange> = {}): CaChange => ({
  id: 'c1', row_id: 'r1', ca_display_name: 'Rao & Co', op: 'UPDATE', old: {}, new: {},
  at: '2026-12-08T10:00:00', ...over,
})

beforeEach(() => {
  h.rpc.mockReset().mockResolvedValue({ error: null })
  h.result = { data: [], error: null }
  h.calls.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('setRodtepClaimAsCa', () => {
  it('calls the database function', async () => {
    await setRodtepClaimAsCa('s1', 'rejected', 'query')
    expect(h.rpc).toHaveBeenCalledWith('ca_set_rodtep_claim', { p_shipment: 's1', p_status: 'rejected', p_note: 'query' })
  })
  it('throws a fixed sentence when refused', async () => {
    h.rpc.mockResolvedValue({ error: { message: 'No access to change this claim' } })
    await expect(setRodtepClaimAsCa('s1', 'filed')).rejects.toThrow("Couldn't save the claim status.")
    expect(console.error).toHaveBeenCalled()
  })
})

describe('requireWritten', () => {
  const refused = 'Not saved. You may not have permission.'
  it('passes a written row', () => {
    expect(() => requireWritten({ data: [{ id: 'r1' }], error: null })).not.toThrow()
  })
  it('refuses no row and no error', () => {
    expect(() => requireWritten({ data: [], error: null })).toThrow(refused)
    expect(() => requireWritten({ data: null, error: null })).toThrow(refused)
  })
  it('refuses a row-level security error with the same sentence', () => {
    expect(() => requireWritten({ data: null, error: { code: '42501' } })).toThrow(refused)
  })
  it('throws any other error as it is', () => {
    const error = { code: '23514' }
    expect(() => requireWritten({ data: null, error })).toThrow(expect.objectContaining(error))
  })
})

describe('loadCaChanges', () => {
  it('asks in chunks of 100 and groups by row, newest first', async () => {
    h.result = { data: [change({ id: 'new' }), change({ id: 'old' })], error: null }
    const ids = Array.from({ length: 101 }, (_, i) => `r${i}`)
    const out = await loadCaChanges('co', 'igst_claims', ids)
    const chunks = h.calls.filter(c => c[0] === 'in').map(c => (c[2] as string[]).length)
    expect(chunks).toEqual([100, 1])
    expect(h.calls).toContainEqual(['eq', 'client_company_id', 'co'])
    expect(h.calls).toContainEqual(['eq', 'table_name', 'igst_claims'])
    expect(h.calls).toContainEqual(['order', 'at', { ascending: false }])
    expect(out.get('r1')?.map(c => c.id)).toEqual(['new', 'old', 'new', 'old'])
  })
  it('asks nothing for no rows', async () => {
    expect((await loadCaChanges('co', 'igst_claims', [])).size).toBe(0)
    expect(h.calls).toEqual([])
  })
  it('throws a fixed sentence on a failed read', async () => {
    h.result = { data: null, error: { message: 'x' } }
    await expect(loadCaChanges('co', 'igst_claims', ['r1'])).rejects.toThrow("Couldn't load the change history.")
  })
})

describe('labels', () => {
  it('names the newest firm and date', () => {
    expect(enteredByLabel([change(), change({ ca_display_name: 'Older', at: '2026-01-01T10:00:00' })]))
      .toBe('Entered by Rao & Co, 8 Dec 2026')
    expect(enteredByLabel([])).toBeNull()
    expect(enteredByLabel(undefined)).toBeNull()
  })
  it('lists only fields that differ, without bookkeeping columns', () => {
    expect(historyLines(change({
      old: { refund_status: 'pending', igst_paid: 100, updated_at: 'a' },
      new: { refund_status: 'credited', igst_paid: 100, updated_at: 'b' },
    }))).toEqual([{ field: 'refund_status', old: 'pending', new: 'credited' }])
  })
  it('lists what an insert set', () => {
    expect(historyLines(change({ op: 'INSERT', old: null, new: { id: 'r1', company_id: 'co', notes: null, igst_paid: 5 } })))
      .toEqual([{ field: 'igst_paid', old: null, new: 5 }])
  })
})
