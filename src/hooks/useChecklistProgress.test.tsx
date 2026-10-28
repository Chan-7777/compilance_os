// FIX-24: a checklist tick must reach the database through one awaited upsert,
// survive a reload, and say so on screen when the save or the load fails.
// The hook keeps a single save in flight and always sends the latest map.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { generateChecklist } from '@/utils/checklist-generator'

type Outcome = { data: unknown; error: unknown }
type Upsert = { row: Record<string, unknown>; options: Record<string, unknown>; selected: string | null }

const { upserts, upsertOutcomes, loadState: mockLoad, orderCalls } = vi.hoisted(() => ({
  upserts: [] as Array<{ row: Record<string, unknown>; options: Record<string, unknown>; selected: string | null }>,
  // One entry is taken per upsert; an empty list means "saved one row".
  upsertOutcomes: [] as Array<() => Promise<{ data: unknown; error: unknown }>>,
  // Outcomes for successive loads; the last one repeats.
  loadState: { results: [] as Array<{ data: unknown; error: unknown }>, calls: 0, selects: [] as string[] },
  orderCalls: [] as Array<[string, unknown]>,
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'checklist_progress') throw new Error(`unexpected table ${table}`)
      let isUpsert = false
      let current: Upsert | null = null
      const b: Record<string, unknown> = {}
      b.select = (cols: string) => {
        if (isUpsert && current) current.selected = cols
        else mockLoad.selects.push(cols)
        return b
      }
      b.eq = () => b
      b.order = (col: string, opts: unknown) => { orderCalls.push([col, opts]); return b }
      b.upsert = (row: Record<string, unknown>, options: Record<string, unknown>) => {
        isUpsert = true
        current = { row, options, selected: null }
        upserts.push(current)
        return b
      }
      b.then = (resolve: (v: Outcome) => unknown, reject?: (e: unknown) => unknown) => {
        if (isUpsert) {
          const next = upsertOutcomes.shift()
          const out = next ? next() : Promise.resolve({ data: [{ id: 'row-1' }], error: null })
          return out.then(resolve, reject)
        }
        const i = Math.min(mockLoad.calls, mockLoad.results.length - 1)
        mockLoad.calls += 1
        return Promise.resolve(mockLoad.results[i] ?? { data: [], error: null }).then(resolve, reject)
      }
      return b
    },
  },
}))

import { useChecklistProgress } from './useChecklistProgress'

const dbError = (): Promise<Outcome> => Promise.resolve({ data: null, error: { message: 'permission denied' } })
const noRow = (): Promise<Outcome> => Promise.resolve({ data: [], error: null })

const baseProps = { companyId: 'co-1', countryCode: 'EU', product: 'steel', enabled: true }

/** Let the initial load settle without moving the save debounce far. */
async function settle() {
  await act(async () => { await vi.advanceTimersByTimeAsync(0) })
}
async function pastDebounce() {
  await act(async () => { await vi.advanceTimersByTimeAsync(450) })
}

function mountHook(props = baseProps) {
  return renderHook((p: typeof baseProps) => useChecklistProgress(p), { initialProps: props })
}

beforeEach(() => {
  vi.useFakeTimers()
  upserts.length = 0
  upsertOutcomes.length = 0
  orderCalls.length = 0
  mockLoad.results = [{ data: [], error: null }]
  mockLoad.calls = 0
  mockLoad.selects.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useChecklistProgress saving', () => {
  it('sends one awaited upsert for a tick: null shipment, country, product, onConflict, rows returned', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    expect(result.current.checkedItems).toEqual({ k1: true })
    expect(result.current.saveState).toBe('saving')
    expect(upserts).toHaveLength(0)

    await pastDebounce()

    expect(upserts).toHaveLength(1)
    expect(upserts[0].row).toEqual({
      company_id: 'co-1', shipment_id: null, country_code: 'EU', product: 'steel', checked_items: { k1: true },
    })
    expect(upserts[0].options).toEqual({ onConflict: 'company_id,shipment_id,country_code' })
    expect(upserts[0].selected).toBe('id')
    expect(result.current.saveState).toBe('saved')
  })

  it('three ticks inside the debounce window produce one upsert carrying all three', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('a') })
    act(() => { result.current.toggle('b') })
    act(() => { result.current.toggle('c') })
    await pastDebounce()

    expect(upserts).toHaveLength(1)
    expect(upserts[0].row.checked_items).toEqual({ a: true, b: true, c: true })
  })

  it('a tick while a save is in flight waits for it, then sends once more with the latest map', async () => {
    let finishFirst!: () => void
    upsertOutcomes.push(() => new Promise<Outcome>(resolve => { finishFirst = () => resolve({ data: [{ id: 'row-1' }], error: null }) }))
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()
    expect(upserts).toHaveLength(1)

    act(() => { result.current.toggle('k2') })
    act(() => { result.current.toggle('k3') })
    await pastDebounce()
    // The first save has not settled: no second request may overtake it.
    expect(upserts).toHaveLength(1)
    expect(result.current.saveState).toBe('saving')

    await act(async () => { finishFirst(); await vi.advanceTimersByTimeAsync(0) })

    expect(upserts).toHaveLength(2)
    expect(upserts[1].row.checked_items).toEqual({ k1: true, k2: true, k3: true })
    expect(result.current.saveState).toBe('saved')
  })

  it('an older failure does not hide the newer save: only the last request decides the state', async () => {
    let failFirst!: () => void
    upsertOutcomes.push(() => new Promise<Outcome>(resolve => { failFirst = () => resolve({ data: null, error: { message: 'late' } }) }))
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()
    act(() => { result.current.toggle('k2') })
    await pastDebounce()
    await act(async () => { failFirst(); await vi.advanceTimersByTimeAsync(0) })

    expect(upserts).toHaveLength(2)
    expect(result.current.saveState).toBe('saved')
  })

  it('a database error sets failed; retrySave re-sends the latest map and a success sets saved', async () => {
    upsertOutcomes.push(dbError)
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()
    expect(result.current.saveState).toBe('failed')
    expect(result.current.checkedItems).toEqual({ k1: true })

    await act(async () => { result.current.retrySave(); await vi.advanceTimersByTimeAsync(0) })

    expect(upserts).toHaveLength(2)
    expect(upserts[1].row.checked_items).toEqual({ k1: true })
    expect(result.current.saveState).toBe('saved')
  })

  it('an upsert that returns no row (RLS no-op) is a failure, never saved', async () => {
    upsertOutcomes.push(noRow)
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()

    expect(result.current.saveState).toBe('failed')
  })

  it('a thrown request counts as failed', async () => {
    upsertOutcomes.push(() => Promise.reject(new Error('network down')))
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()

    expect(result.current.saveState).toBe('failed')
  })

  it('unticking sends false for that key', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()
    act(() => { result.current.toggle('k1') })
    await pastDebounce()

    expect(upserts).toHaveLength(2)
    expect(upserts[1].row.checked_items).toEqual({ k1: false })
  })

  it('sends nothing when persistence is off, but still ticks locally', async () => {
    const { result } = mountHook({ ...baseProps, enabled: false })
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()

    expect(result.current.checkedItems).toEqual({ k1: true })
    expect(upserts).toHaveLength(0)
    expect(result.current.saveState).toBe('idle')
    expect(result.current.loadState).toBe('ready')
  })

  it('does not send after unmount', async () => {
    const { result, unmount } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    unmount()
    await pastDebounce()

    expect(upserts).toHaveLength(0)
  })
})

describe('useChecklistProgress loading', () => {
  it('loads saved ticks ordered by updated_at and ready once they arrive', async () => {
    mockLoad.results = [{ data: [{ checked_items: { a: true }, product: 'steel', country_code: 'EU', updated_at: '2026-10-01T00:00:00Z' }], error: null }]
    const { result } = mountHook()
    expect(result.current.loadState).toBe('loading')
    await settle()

    expect(result.current.loadState).toBe('ready')
    expect(result.current.checkedItems).toEqual({ a: true })
    expect(mockLoad.selects).toEqual(['checked_items, product, country_code, updated_at'])
    expect(orderCalls).toEqual([['updated_at', { ascending: true }]])
  })

  it('merges rows oldest first so the newest value of a key wins, whatever order they arrive in', async () => {
    mockLoad.results = [{
      data: [
        { checked_items: { a: false, n: true }, product: 'steel', country_code: 'US', updated_at: '2026-10-20T00:00:00Z' },
        { checked_items: { a: true, o: true }, product: 'steel', country_code: 'EU', updated_at: '2026-10-01T00:00:00Z' },
      ],
      error: null,
    }]
    const { result } = mountHook()
    await settle()

    expect(result.current.checkedItems).toEqual({ a: false, n: true, o: true })
  })

  it('translates ticks saved under the old positional ids using the row\'s product and country', async () => {
    mockLoad.results = [{ data: [{ checked_items: { '1': true }, product: 'steel', country_code: 'EU', updated_at: '2026-10-01T00:00:00Z' }], error: null }]
    const { result } = mountHook()
    await settle()

    const firstKey = String(generateChecklist('steel', 'EU')[0].id)
    expect(result.current.checkedItems).toEqual({ [firstKey]: true })
  })

  it('a failed load says so (failed) instead of presenting every item as unticked', async () => {
    mockLoad.results = [{ data: null, error: { message: 'permission denied' } }]
    const { result } = mountHook()
    await settle()

    expect(result.current.loadState).toBe('failed')
  })

  it('reload retries the load and recovers', async () => {
    mockLoad.results = [
      { data: null, error: { message: 'permission denied' } },
      { data: [{ checked_items: { a: true }, product: 'steel', country_code: 'EU', updated_at: '2026-10-01T00:00:00Z' }], error: null },
    ]
    const { result } = mountHook()
    await settle()
    expect(result.current.loadState).toBe('failed')

    await act(async () => { result.current.reload(); await vi.advanceTimersByTimeAsync(0) })

    expect(result.current.loadState).toBe('ready')
    expect(result.current.checkedItems).toEqual({ a: true })
  })

  it('never saves over stored ticks it could not read: a tick made before the load works is sent only after it', async () => {
    mockLoad.results = [
      { data: null, error: { message: 'offline' } },
      { data: [{ checked_items: { saved: true }, product: 'steel', country_code: 'EU', updated_at: '2026-10-01T00:00:00Z' }], error: null },
    ]
    const { result } = mountHook()
    await settle()
    expect(result.current.loadState).toBe('failed')

    act(() => { result.current.toggle('fresh') })
    await pastDebounce()
    expect(upserts).toHaveLength(0)

    await act(async () => { result.current.reload(); await vi.advanceTimersByTimeAsync(0) })
    await pastDebounce()

    expect(upserts).toHaveLength(1)
    expect(upserts[0].row.checked_items).toEqual({ saved: true, fresh: true })
  })
})
