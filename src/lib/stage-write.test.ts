import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  results: [] as { data: unknown; error: unknown }[],
  calls: [] as unknown[][],
}))

vi.mock('@/lib/supabase', () => {
  const b: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown) => Promise.resolve(h.results.shift()).then(ok),
  }
  for (const m of ['select', 'eq', 'in', 'not', 'update']) b[m] = (...a: unknown[]) => { h.calls.push([m, ...a]); return b }
  return { supabase: { rpc: h.rpc, from: (t: string) => { h.calls.push(['from', t]); return b } } }
})

import { exporterStageWriter, validateStageDate } from './stage-write'
import { caStageWriter, NOT_SAVED } from './ca-write'

const updates = () => h.calls.filter(c => c[0] === 'update')

beforeEach(() => {
  h.rpc.mockReset().mockResolvedValue({ error: null })
  h.results.length = 0
  h.calls.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('validateStageDate', () => {
  it('takes an ISO day up to today', () => {
    expect(validateStageDate('2026-03-01', '2026-03-01', 'LEO')).toBeNull()
    expect(validateStageDate('2026-03-02', '2026-03-01', 'LEO')).toBe('A LEO date cannot be in the future.')
    expect(validateStageDate('', '2026-03-01', 'EGM')).toBe('Enter the EGM date.')
  })
})

describe('exporterStageWriter', () => {
  it('writes the fields to the company rows and checks every one was written', async () => {
    h.results.push({ data: [{ id: 's1' }], error: null })
    await exporterStageWriter('co').save(['s1'], { leo_date: '2026-03-01' })
    expect(updates()).toEqual([['update', { leo_date: '2026-03-01' }]])
    expect(h.calls).toContainEqual(['eq', 'company_id', 'co'])
  })
  it('says not saved when fewer rows came back than asked', async () => {
    h.results.push({ data: [{ id: 's1' }], error: null })
    await expect(exporterStageWriter('co').save(['s1', 's2'], { egm_no: 'E' })).rejects.toThrow(NOT_SAVED)
  })
  it('saves a typed shipping bill with its date and source', async () => {
    h.results.push({ data: [{ id: 's2', name: 'Other', shipping_bill_no: '111' }], error: null }, { data: [{ id: 's1' }], error: null })
    await exporterStageWriter('co').addShippingBill!('s1', ' 222 ', '2026-03-01')
    expect(updates()).toEqual([['update', { shipping_bill_no: '222', date: '2026-03-01', date_source: 'shipping_bill' }]])
  })
  it('refuses a number already on another shipment, spaces and case aside, and writes nothing', async () => {
    h.results.push({ data: [{ id: 's2', name: 'Pipes', shipping_bill_no: 'SB 12' }], error: null })
    await expect(exporterStageWriter('co').addShippingBill!('s1', 'sb12', '2026-03-01'))
      .rejects.toThrow('Shipping bill sb12 is already on shipment Pipes.')
    expect(updates()).toEqual([])
  })
})

describe('caStageWriter', () => {
  it('goes through the database function', async () => {
    await caStageWriter().save(['s1'], { egm_date: '2026-03-01' })
    expect(h.rpc).toHaveBeenCalledWith('ca_set_shipment_stage', { p_shipments: ['s1'], p_fields: { egm_date: '2026-03-01' } })
  })
  it('refuses the shipping bill fields before any call, and cannot add one', async () => {
    for (const fields of [{ shipping_bill_no: '1' }, { date: '2026-03-01' }, { date_source: 'shipping_bill' as const }]) {
      await expect(caStageWriter().save(['s1'], fields)).rejects.toThrow(NOT_SAVED)
    }
    expect(h.rpc).not.toHaveBeenCalled()
    expect(caStageWriter().addShippingBill).toBeUndefined()
  })
  it('says not saved when the database refuses', async () => {
    h.rpc.mockResolvedValue({ error: { message: 'no' } })
    await expect(caStageWriter().save(['s1'], { egm_no: 'E' })).rejects.toThrow(NOT_SAVED)
  })
})
