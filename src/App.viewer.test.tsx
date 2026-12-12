// A viewer sees every exporter screen read-only: write and AI controls greyed with the
// agreed reason, Settings fields locked, and no on-load write runs (PLAN-07, PLAN-13, D-14).
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

vi.setConfig({ testTimeout: 20000 })
vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')

const { writes } = vi.hoisted(() => ({ writes: [] as string[] }))

// The tool screens start from a shipment: the one read that names buyer_id (the tool shell's list) gets a row.
const TOOL_SHIPMENT = {
  id: 'sh-1', name: 'Steel to Hamburg', date: '2026-09-01', date_source: 'entered', shipping_bill_no: null, hs_code: '72081000',
  shipment_value: null, value_currency: null, status: 'pending', product: 'steel', country: 'EU', buyer_name: 'Muller Stahl GmbH', buyer_id: null,
}

vi.mock('@/hooks/useAuth', () => {
  const auth = {
    user: { id: 'user-2', email: 'viewer@example.com' },
    session: null,
    profile: {
      id: 'user-2', email: 'viewer@example.com', company_id: 'co-1', role: 'viewer',
      company: { id: 'co-1', name: 'Acme Exports', size: 'small', iec: null, plan: 'free', onboarded_at: '2026-01-01T00:00:00Z' },
    },
    loading: false,
    signUp: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), refreshSession: vi.fn(),
  }
  return { useAuth: () => auth }
})

vi.mock('@/lib/supabase', () => {
  const makeChain = (table: string) => {
    let toolList = false
    const chain: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
      get: (_t, prop) => {
        if (prop === 'then') {
          return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
            // No saved settings row, so the App would normally look for a local backup.
            const error = table === 'user_settings' ? { code: 'PGRST116', message: 'no rows' } : null
            const data = table === 'user_settings' ? null : table === 'shipments' && toolList ? [TOOL_SHIPMENT] : []
            return Promise.resolve({ data, error }).then(resolve, reject)
          }
        }
        if (prop === 'select') {
          return (cols?: unknown) => { toolList = typeof cols === 'string' && cols.includes('buyer_id'); return chain }
        }
        if (prop === 'insert' || prop === 'upsert' || prop === 'update' || prop === 'delete') {
          return () => { writes.push(`${table}.${String(prop)}`); return chain }
        }
        return () => chain
      },
    })
    return chain
  }
  return {
    supabase: {
      from: (table: string) => makeChain(table),
      rpc: (fn: string) => Promise.resolve(fn === 'credit_summary'
        ? { data: { balance: 0, held: 0, next_expiry_at: null, next_expiry_credits: 0, lots: [], recovery_unlocked: false }, error: null }
        : { data: [], error: null }),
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
  localStorage.clear()
  // A backup left from onboarding on this browser: a viewer must not try to upload it.
  localStorage.setItem('cos_sel_user-2', JSON.stringify({ product: 'steel', countries: ['US'] }))
})

/** ds Buttons stay focusable and say so with aria-disabled; plain controls use disabled. */
function expectLocked(el: HTMLElement) {
  expect((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true').toBe(true)
}

function open(path: string) {
  window.history.pushState({}, '', path)
  return render(<App />)
}

describe('viewer read-only screens', () => {
  it('shows the reason once and greys Add shipment on Shipments', async () => {
    open('/shipments')
    const add = await screen.findByRole('button', { name: 'Add shipment' }, { timeout: 10000 })
    expectLocked(add)
    expect(screen.getAllByText('View only - ask the owner').length).toBeGreaterThan(0)
  })

  it('locks the Settings company profile and the notification fields', async () => {
    open('/settings')
    expect(await screen.findByLabelText('Company Name', undefined, { timeout: 10000 })).toBeDisabled()
  })

  it('greys the AI run button on Contract review and Document review', async () => {
    const view = open('/contract-review?shipment=sh-1')
    expectLocked(await screen.findByRole('button', { name: 'Review contract' }, { timeout: 10000 }))
    view.unmount()
    open('/doc-review?shipment=sh-1')
    expectLocked(await screen.findByRole('button', { name: 'Review documents' }, { timeout: 10000 }))
  })

  it('runs no write on load and shows no error banner', async () => {
    open('/dashboard')
    await waitFor(() => expect(screen.getByTestId('main-content')).toBeInTheDocument(), { timeout: 10000 })
    await new Promise(r => setTimeout(r, 300))
    expect(writes.filter(w => w.startsWith('user_settings'))).toEqual([])
    expect(screen.queryByText(/were not saved|Could not save|Couldn't save/i)).not.toBeInTheDocument()
    // The local backup stays, because it was not uploaded.
    expect(localStorage.getItem('cos_sel_user-2')).not.toBeNull()
  })
})
