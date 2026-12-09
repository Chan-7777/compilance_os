// A signed-in shipment insert that the database refuses shows why, keeps the
// form, and never puts a local-only shipment on screen.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'

vi.setConfig({ testTimeout: 20000 })
vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')

const { insert, list, pay } = vi.hoisted(() => ({
  insert: { calls: 0, onInsert: null as null | (() => void), payloads: [] as Array<Record<string, unknown>>, outcome: { data: null as unknown, error: null as unknown } },
  // What the shipment list read returns, and how many times it was read.
  list: { rows: [] as unknown[], reads: 0 },
  // credit_summary balances, one per read; the last one repeats.
  pay: { balances: [10] as number[], reads: 0 },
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
            if (table === 'shipments') { list.reads += 1; return Promise.resolve({ data: list.rows, error: null }).then(resolve, reject) }
            return Promise.resolve({ data: null, error: null }).then(resolve, reject)
          }
        }
        if (prop === 'insert') return (payload: Record<string, unknown>) => {
          inserting = table === 'shipments'
          if (inserting) { insert.payloads.push(payload); insert.onInsert?.() }
          return chain
        }
        return () => chain
      },
    })
    return chain
  }
  return {
    supabase: {
      from: (table: string) => makeChain(table),
      rpc: (fn: string) => {
        if (fn !== 'credit_summary') return Promise.resolve({ data: [], error: null })
        const balance = pay.balances[Math.min(pay.reads, pay.balances.length - 1)]
        pay.reads += 1
        return Promise.resolve({ data: { balance, held: 0, next_expiry_at: null, next_expiry_credits: 0, lots: [] }, error: null })
      },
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
  insert.payloads = []
  insert.onInsert = null
  list.rows = []
  list.reads = 0
  pay.balances = [10]
  pay.reads = 0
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

    const alert = (await screen.findAllByRole('alert'))[0]
    expect(alert).toHaveTextContent("Couldn't save the shipment. Try again.")
    // The menu item named Buy credits stays; only the alert has none.
    expect(within(alert).queryByRole('button', { name: 'Buy credits' })).not.toBeInTheDocument()
    expectFormKeptAndNoRow()
  })
})

describe('a retried save never shows a false error or adds a second row (T-07-46)', () => {
  const saved = { id: 'sh-1', name: 'Refused Cargo', product: 'steel', country: 'DE', date: '2027-05-01', status: 'pending', risk_score: 0 }

  it('a duplicate request (PT409) counts as saved: the list reloads, no error, one row', async () => {
    insert.outcome = { data: null, error: { code: 'PT409', hint: 'DUPLICATE_REQUEST', message: 'This request was already made' } }
    // The earlier try is in the database; the list shows it only after a reload.
    insert.onInsert = () => { list.rows = [saved]; readsAtInsert = list.reads }
    let readsAtInsert = -1
    await submitShipment()
    await waitFor(() => expect(screen.queryByLabelText(/shipment name/i)).not.toBeInTheDocument())
    expect(list.reads).toBeGreaterThan(readsAtInsert)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(await screen.findAllByText('Refused Cargo')).toHaveLength(1)
  })

  it('a unique violation on client_request_id (billing off) counts as saved too', async () => {
    insert.outcome = { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "shipments_client_request_id_key"' } }
    insert.onInsert = () => { list.rows = [saved] }
    await submitShipment()
    await waitFor(() => expect(screen.queryByLabelText(/shipment name/i)).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(await screen.findAllByText('Refused Cargo')).toHaveLength(1)
  })

  it('sends one client_request_id per submission and reuses it on a retry of the same form', async () => {
    insert.outcome = { data: null, error: { code: '23514', message: 'check violation' } }
    await submitShipment()
    await screen.findAllByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Save shipment' }))
    await waitFor(() => expect(insert.calls).toBe(2))
    const [first, second] = insert.payloads.map(p => p.client_request_id)
    expect(first).toMatch(/^[0-9a-f-]{36}$/i)
    expect(second).toBe(first)

    // A changed form is a new submission with a new id.
    fireEvent.change(screen.getByLabelText(/shipment name/i), { target: { value: 'Other Cargo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save shipment' }))
    await waitFor(() => expect(insert.calls).toBe(3))
    expect(insert.payloads[2].client_request_id).not.toBe(first)
  })

  it('shows the free-credits message with no Buy credits button when an IEC or GSTIN is missing', async () => {
    insert.outcome = { data: null, error: { code: 'PT422', hint: 'IEC_OR_GSTIN_NEEDED', message: 'x' } }
    await submitShipment()
    const alert = (await screen.findAllByRole('alert'))[0]
    expect(alert).toHaveTextContent('Add a valid IEC or GSTIN in Settings to use your free credits. One free grant per PAN.')
    expect(within(alert).queryByRole('button', { name: 'Buy credits' })).not.toBeInTheDocument()
  })
})

describe('after a Razorpay return the app asks the server and never assumes (T-07-44)', () => {
  beforeEach(() => { window.history.pushState({}, '', '/dashboard?payment=success') })

  it('shows "Payment received" only when the balance rises', async () => {
    pay.balances = [10, 10, 20]
    render(<App />)
    expect(await screen.findByText('Payment received - credits added', {}, { timeout: 15000 })).toBeInTheDocument()
    expect(screen.queryByText(/being confirmed/)).not.toBeInTheDocument()
  })

  it('says it is being confirmed after 60 seconds without a rise, and never says received', async () => {
    pay.balances = [10]
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    try {
      render(<App />)
      await vi.waitFor(() => expect(pay.reads).toBeGreaterThan(0), { timeout: 15000, interval: 50 })
      for (let i = 0; i < 22; i++) await vi.advanceTimersByTimeAsync(3000)
      expect(await screen.findByText('Payment is being confirmed; credits will appear shortly')).toBeInTheDocument()
      expect(screen.queryByText(/Payment received/)).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})
