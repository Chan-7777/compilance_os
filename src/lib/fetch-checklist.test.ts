// FIX-24: AI-generated and duty drawback checklist items carry stable keys too,
// so ticks on them survive a reload and the gate, deal pack and PDF read the same keys.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { state } = vi.hoisted(() => ({
  state: {
    aiItems: [] as unknown[],
    mfnRate: 10 as number | null,
  },
}))

vi.mock('./supabase', () => {
  const chain: Record<string, unknown> = {}
  chain.select = () => chain
  chain.eq = () => chain
  chain.maybeSingle = async () => ({ data: state.mfnRate === null ? null : { mfn_rate: state.mfnRate } })
  return {
    supabase: {
      from: () => chain,
      functions: { invoke: vi.fn(async () => ({ data: { items: state.aiItems }, error: null })) },
    },
  }
})

import { fetchChecklist } from './api'
import { generateChecklist } from '@/utils/checklist-generator'

beforeEach(() => {
  state.mfnRate = 10
  state.aiItems = [
    { id: 101, category: 'Testing', item: 'Residue report for the lot', priority: 'high', phase: 'pre-shipment' },
    { id: 102, category: 'Labeling', item: 'Origin marking on every carton', priority: 'medium', phase: 'pre-production' },
  ]
})

// 999999 is not in the local HS database. The items the user asked the AI for are passed in; fetchChecklist never asks the AI itself (D-19).
const UNKNOWN_HS = '999999'

describe('fetchChecklist keys', () => {
  it('re-keys AI items from the category and text, whatever id the function sent', async () => {
    const { items } = await fetchChecklist('steel', 'EU', UNKNOWN_HS, 'Mystery goods', ['EU'], state.aiItems as any[])

    const ai = items.filter(i => i.category === 'Testing' && i.item === 'Residue report for the lot')
    expect(ai.map(i => i.id)).toEqual(['testing:residue-report-for-the-lot'])
    expect(items.find(i => i.item === 'Origin marking on every carton')?.id).toBe('labeling:origin-marking-on-every-carton')
  })

  it('gives the duty drawback item a fixed key that does not depend on the rate in its text', async () => {
    const at10 = (await fetchChecklist('steel', 'EU', UNKNOWN_HS, 'Mystery goods', ['EU'], state.aiItems as any[])).items.find(i => i.category === 'Indian Compliance' && /Duty Drawback/.test(i.item))
    state.mfnRate = 12.5
    const at125 = (await fetchChecklist('steel', 'EU', UNKNOWN_HS, 'Mystery goods', ['EU'], state.aiItems as any[])).items.find(i => i.category === 'Indian Compliance' && /Duty Drawback/.test(i.item))

    expect(at10?.id).toBe('indian-compliance:duty-drawback')
    expect(at125?.id).toBe('indian-compliance:duty-drawback')
    expect(at10?.item).not.toBe(at125?.item)
  })

  it('every id is a unique string and the base items keep the ids the generator gives them', async () => {
    const { items } = await fetchChecklist('steel', 'EU', UNKNOWN_HS, 'Mystery goods', ['EU'], state.aiItems as any[])
    const base = generateChecklist('steel', 'EU')

    expect(items.every(i => typeof i.id === 'string')).toBe(true)
    expect(new Set(items.map(i => i.id)).size).toBe(items.length)
    expect(items.slice(0, base.length).map(i => i.id)).toEqual(base.map(i => i.id))
  })

  it('two AI items with the same category and text still get different ids', async () => {
    state.aiItems = [
      { id: 1, category: 'Testing', item: 'Lab report', priority: 'high', phase: 'pre-shipment' },
      { id: 2, category: 'Testing', item: 'Lab report', priority: 'high', phase: 'pre-shipment' },
    ]
    const { items } = await fetchChecklist('steel', 'EU', UNKNOWN_HS, 'Mystery goods', ['EU'], state.aiItems as any[])

    expect(items.filter(i => i.item === 'Lab report').map(i => i.id)).toEqual(['testing:lab-report', 'testing:lab-report-2'])
  })

  it('the drawback item also has the fixed key when the HS code is in the local database', async () => {
    const { items } = await fetchChecklist('food', 'EU', '0904.21')

    expect(items.find(i => /Duty Drawback/.test(i.item))?.id).toBe('indian-compliance:duty-drawback')
  })
})
