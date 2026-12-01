import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import App from './App'

// Routing tests, and the shared App test environment later plans extend (03-02 to 03-05).
// The address decides the screen (D-01); URLs are flat (D-02).

vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')
})

// One stable user object so effects do not rerun on every render.
const harness = vi.hoisted(() => ({
  auth: {
    user: { id: 'test-user', email: 'test@example.com' } as { id: string; email: string } | null,
    profile: null as unknown,
  },
  caLinks: [] as unknown[],
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: harness.auth.user,
    session: null,
    profile: harness.auth.profile,
    loading: false,
    signUp: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}))

type NoRows = { data: null }
type Thenable = { then: (fn: (result: NoRows) => unknown) => unknown }
const noRows = (): Thenable => ({ then: (fn) => fn({ data: null }) })

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      refreshSession: vi.fn(() => new Promise(() => {})),
    },
    rpc: vi.fn((name: string) =>
      Promise.resolve({ data: name === 'list_ca_links' ? harness.caLinks : [], error: null })
    ),
    from: () => ({
      select: () => ({
        eq: () => ({
          single: noRows,
          order: noRows,
          then: (fn: (result: NoRows) => unknown) => fn({ data: null }),
        }),
      }),
    }),
  },
}))

vi.mock('@/lib/api', () => ({
  fetchBatchRiskScore: vi.fn(),
  fetchChecklist: vi.fn(),
  fetchAlerts: vi.fn(),
  fetchFTAAgreements: vi.fn(),
  fetchExportSchemes: vi.fn(),
  fetchBatchFTASavings: vi.fn(),
  fetchCountries: vi.fn(),
  fetchNotificationSettings: vi.fn().mockResolvedValue({ whatsapp_number: null, whatsapp_alerts: false }),
  sendWhatsAppAlert: vi.fn().mockResolvedValue({ success: true, simulated: true }),
  fetchRodtepRate: vi.fn().mockResolvedValue(0.5),
  fetchRodtepRateDetailed: vi.fn().mockResolvedValue({ rate: 0.5, matchType: 'default', matchedHs: null }),
  fetchShipmentLineFigures: vi.fn().mockResolvedValue(new Map()),
  loadFTAAgreements: vi.fn(() => new Promise(() => {})),
}))

import {
  fetchBatchRiskScore,
  fetchChecklist,
  fetchAlerts,
  fetchFTAAgreements,
  fetchExportSchemes,
  fetchBatchFTASavings,
  fetchCountries,
} from '@/lib/api'

beforeEach(() => {
  harness.auth.user = { id: 'test-user', email: 'test@example.com' }
  harness.auth.profile = null
  harness.caLinks = []
  vi.mocked(fetchBatchRiskScore).mockResolvedValue({ results: [] })
  vi.mocked(fetchChecklist).mockResolvedValue({ items: [] })
  vi.mocked(fetchAlerts).mockResolvedValue({ alerts: [] })
  vi.mocked(fetchFTAAgreements).mockResolvedValue({ agreements: [] })
  vi.mocked(fetchExportSchemes).mockResolvedValue({ schemes: [] })
  vi.mocked(fetchCountries).mockResolvedValue({ countries: [] })
  vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [] })
  // A returning user: no onboarding or problem selector overlay on top of the screen.
  localStorage.clear()
})

const nav = () => screen.getByRole('navigation')
const h1 = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })

describe('routing: the address decides the screen', () => {
  it('(a) the bare root ends at /dashboard and shows the Dashboard', async () => {
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
    expect(await h1(/dashboard/i)).toBeInTheDocument()
  })

  it('(b) clicking Risk Score sets the address to /risk', async () => {
    render(<App />)
    fireEvent.click(await within(nav()).findByRole('button', { name: 'Risk Score' }))
    await waitFor(() => expect(window.location.pathname).toBe('/risk'))
    expect(await h1('Compliance Risk Analysis')).toBeInTheDocument()
  })

  it('(c) Back returns to the previous screen', async () => {
    render(<App />)
    fireEvent.click(await within(nav()).findByRole('button', { name: 'Risk Score' }))
    await waitFor(() => expect(window.location.pathname).toBe('/risk'))
    fireEvent.click(within(nav()).getByRole('button', { name: 'Shipments' }))
    await waitFor(() => expect(window.location.pathname).toBe('/shipments'))
    window.history.back()
    await waitFor(() => expect(window.location.pathname).toBe('/risk'))
    expect(await h1('Compliance Risk Analysis')).toBeInTheDocument()
  })

  it('(d) a page opened at /invoices shows Invoices, again after a remount', async () => {
    window.history.pushState(null, '', '/invoices')
    const first = render(<App />)
    expect(await h1(/invoices/i)).toBeInTheDocument()
    first.unmount()
    render(<App />)
    expect(await h1(/invoices/i)).toBeInTheDocument()
    expect(window.location.pathname).toBe('/invoices')
  })

  it('(e) clicking the open screen again adds no history entry', async () => {
    render(<App />)
    fireEvent.click(await within(nav()).findByRole('button', { name: 'Risk Score' }))
    await waitFor(() => expect(window.location.pathname).toBe('/risk'))
    const before = window.history.length
    fireEvent.click(within(nav()).getByRole('button', { name: 'Risk Score' }))
    await new Promise((r) => setTimeout(r, 20))
    expect(window.history.length).toBe(before)
  })

  it('(f) /shipments/abc-123 shows Shipments with Shipments marked current', async () => {
    window.history.pushState(null, '', '/shipments/abc-123')
    render(<App />)
    expect(await h1(/shipments/i)).toBeInTheDocument()
    expect(within(nav()).getByRole('button', { name: 'Shipments' })).toHaveAttribute('aria-current', 'page')
  })

  it('(g) the root keeps its query and hash when it redirects', async () => {
    window.history.pushState(null, '', '/?payment=success#x')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
    expect(window.location.search).toBe('?payment=success')
    expect(window.location.hash).toBe('#x')
  })
})

describe('routing: Not found and the other ways into a screen', () => {
  it.each(['/nowhere', '/invoices/xyz'])('%s shows Not found with one h1 and nothing marked current', async (path) => {
    window.history.pushState(null, '', path)
    render(<App />)
    expect(await h1('Page not found')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(document.querySelectorAll('[aria-current]')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Go to Dashboard' }))
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
    expect(await h1(/dashboard/i)).toBeInTheDocument()
  })

  it('keyboard 2 opens /risk and comma opens /settings', async () => {
    render(<App />)
    await h1(/dashboard/i)
    fireEvent.keyDown(document.body, { key: '2' })
    await waitFor(() => expect(window.location.pathname).toBe('/risk'))
    fireEvent.keyDown(document.body, { key: ',' })
    await waitFor(() => expect(window.location.pathname).toBe('/settings'))
    expect(await h1('Settings')).toBeInTheDocument()
  })

  it('the Settings way back goes to /dashboard', async () => {
    window.history.pushState(null, '', '/settings')
    render(<App />)
    await h1('Settings')
    fireEvent.click(await screen.findByRole('button', { name: /Go to Dashboard/ }))
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
  })
})
