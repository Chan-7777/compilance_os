// FIX-24: ticking a checklist item must send one awaited save, a failed save must
// show an alert with Retry above the Checklist, and a failed load must say so
// instead of showing every item unticked as fact.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

vi.setConfig({ testTimeout: 15000 })

// App reads these at module load; set them before the dynamic import below.
vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')

type Outcome = { data: unknown; error: unknown }
const { upserts, upsertOutcomes, loadOutcomes } = vi.hoisted(() => ({
  upserts: [] as Array<{ row: Record<string, unknown>; options: Record<string, unknown> }>,
  upsertOutcomes: [] as Array<() => Promise<{ data: unknown; error: unknown }>>,
  loadOutcomes: [] as Array<() => Promise<{ data: unknown; error: unknown }>>,
}))

vi.mock('@/hooks/useAuth', () => {
  const auth = {
    user: { id: 'user-1', email: 'owner@example.com' },
    session: null,
    profile: {
      id: 'user-1', email: 'owner@example.com', company_id: 'co-1', role: 'member',
      company: { id: 'co-1', name: 'Acme Exports', size: 'small', iec: null, plan: 'free', onboarded_at: '2026-01-01T00:00:00Z' },
    },
    loading: false,
    signUp: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), refreshSession: vi.fn(),
  }
  return { useAuth: () => auth }
})

vi.mock('@/lib/supabase', () => {
  const makeChain = (table: string) => {
    let op = ''
    let payload: Record<string, unknown> = {}
    let options: Record<string, unknown> = {}
    const chain: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
      get: (_t, prop) => {
        if (prop === 'then') {
          return (resolve: (v: Outcome) => unknown, reject?: (e: unknown) => unknown) => {
            if (table === 'checklist_progress' && op === 'upsert') {
              upserts.push({ row: payload, options })
              const next = upsertOutcomes.shift()
              return (next ? next() : Promise.resolve({ data: [{ id: 'row-1' }], error: null })).then(resolve, reject)
            }
            if (table === 'checklist_progress') {
              const next = loadOutcomes.shift()
              return (next ? next() : Promise.resolve({ data: [], error: null })).then(resolve, reject)
            }
            // The checklist follows shipments, so the company has one to the EU.
            if (table === 'shipments') {
              return Promise.resolve({ data: [{ id: 's1', name: 'Order 1', product: 'steel', country: 'EU', date: '2026-12-01', status: 'planned' }], error: null }).then(resolve, reject)
            }
            if (op === 'update' || op === 'upsert') return Promise.resolve({ data: [{ id: 'x' }], error: null }).then(resolve, reject)
            return Promise.resolve({ data: null, error: null }).then(resolve, reject)
          }
        }
        if (prop === 'update' || prop === 'upsert') {
          return (p: Record<string, unknown>, o: Record<string, unknown> = {}) => { op = String(prop); payload = p; options = o; return chain }
        }
        return () => chain
      },
    })
    return chain
  }
  return {
    supabase: {
      from: (table: string) => makeChain(table),
      rpc: () => Promise.resolve({ data: [], error: null }),
      functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
      auth: {
        getSession: () => Promise.resolve({ data: { session: null } }),
        getUser: () => Promise.resolve({ data: { user: null }, error: null }),
        refreshSession: () => Promise.resolve({}),
      },
    },
  }
})

vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchBatchRiskScore: () => Promise.resolve({ results: [] }),
  fetchChecklist: () => Promise.resolve({
    items: [
      { id: 'documentation:packing-list', category: 'Documentation', item: 'Packing List', priority: 'critical', phase: 'pre-shipment' },
      { id: 'documentation:insurance-certificate', category: 'Documentation', item: 'Insurance Certificate', priority: 'high', phase: 'pre-shipment' },
    ],
  }),
  fetchAlerts: () => Promise.resolve({ alerts: [] }),
  fetchRodtepRate: () => Promise.resolve(0),
  fetchRodtepRateDetailed: () => Promise.resolve({ rate: 0, matchType: 'default', matchedHs: null }),
  fetchShipmentLineFigures: () => Promise.resolve(new Map()),
  loadFTAAgreements: () => Promise.resolve({}),
  fetchNotificationSettings: () => Promise.resolve({ whatsapp_number: null, whatsapp_alerts: false }),
}))

let App: typeof import('./App').default

beforeAll(async () => {
  App = (await import('./App')).default
})

beforeEach(() => {
  upserts.length = 0
  upsertOutcomes.length = 0
  loadOutcomes.length = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const dbError = (): Promise<Outcome> => Promise.resolve({ data: null, error: { message: 'permission denied' } })
const ok = (): Promise<Outcome> => Promise.resolve({ data: [{ id: 'row-1' }], error: null })

async function openChecklist() {
  render(<App />)
  const nav = await screen.findByRole('navigation')
  fireEvent.click(within(nav).getByRole('button', { name: /checklist/i }))
  return screen.findByRole('checkbox', { name: 'Packing List' }, { timeout: 8000 })
}

describe('Checklist tick persistence in the app', () => {
  it('a tick is sent once to checklist_progress with a null shipment and the upsert key', async () => {
    const box = await openChecklist()
    fireEvent.click(box)

    await waitFor(() => expect(upserts).toHaveLength(1), { timeout: 3000 })
    expect(upserts[0].row).toMatchObject({
      company_id: 'co-1', shipment_id: null, country_code: 'EU', product: 'steel',
      checked_items: { 'documentation:packing-list': true },
    })
    expect(upserts[0].options).toEqual({ onConflict: 'company_id,shipment_id,country_code' })
    expect(screen.queryByText("Couldn't save your last change.")).not.toBeInTheDocument()
  })

  it('a failed save shows an alert with Retry above the Checklist; Retry re-sends the latest ticks', async () => {
    upsertOutcomes.push(dbError, ok)
    const box = await openChecklist()
    fireEvent.click(box)

    // The Checklist's own "completed" toast is also an alert, so find ours by its text.
    const alert = (await screen.findByText("Couldn't save your last change.", {}, { timeout: 3000 })).closest('[role="alert"]') as HTMLElement
    expect(alert).not.toBeNull()
    expect(upserts).toHaveLength(1)

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(screen.queryByText("Couldn't save your last change.")).not.toBeInTheDocument(), { timeout: 3000 })
    expect(upserts).toHaveLength(2)
    expect(upserts[1].row.checked_items).toEqual({ 'documentation:packing-list': true })
  })

  it('a failed load says so with Retry, and Retry loads the saved ticks', async () => {
    // The first read is App's own copy for the gate check; the second is the checklist's.
    loadOutcomes.push(dbError, dbError, () => Promise.resolve({
      data: [{ checked_items: { 'documentation:packing-list': true }, product: 'steel', country_code: 'EU', updated_at: '2026-10-01T00:00:00Z' }],
      error: null,
    }))
    render(<App />)
    const nav = await screen.findByRole('navigation')
    fireEvent.click(within(nav).getByRole('button', { name: /checklist/i }))

    const alert = (await screen.findByText("Couldn't load your saved ticks.", {}, { timeout: 8000 })).closest('[role="alert"]') as HTMLElement
    expect(alert).not.toBeNull()

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(screen.queryByText("Couldn't load your saved ticks.")).not.toBeInTheDocument(), { timeout: 3000 })
    // The saved tick is now applied, so the ticked item has left the open list.
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Packing List' })).not.toBeInTheDocument())
    expect(screen.getByRole('checkbox', { name: 'Insurance Certificate' })).toBeInTheDocument()
    expect(upserts).toHaveLength(0)
  })
})
