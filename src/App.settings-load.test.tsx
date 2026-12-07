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

const COULDNT_LOAD = "Couldn't load your product and markets."
const LOCK_LINE = 'You can change your product and markets once your saved choice has loaded.'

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

  it('PGRST116 (no row) is "no saved settings": no alert, the in-code defaults show as for a user with nothing saved', async () => {
    state.reads.push(() => Promise.resolve({ data: null, error: { code: 'PGRST116', message: 'no rows' } }))
    render(<App />)

    expect((await screen.findAllByText(/Steel & Iron Products/)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/2 markets/i).length).toBeGreaterThan(0)
    expect(screen.queryByText(COULDNT_LOAD)).toBeNull()
    expect(state.upserts).toHaveLength(0)
  })

  it('PGRST116 with a localStorage backup: the backup shows and exactly one upsert is issued', async () => {
    localStorage.setItem('cos_sel_user-1', JSON.stringify({ product: 'chemicals', countries: ['UK'] }))
    state.reads.push(() => Promise.resolve({ data: null, error: { code: 'PGRST116', message: 'no rows' } }))
    render(<App />)

    expect((await screen.findAllByText(/Chemicals & Fertilizers/)).length).toBeGreaterThan(0)
    await waitFor(() => expect(state.upserts).toHaveLength(1))
    expect(state.upserts[0]).toMatchObject({ company_id: 'co-1', selected_product: 'chemicals', selected_countries: ['UK'] })
    expect(screen.queryByText(COULDNT_LOAD)).toBeNull()
  })

  it('a failed read (42501) with a backup present: alert shown, backup not applied, no upsert, backup kept', async () => {
    const backup = JSON.stringify({ product: 'chemicals', countries: ['UK'] })
    localStorage.setItem('cos_sel_user-1', backup)
    state.reads.push(permissionDenied)
    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent(COULDNT_LOAD)
    // Give any stray upsert a chance to run before asserting there was none.
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect(screen.queryByText(/Chemicals & Fertilizers/)).toBeNull()
    expect(state.upserts).toHaveLength(0)
    expect(localStorage.getItem('cos_sel_user-1')).toBe(backup)
  })

  it('a rejected read (network down) shows the alert with Retry, and Retry with a saved row recovers', async () => {
    state.reads.push(() => Promise.reject(new Error('network down')), savedTextiles)
    render(<App />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(COULDNT_LOAD)
    expect(screen.queryByText(/network down/i)).toBeNull()
    expect(screen.queryByText(/Steel & Iron Products/)).toBeNull()

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect((await screen.findAllByText(/Textiles & Apparel/)).length).toBeGreaterThan(0)
    expect(screen.queryByText(COULDNT_LOAD)).toBeNull()
  })

  it('one Retry, one read: while the next read is held open the alert is gone and the counter rose by exactly 1', async () => {
    let release!: () => void
    const held = () => new Promise<Outcome>(resolve => { release = () => resolve({
      data: { company_id: 'co-1', selected_product: 'textiles', selected_countries: ['US'] }, error: null,
    }) })
    state.reads.push(permissionDenied, held)
    render(<App />)

    const alert = await screen.findByRole('alert')
    expect(state.readCount).toBe(1)
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull())
    expect(screen.queryByText(COULDNT_LOAD)).toBeNull()
    expect(state.readCount).toBe(2)
    // Still unknown, not the defaults, while the read is in flight.
    expect(screen.queryByText(/Steel & Iron Products/)).toBeNull()

    await act(async () => { release(); await Promise.resolve() })
    expect((await screen.findAllByText(/Textiles & Apparel/)).length).toBeGreaterThan(0)
    expect(state.readCount).toBe(2)
  })

  it('a profile with no company_id: no settings read, no alert, and shipments read "No shipments yet" instead of a dash', async () => {
    authState.profile = { id: 'user-1', email: 'owner@example.com', company_id: null, role: 'member', company: null }
    render(<App />)

    expect(await screen.findByText(/no shipments yet/i)).toBeInTheDocument()
    expect(state.readCount).toBe(0)
    expect(screen.queryByText(COULDNT_LOAD)).toBeNull()
  })

  it('after a failed read, Settings shows the same alert in the Product Category section', async () => {
    state.reads.push(permissionDenied)
    render(<App />)
    await screen.findByRole('alert')

    const nav = await screen.findByRole('navigation')
    fireEvent.click(within(nav).getByRole('button', { name: /settings/i }))
    // Settings is lazy-loaded; allow for a slow first import under a loaded machine.
    await screen.findByLabelText(/company name/i, {}, { timeout: 8000 })

    const section = screen.getByRole('heading', { name: 'Product Category' }).parentElement as HTMLElement
    expect(within(section).getByRole('alert')).toHaveTextContent(COULDNT_LOAD)
    expect(within(section).getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})

// CR-01 (01-VERIFICATION gap): until the saved choice has loaded, selectedProduct and
// selectedCountries are the in-code defaults. A click in Settings used to upsert those
// defaults plus the one edit over the user's saved row.
const openSettings = async () => {
  const nav = await screen.findByRole('navigation')
  fireEvent.click(within(nav).getByRole('button', { name: /settings/i }))
  // Settings is lazy-loaded; allow for a slow first import under a loaded machine.
  await screen.findByLabelText(/company name/i, {}, { timeout: 8000 })
}
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 50)) })

describe('Settings edits before the saved choice has loaded (FIX-04, CR-01)', () => {
  it('after a failed read, a market or product click writes nothing and changes nothing', async () => {
    state.reads.push(permissionDenied)
    render(<App />)
    await screen.findByRole('alert')
    await openSettings()

    // Every option stays on screen but is locked, and the screen says why.
    expect(screen.getByTestId('country-Japan')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByTestId('product-textiles')).toBeDisabled()
    expect(screen.getByText(LOCK_LINE)).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('country-Japan'))
    fireEvent.click(screen.getByTestId('product-textiles'))
    await settle()

    // CR-01 evidence: before the guard this captured
    // { company_id: 'co-1', selected_product: 'steel', selected_countries: ['EU', 'UAE', 'Japan'] }
    expect(state.upserts).toEqual([])
    expect(screen.getByTestId('country-Japan')).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByTestId('product-textiles')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText('Saving…')).toBeNull()
    expect(screen.queryByText('Saved')).toBeNull()
    expect(screen.queryByText("Couldn't save your product and markets.")).toBeNull()
  })

  it('while the first read is in flight, a click writes nothing and the answer of the read is what shows', async () => {
    let release!: () => void
    const held = () => new Promise<Outcome>(resolve => { release = () => resolve({
      data: { company_id: 'co-1', selected_product: 'textiles', selected_countries: ['US'] }, error: null,
    }) })
    state.reads.push(held)
    render(<App />)
    await openSettings()
    expect(state.readCount).toBe(1)
    expect(screen.getByTestId('country-Japan')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByTestId('product-textiles')).toBeDisabled()
    expect(screen.getByText(LOCK_LINE)).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('country-Japan'))
    fireEvent.click(screen.getByTestId('product-chemicals'))
    await settle()
    expect(state.upserts).toHaveLength(0)

    await act(async () => { release(); await Promise.resolve() })
    await waitFor(() => expect(screen.getByTestId('product-textiles')).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByTestId('country-US')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('country-Japan')).toHaveAttribute('aria-checked', 'false')
    expect(state.upserts).toHaveLength(0)
    // The lock lifts once the read has answered.
    expect(screen.queryByText(LOCK_LINE)).toBeNull()
    expect(screen.getByTestId('country-Japan')).not.toHaveAttribute('aria-disabled', 'true')
  })

  it('after Retry succeeds the guard lifts: one edit gives exactly one upsert on the saved row', async () => {
    state.reads.push(permissionDenied, savedTextiles)
    render(<App />)
    await screen.findByRole('alert')
    await openSettings()

    const section = screen.getByRole('heading', { name: 'Product Category' }).parentElement as HTMLElement
    fireEvent.click(within(section).getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(screen.getByTestId('product-textiles')).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.queryByText(LOCK_LINE)).toBeNull()
    expect(screen.getByTestId('country-Japan')).not.toHaveAttribute('aria-disabled', 'true')

    fireEvent.click(screen.getByTestId('country-Japan'))
    await waitFor(() => expect(state.upserts).toHaveLength(1))
    expect(state.upserts[0]).toMatchObject({ company_id: 'co-1', selected_product: 'textiles', selected_countries: ['US', 'Japan'] })
    expect(await screen.findByText('Saved')).toBeInTheDocument()
  })
})
