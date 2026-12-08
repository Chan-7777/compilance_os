// A signed-in shipment insert that the database refuses shows why, keeps the
// form, and never puts a local-only shipment on screen.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'

vi.setConfig({ testTimeout: 20000 })
vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')

const { insert } = vi.hoisted(() => ({
  insert: { calls: 0, outcome: { data: null as unknown, error: null as unknown } },
}))

vi.mock('@/hooks/useAuth', () => {
  const auth = {
    user: { id: 'user-1', email: 'owner@example.com' },
    session: null,
    profile: {
      id: 'user-1', email: 'owner@example.com', company_id: 'co-1', role: 'owner',
      company: { id: 'co-1', name: 'Acme Exports', size: 'small', iec: null, plan: 'free', onboarded_at: '2026-01-01T00:00:00Z' },
    },
    loading: false,
    signUp: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), refreshSession: vi.fn(),
  }
  return { useAuth: () => auth }
})

vi.mock('@/lib/supabase', () => {
  const makeChain = (table: string) => {
    let inserting = false
    const chain: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
      get: (_t, prop) => {
        if (prop === 'then') {
          return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
            if (inserting) { insert.calls += 1; return Promise.resolve(insert.outcome).then(resolve, reject) }
            return Promise.resolve({ data: null, error: null }).then(resolve, reject)
          }
        }
        if (prop === 'insert') return () => { inserting = table === 'shipments'; return chain }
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
  insert.calls = 0
  localStorage.clear()
  window.history.pushState({}, '', '/shipments')
})

async function submitShipment() {
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Add shipment' }, { timeout: 10000 }))
  fireEvent.change(screen.getByLabelText(/shipment name/i), { target: { value: 'Refused Cargo' } })
  fireEvent.change(screen.getByLabelText(/^product$/i), { target: { value: 'steel' } })
  const destination = screen.getByLabelText(/destination/i) as HTMLSelectElement
  fireEvent.change(destination, { target: { value: destination.options[destination.options.length - 1].value } })
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '01/05/2027' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save shipment' }))
  await waitFor(() => expect(insert.calls).toBe(1))
}

/** The name is still in the form field, and in no row of the page. */
function expectFormKeptAndNoRow() {
  expect(screen.getByLabelText(/shipment name/i)).toHaveValue('Refused Cargo')
  expect(screen.queryByText('Refused Cargo')).not.toBeInTheDocument()
}

describe('signed-in Add shipment refusals', () => {
  it('shows Not enough credits with a Buy credits button that opens the upgrade view', async () => {
    insert.outcome = { data: null, error: { code: 'PT402', hint: 'NOT_ENOUGH_CREDITS', message: 'Not enough credits' } }
    await submitShipment()

    const alert = (await screen.findAllByRole('alert'))[0]
    expect(alert).toHaveTextContent('Not enough credits. A new shipment costs 10 credits.')
    expectFormKeptAndNoRow()

    fireEvent.click(within(alert).getByRole('button', { name: 'Buy credits' }))
    await waitFor(() => expect(window.location.pathname).toBe('/upgrade'))
  })

  it('shows the save failure for any other error, with no Buy credits button', async () => {
    insert.outcome = { data: null, error: { code: '23514', message: 'check violation' } }
    await submitShipment()

    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent("Couldn't save the shipment. Try again.")
    expect(screen.queryByRole('button', { name: 'Buy credits' })).not.toBeInTheDocument()
    expectFormKeptAndNoRow()
  })
})
