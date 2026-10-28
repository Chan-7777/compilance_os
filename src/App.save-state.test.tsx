// FIX-13: Settings must say "Saved" only after the database confirms a changed
// row, and "Couldn't save" (with Retry) when the write errors or changes no row
// (an RLS no-op update returns no error and no rows).
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'

// The lazy Settings chunk and the 600 ms save debounce make these slower than unit tests.
vi.setConfig({ testTimeout: 15000 })

// App reads these at module load; set them before the dynamic import below.
vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')

type Outcome = { data: unknown; error: unknown }
const { writes, nextOutcomes, nextSettingsOutcomes } = vi.hoisted(() => ({
  // Every payload sent to companies.update / user_settings.upsert, in order.
  writes: [] as Array<{ table: string; payload: Record<string, unknown> }>,
  // Outcomes handed to successive companies updates; each may be held back by a promise.
  nextOutcomes: [] as Array<() => Promise<{ data: unknown; error: unknown }>>,
  // Same, for user_settings upserts (product and markets).
  nextSettingsOutcomes: [] as Array<() => Promise<{ data: unknown; error: unknown }>>,
}))

vi.mock('@/hooks/useAuth', () => {
  // One stable object: App effects depend on auth.profile identity.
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
    const chain: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
      get: (_t, prop) => {
        if (prop === 'then') {
          return (resolve: (v: Outcome) => unknown, reject?: (e: unknown) => unknown) => {
            if (table === 'companies' && op === 'update') {
              writes.push({ table, payload })
              const next = nextOutcomes.shift()
              const outcome = next ? next() : Promise.resolve({ data: [{ id: 'co-1' }], error: null })
              return outcome.then(resolve, reject)
            }
            if (table === 'user_settings' && op === 'upsert') {
              writes.push({ table, payload })
              const next = nextSettingsOutcomes.shift()
              const outcome = next ? next() : Promise.resolve({ data: [{ company_id: 'co-1' }], error: null })
              return outcome.then(resolve, reject)
            }
            if (op === 'update' || op === 'upsert') {
              writes.push({ table: `${table}:${op}`, payload })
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

beforeEach(() => {
  writes.length = 0
  nextOutcomes.length = 0
  nextSettingsOutcomes.length = 0
})

const ok = (): Promise<Outcome> => Promise.resolve({ data: [{ id: 'co-1' }], error: null })
const rlsNoOp = (): Promise<Outcome> => Promise.resolve({ data: [], error: null })
const dbError = (): Promise<Outcome> => Promise.resolve({ data: null, error: { message: 'permission denied' } })

async function openSettings() {
  render(<App />)
  const nav = await screen.findByRole('navigation')
  fireEvent.click(within(nav).getByRole('button', { name: /settings/i }))
  // Settings is lazy-loaded; allow for a slow first import under a loaded machine.
  return screen.findByLabelText(/company name/i, {}, { timeout: 8000 })
}

const profileWrites = () => writes.filter(w => w.table === 'companies')
const settingsWrites = () => writes.filter(w => w.table === 'user_settings')

describe('Settings company profile save state', () => {
  it('says Saved only after the update returns a changed row', async () => {
    nextOutcomes.push(ok)
    const input = await openSettings()
    fireEvent.change(input, { target: { value: 'Acme Exports Pvt Ltd' } })

    // Nothing is claimed while the write is pending or before it has been sent.
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    expect(await screen.findByText('Saved', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(profileWrites()).toHaveLength(1)
    expect(profileWrites()[0].payload).toMatchObject({ name: 'Acme Exports Pvt Ltd' })
  })

  it('reports an update that changed no row (RLS no-op) as Couldn\'t save, never Saved', async () => {
    nextOutcomes.push(rlsNoOp)
    const input = await openSettings()
    fireEvent.change(input, { target: { value: 'Acme Exports Pvt Ltd' } })

    expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toHaveTextContent("Couldn't save your company details.")
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('reports a database error as Couldn\'t save, and Retry re-sends the latest profile', async () => {
    nextOutcomes.push(dbError, ok)
    const input = await openSettings()
    fireEvent.change(input, { target: { value: 'Acme Exports Pvt Ltd' } })

    const alert = await screen.findByRole('alert', {}, { timeout: 3000 })
    expect(alert).toHaveTextContent("Couldn't save your company details.")
    expect(profileWrites()).toHaveLength(1)

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Saved', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(profileWrites()).toHaveLength(2)
    expect(profileWrites()[1].payload).toEqual(profileWrites()[0].payload)
  })

  it('does not let an older save result overwrite the state of a newer save', async () => {
    let failOlder!: () => void
    const older = () => new Promise<Outcome>(resolve => { failOlder = () => resolve({ data: null, error: { message: 'late failure' } }) })
    nextOutcomes.push(older, ok)
    const input = await openSettings()

    fireEvent.change(input, { target: { value: 'Acme A' } })
    await waitFor(() => expect(profileWrites()).toHaveLength(1), { timeout: 3000 })
    fireEvent.change(input, { target: { value: 'Acme B' } })
    await screen.findByText('Saved', {}, { timeout: 3000 })
    expect(profileWrites()).toHaveLength(2)

    // The older request now fails; it must not flip the newer success to failed.
    await act(async () => { failOlder(); await Promise.resolve() })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Saved')).toBeInTheDocument()
  })
})

describe('Settings product and markets save state', () => {
  const settingsOk = (): Promise<Outcome> => Promise.resolve({ data: [{ company_id: 'co-1' }], error: null })
  const settingsNoRow = (): Promise<Outcome> => Promise.resolve({ data: [], error: null })
  const settingsError = (): Promise<Outcome> => Promise.resolve({ data: null, error: { message: 'permission denied' } })

  it('says Saved after a product change is confirmed by a written row', async () => {
    nextSettingsOutcomes.push(settingsOk)
    await openSettings()

    fireEvent.click(screen.getByTestId('product-textiles'))

    expect(await screen.findByText('Saved', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(settingsWrites()).toHaveLength(1)
    expect(settingsWrites()[0].payload).toMatchObject({ company_id: 'co-1', selected_product: 'textiles' })
  })

  it("reports a market change that wrote no row as Couldn't save, never Saved", async () => {
    nextSettingsOutcomes.push(settingsNoRow)
    await openSettings()

    fireEvent.click(screen.getByTestId('country-Japan'))

    expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toHaveTextContent("Couldn't save your product and markets.")
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('Retry re-sends the latest product and markets, and then says Saved', async () => {
    nextSettingsOutcomes.push(settingsError, settingsOk)
    await openSettings()

    fireEvent.click(screen.getByTestId('country-Japan'))
    const alert = await screen.findByRole('alert', {}, { timeout: 3000 })
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Saved', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(settingsWrites()).toHaveLength(2)
    expect(settingsWrites()[1].payload).toEqual(settingsWrites()[0].payload)
    expect(settingsWrites()[0].payload.selected_countries).toContain('Japan')
  })

  it('does not let an older product/markets result overwrite a newer one', async () => {
    let failOlder!: () => void
    const older = () => new Promise<Outcome>(resolve => { failOlder = () => resolve({ data: null, error: { message: 'late failure' } }) })
    nextSettingsOutcomes.push(older, settingsOk)
    await openSettings()

    fireEvent.click(screen.getByTestId('country-Japan'))
    fireEvent.click(screen.getByTestId('country-US'))
    await screen.findByText('Saved', {}, { timeout: 3000 })
    expect(settingsWrites()).toHaveLength(2)

    await act(async () => { failOlder(); await Promise.resolve() })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Saved')).toBeInTheDocument()
  })
})
