// FIX-24: a checklist tick must reach the database through one awaited upsert,
// survive a reload, and say so on screen when the save or the load fails.
// The hook keeps a single save in flight and always sends the latest map.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { generateChecklist } from '@/utils/checklist-generator'

type Outcome = { data: unknown; error: unknown }
type Upsert = { row: Record<string, unknown>; options: Record<string, unknown>; selected: string | null }

const { upserts, upsertOutcomes, loadState: mockLoad, orderCalls, authState } = vi.hoisted(() => ({
  upserts: [] as Array<{ row: Record<string, unknown>; options: Record<string, unknown>; selected: string | null }>,
  // One entry is taken per upsert; an empty list means "saved one row".
  upsertOutcomes: [] as Array<() => Promise<{ data: unknown; error: unknown }>>,
  // Outcomes for successive loads; the last one repeats.
  loadState: { results: [] as Array<{ data: unknown; error: unknown }>, calls: 0, selects: [] as string[] },
  orderCalls: [] as Array<[string, unknown]>,
  // The session getSession resolves; null means signed out (no access token).
  authState: { session: { access_token: 'tok-1' } as { access_token: string } | null },
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: () => Promise.resolve({ data: { session: authState.session } }) },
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

const fetchMock = vi.fn()
const keepaliveOk = () => Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: 'row-1' }]) })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key')
  fetchMock.mockReset()
  fetchMock.mockImplementation(keepaliveOk)
  vi.stubGlobal('fetch', fetchMock)
  authState.session = { access_token: 'tok-1' }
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
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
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

  it('sends a waiting tick once on unmount, at once, and not again after the debounce', async () => {
    const { result, unmount } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    unmount()
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })

    expect(upserts).toHaveLength(1)
    expect(upserts[0].row.checked_items).toEqual({ k1: true })

    await pastDebounce()
    expect(upserts).toHaveLength(1)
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

  it("ownRowWins: a newer row of another country does not bring back a tick unticked for this one", async () => {
    mockLoad.results = [{
      data: [
        { checked_items: { a: false }, product: 'steel', country_code: 'EU', updated_at: '2026-10-01T00:00:00Z' },
        { checked_items: { a: true, o: true }, product: 'steel', country_code: 'US', updated_at: '2026-10-20T00:00:00Z' },
      ],
      error: null,
    }]
    const { result } = mountHook({ ...baseProps, ownRowWins: true } as typeof baseProps)
    await settle()

    expect(result.current.checkedItems).toEqual({ a: false, o: true })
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

// WR-01 / FIX-24: a tick made inside the 400 ms debounce must survive a refresh
// or a tab close. On pagehide the newest unsaved map is sent at once by a
// keepalive request, which the browser lets finish after the page is gone.
describe('useChecklistProgress flush on pagehide (keepalive)', () => {
  const hide = () => act(async () => { window.dispatchEvent(new Event('pagehide')); await vi.advanceTimersByTimeAsync(0) })

  it('a tick then pagehide inside the debounce is sent at once by one keepalive request with the normal row', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await hide()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }]
    expect(url).toBe('https://test.supabase.co/rest/v1/checklist_progress?on_conflict=company_id,shipment_id,country_code&select=id')
    expect(init.method).toBe('POST')
    expect(init.keepalive).toBe(true)
    expect(init.headers.apikey).toBe('anon-key')
    expect(init.headers.Authorization).toBe('Bearer tok-1')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.headers.Prefer).toContain('resolution=merge-duplicates')
    expect(init.headers.Prefer).toContain('return=representation')
    expect(JSON.parse(init.body as string)).toEqual({
      company_id: 'co-1', shipment_id: null, country_code: 'EU', product: 'steel', checked_items: { k1: true },
    })
  })

  it('the debounced save does not repeat a map the flush already sent', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await hide()
    await pastDebounce()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(upserts).toHaveLength(0)
  })

  it('counts as saved only when the database returns the row: a returned row is saved', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await hide()

    expect(result.current.saveState).toBe('saved')
  })

  it('a keepalive response that is not ok is failed', async () => {
    fetchMock.mockImplementation(() => Promise.resolve({ ok: false, json: () => Promise.resolve([]) }))
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await hide()

    expect(result.current.saveState).toBe('failed')
  })

  it('a keepalive response with no returned row is failed', async () => {
    fetchMock.mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve([]) }))
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await hide()

    expect(result.current.saveState).toBe('failed')
  })

  it('a second pagehide with no new tick sends nothing more', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await hide()
    await hide()

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

// A hidden tab is flushed the same way as a pagehide: switching away is the last
// reliable signal on mobile browsers, and the page may never be shown again.
describe('useChecklistProgress flush on visibilitychange (hidden)', () => {
  const original = Object.getOwnPropertyDescriptor(document, 'visibilityState')
  const setVisibility = (state: 'hidden' | 'visible') =>
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  const changeVisibility = (state: 'hidden' | 'visible') => act(async () => {
    setVisibility(state)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
  })
  const hide = () => act(async () => { window.dispatchEvent(new Event('pagehide')); await vi.advanceTimersByTimeAsync(0) })

  afterEach(() => {
    if (original) Object.defineProperty(document, 'visibilityState', original)
    else Reflect.deleteProperty(document, 'visibilityState')
  })

  it('a hidden tab inside the debounce sends one keepalive request; a pagehide right after sends nothing more; no upsert follows', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await changeVisibility('hidden')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).checked_items).toEqual({ k1: true })

    await hide()
    await pastDebounce()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(upserts).toHaveLength(0)
  })

  it('a tab that is visible sends nothing', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await changeVisibility('visible')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(upserts).toHaveLength(0)
  })

  it('once a normal save has returned saved for the newest map, hiding sends nothing', async () => {
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()
    expect(upserts).toHaveLength(1)
    expect(result.current.saveState).toBe('saved')

    await hide()
    await changeVisibility('hidden')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(upserts).toHaveLength(1)
  })

  it('without an access token a tick then pagehide sends one normal upsert at once, and none after the debounce', async () => {
    authState.session = null
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await hide()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(upserts).toHaveLength(1)
    expect(upserts[0].row.checked_items).toEqual({ k1: true })

    await pastDebounce()
    expect(upserts).toHaveLength(1)
  })

  it('while the saved ticks could not be read, hiding sends nothing; after a successful reload the tick is sent once', async () => {
    mockLoad.results = [
      { data: null, error: { message: 'offline' } },
      { data: [{ checked_items: { saved: true }, product: 'steel', country_code: 'EU', updated_at: '2026-10-01T00:00:00Z' }], error: null },
    ]
    const { result } = mountHook()
    await settle()
    expect(result.current.loadState).toBe('failed')

    act(() => { result.current.toggle('fresh') })
    await hide()
    await changeVisibility('hidden')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(upserts).toHaveLength(0)

    await act(async () => { result.current.reload(); await vi.advanceTimersByTimeAsync(0) })
    await pastDebounce()

    expect(upserts).toHaveLength(1)
    expect(upserts[0].row.checked_items).toEqual({ saved: true, fresh: true })
  })
})

// WR-01: cleanup must send a waiting save for the company it was made for, the
// save loop must never cross companies, and a bail must not leave 'saving'.
describe('useChecklistProgress cleanup, company change and bail', () => {
  const hide = () => act(async () => { window.dispatchEvent(new Event('pagehide')); await vi.advanceTimersByTimeAsync(0) })

  it('a company change with a waiting tick sends it under the old company, never under the new one', async () => {
    const { result, rerender } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    rerender({ ...baseProps, companyId: 'co-2' })
    await settle()
    await pastDebounce()

    expect(upserts).toHaveLength(1)
    expect(upserts[0].row.company_id).toBe('co-1')
    expect(upserts[0].row.checked_items).toEqual({ k1: true })
    expect(upserts.some(u => u.row.company_id === 'co-2')).toBe(false)
  })

  it('a save that cannot run because the ticks are not loaded leaves saving for idle', async () => {
    mockLoad.results = [{ data: [], error: null }, new Promise(() => {}) as never]
    const { result } = mountHook()
    await settle()
    expect(result.current.loadState).toBe('ready')

    act(() => { result.current.toggle('k1') })
    expect(result.current.saveState).toBe('saving')
    act(() => { result.current.reload() })
    expect(result.current.loadState).toBe('loading')
    await pastDebounce()

    expect(upserts).toHaveLength(0)
    expect(result.current.saveState).toBe('idle')
  })

  it('a bail leaves an earlier failed state failed, with its Retry', async () => {
    upsertOutcomes.push(dbError)
    mockLoad.results = [{ data: [], error: null }, new Promise(() => {}) as never]
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()
    expect(result.current.saveState).toBe('failed')

    act(() => { result.current.reload() })
    await act(async () => { result.current.retrySave(); await vi.advanceTimersByTimeAsync(0) })

    expect(result.current.saveState).toBe('failed')
  })

  it('a hide while a save is in flight sends the newest map by keepalive, then the living page writes it last', async () => {
    let finishFirst!: () => void
    upsertOutcomes.push(() => new Promise<Outcome>(resolve => { finishFirst = () => resolve({ data: [{ id: 'row-1' }], error: null }) }))
    const { result } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()
    expect(upserts).toHaveLength(1)

    act(() => { result.current.toggle('k2') })
    await hide()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).checked_items).toEqual({ k1: true, k2: true })
    expect(upserts).toHaveLength(1)

    await act(async () => { finishFirst(); await vi.advanceTimersByTimeAsync(0) })

    expect(upserts).toHaveLength(2)
    expect(upserts[1].row.checked_items).toEqual({ k1: true, k2: true })
    expect(result.current.saveState).toBe('saved')
  })

  it('a save asked for by a new company while the old company save is in flight is sent under the new company, with no further toggle', async () => {
    let finishFirst!: () => void
    upsertOutcomes.push(() => new Promise<Outcome>(resolve => { finishFirst = () => resolve({ data: [{ id: 'row-1' }], error: null }) }))
    const { result, rerender } = mountHook()
    await settle()

    act(() => { result.current.toggle('k1') })
    await pastDebounce()
    expect(upserts).toHaveLength(1)
    expect(upserts[0].row.company_id).toBe('co-1')

    rerender({ ...baseProps, companyId: 'co-2' })
    await settle()
    expect(result.current.loadState).toBe('ready')
    act(() => { result.current.toggle('k9') })
    await pastDebounce()
    // The co-1 save has not settled: the co-2 save waits behind it.
    expect(upserts).toHaveLength(1)

    await act(async () => { finishFirst(); await vi.advanceTimersByTimeAsync(0) })

    expect(upserts).toHaveLength(2)
    expect(upserts[1].row.company_id).toBe('co-2')
    expect(upserts[1].row.checked_items).toEqual({ k9: true })
    expect(upserts.some(u => u.row.company_id === 'co-2' && 'k1' in (u.row.checked_items as object))).toBe(false)
    expect(upserts.some(u => u.row.company_id === 'co-1' && 'k9' in (u.row.checked_items as object))).toBe(false)
  })
})
