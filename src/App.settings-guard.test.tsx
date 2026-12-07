// FIX-04 / CR-01: the App-side guard on its own. Settings is replaced by a stub that calls
// the handlers directly, so this proves saveSettings, handleSelectProduct and
// handleToggleCountry refuse while the saved choice is not loaded even if the Settings UI
// lock is absent. The lock itself is tested in Settings.test.tsx and App.settings-load.test.tsx.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import type { SettingsProps } from '@/components/views/Settings'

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

// Stand-in for the lazy Settings view: shows what App passes and calls the handlers directly.
vi.mock('@/components/views/Settings', () => ({
  Settings: (props: SettingsProps) => (
    <div>
      <div data-testid="stub-status">{`loaded:${String(props.settingsLoaded)} failed:${String(props.settingsLoadFailed)}`}</div>
      <button onClick={() => props.onSelectProduct('textiles')}>stub select textiles</button>
      <button onClick={() => props.onToggleCountry('Japan')}>stub toggle Japan</button>
      <button onClick={() => props.onRetrySettingsSave?.()}>stub retry save</button>
      <button onClick={() => props.onRetrySettingsLoad?.()}>stub retry load</button>
    </div>
  ),
}))

// The home's own reads are not under test here: loaded and empty, so the only
// alerts on screen are the ones these cases are about.
vi.mock('@/components/home/home-data', async importOriginal => ({
  ...(await importOriginal<typeof import('@/components/home/home-data')>()),
  loadHomeShipments: () => Promise.resolve({ rows: [], figures: new Map() }),
  loadHomeInvoices: () => Promise.resolve([]),
  loadHomeIgst: () => Promise.resolve([]),
  loadHomeBrc: () => Promise.resolve([]),
  loadHomeAa: () => Promise.resolve([]),
  loadHomeEpcg: () => Promise.resolve([]),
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


const settle = () => act(async () => { await new Promise(r => setTimeout(r, 50)) })

const openStubSettings = async () => {
  const nav = await screen.findByRole('navigation')
  fireEvent.click(within(nav).getByRole('button', { name: /settings/i }))
  return screen.findByTestId('stub-status', {}, { timeout: 8000 })
}

describe('App guard against saving before the saved choice has loaded (FIX-04, CR-01)', () => {
  // Characterization test: it passes on its first run, because the Task 1 guard in App already
  // refuses these calls. It keeps the guard covered when the Settings UI lock changes.
  it('after a failed read the handlers write nothing: no upsert from select, toggle or retry save', async () => {
    state.reads.push(permissionDenied)
    render(<App />)
    await screen.findByRole('alert')
    await openStubSettings()
    await waitFor(() => expect(screen.getByTestId('stub-status')).toHaveTextContent(/failed:true/))

    fireEvent.click(screen.getByRole('button', { name: 'stub select textiles' }))
    fireEvent.click(screen.getByRole('button', { name: 'stub toggle Japan' }))
    fireEvent.click(screen.getByRole('button', { name: 'stub retry save' }))
    await settle()

    expect(state.upserts).toEqual([])
  })

  it('after a successful Retry the handlers save once, on top of the saved row', async () => {
    state.reads.push(permissionDenied, savedTextiles)
    render(<App />)
    await screen.findByRole('alert')
    const status = await openStubSettings()
    await waitFor(() => expect(status).toHaveTextContent('loaded:false failed:true'))

    fireEvent.click(screen.getByRole('button', { name: 'stub retry load' }))
    await waitFor(() => expect(status).toHaveTextContent('loaded:true failed:false'))

    fireEvent.click(screen.getByRole('button', { name: 'stub toggle Japan' }))
    await waitFor(() => expect(state.upserts).toHaveLength(1))
    await settle()
    expect(state.upserts).toHaveLength(1)
    expect(state.upserts[0]).toMatchObject({ company_id: 'co-1', selected_product: 'textiles', selected_countries: ['US', 'Japan'] })
  })
})
