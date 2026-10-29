// FIX-04 / WR-03: a failed user_settings read must be said out loud (alert + Retry),
// never shown as the user's own product and markets, and never lead to the in-code
// defaults or the localStorage backup being written over the saved row.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'

// The lazy Settings chunk makes the Settings cases slower than unit tests.
vi.setConfig({ testTimeout: 15000 })

// App reads these at module load; set them before the dynamic import below.
vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')

type Outcome = { data: unknown; error: unknown }
const { state, authState } = vi.hoisted(() => ({
  state: {
    // Outcomes handed to successive user_settings SELECTs; each may be held back by a promise.
    reads: [] as Array<() => Promise<{ data: unknown; error: unknown }>>,
    // How many user_settings SELECTs have been issued.
    readCount: 0,
    // Every user_settings upsert payload, in order.
    upserts: [] as Array<Record<string, unknown>>,
  },
  // Mutable per test; the object stays the same for the whole render so App effects see a stable identity.
  authState: { profile: null as null | Record<string, unknown> },
}))

vi.mock('@/hooks/useAuth', () => {
  const auth = {
    user: { id: 'user-1', email: 'owner@example.com' },
    session: null,
    get profile() { return authState.profile },
    loading: false,
    signUp: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), refreshSession: vi.fn(),
  }
  return { useAuth: () => auth }
})

vi.mock('@/lib/supabase', () => {
  const makeChain = (table: string) => {
    let op = ''
    let payload: Record<string, unknown> = {}
    const chain: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
      get: (_t, prop) => {
        if (prop === 'then') {
          return (resolve: (v: Outcome) => unknown, reject?: (e: unknown) => unknown) => {
            if (table === 'user_settings' && op === 'upsert') {
              state.upserts.push(payload)
              return Promise.resolve({ data: [{ company_id: 'co-1' }], error: null }).then(resolve, reject)
            }
            if (table === 'user_settings' && op === '') {
              state.readCount += 1
              const next = state.reads.shift()
              const outcome = next ? next() : Promise.resolve({ data: null, error: null })
              return outcome.then(resolve, reject)
            }
            if (op === 'update' || op === 'upsert') {
              return Promise.resolve({ data: [{ id: 'x' }], error: null }).then(resolve, reject)
            }
            return Promise.resolve({ data: null, error: null }).then(resolve, reject)
          }
        }
        if (prop === 'update' || prop === 'upsert') {
          return (p: Record<string, unknown>) => { op = String(prop); payload = p; return chain }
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
  fetchChecklist: () => Promise.resolve({ items: [] }),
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

const profileWithCompany = {
  id: 'user-1', email: 'owner@example.com', company_id: 'co-1', role: 'member',
  company: { id: 'co-1', name: 'Acme Exports', size: 'small', iec: null, plan: 'free', onboarded_at: '2026-01-01T00:00:00Z' },
}

const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

beforeEach(() => {
  state.reads.length = 0
  state.readCount = 0
  state.upserts.length = 0
  authState.profile = profileWithCompany
  localStorage.clear()
  errorSpy.mockClear()
})

afterEach(() => {
  localStorage.clear()
})

const permissionDenied = (): Promise<Outcome> => Promise.resolve({ data: null, error: { code: '42501', message: 'permission denied' } })
const savedTextiles = (): Promise<Outcome> => Promise.resolve({
  data: { company_id: 'co-1', selected_product: 'textiles', selected_countries: ['US'] },
  error: null,
})

const COULDNT_LOAD = "Couldn't load your product and markets."

describe('user_settings read failure (FIX-04, WR-03)', () => {
  it('a failed read shows the alert with Retry, never the default product or markets', async () => {
    state.reads.push(permissionDenied)
    render(<App />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(COULDNT_LOAD)
    expect(within(alert).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(screen.queryByText(/Steel & Iron Products/)).toBeNull()
    expect(screen.queryByText(/2 markets/i)).toBeNull()
    // The raw error text stays in the console (T-01-43).
    expect(screen.queryByText(/permission denied/i)).toBeNull()
  })

  it('one Retry issues exactly one more read, and a saved row replaces the alert with the saved product and markets', async () => {
    state.reads.push(permissionDenied, savedTextiles)
    render(<App />)

    const alert = await screen.findByRole('alert')
    expect(state.readCount).toBe(1)

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(screen.queryByText(COULDNT_LOAD)).toBeNull())
    expect(state.readCount).toBe(2)
    expect((await screen.findAllByText(/Textiles & Apparel/)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/1 market\b/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Steel & Iron Products/)).toBeNull()
  })
})
