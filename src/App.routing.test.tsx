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
  settingsThrows: false,
  caLinksFail: false,
  refreshSearch: [] as string[],
  shipments: [] as unknown[],
  shipmentsFail: false,
}))

vi.mock('@/components/views/Settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/views/Settings')>()
  return {
    ...actual,
    Settings: (props: React.ComponentProps<typeof actual.Settings>) => {
      if (harness.settingsThrows) throw new Error('settings boom')
      return actual.Settings(props)
    },
  }
})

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
      refreshSession: vi.fn(() => {
        harness.refreshSearch.push(window.location.search)
        return new Promise(() => {})
      }),
    },
    rpc: vi.fn((name: string) => {
      if (name === 'list_ca_links' && harness.caLinksFail) return Promise.reject(new Error('network'))
      if (name === 'request_ca_link') {
        harness.caLinks.push({ id: 'l1', client_label: null, requested_email: 'owner@client.com', status: 'pending', added_at: '2026-12-01', decided_at: null, client_company_id: null })
        return Promise.resolve({ data: null, error: null })
      }
      return Promise.resolve({ data: name === 'list_ca_links' ? harness.caLinks : [], error: null })
    }),
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: noRows,
          order: table === 'shipments'
            ? () => ({ then: (fn: (r: unknown) => unknown) => fn(harness.shipmentsFail ? { data: null, error: { message: 'x' } } : { data: harness.shipments, error: null }) })
            : noRows,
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
  harness.settingsThrows = false
  harness.caLinksFail = false
  harness.refreshSearch = []
  harness.shipments = []
  harness.shipmentsFail = false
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
    expect(await h1('Home')).toBeInTheDocument()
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

// Plan 04-02: /shipments/<id> is the shipment's own page (D-06).
const shipRow = { id: 'Ab12-Cd34', name: 'Steel pipes batch 7', product: 'steel', country: 'DE', date: '2026-07-15', status: 'pending', risk_score: 20, hs_code: '7306', gate_status: null }
describe('the shipment page at /shipments/<id> (04-02)', () => {
  const ownerCo = { id: 'test-user', email: 'test@example.com', company_id: 'co-1', role: 'owner', company: { id: 'co-1', name: 'Acme Exports', size: 'small', iec: null, plan: 'free', onboarded_at: '2026-01-01T00:00:00Z' } }
  beforeEach(() => { harness.auth.profile = ownerCo; harness.shipments = [shipRow] })

  it('a mixed-case id opens that shipment and Back returns to the list', async () => {
    window.history.pushState(null, '', '/shipments/Ab12-Cd34')
    render(<App />)
    expect(await h1('Steel pipes batch 7')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to shipments' }))
    await waitFor(() => expect(window.location.pathname).toBe('/shipments'))
    expect(await h1('Shipments')).toBeInTheDocument()
  })

  it('an unknown id reads as not found once loaded', async () => {
    window.history.pushState(null, '', '/shipments/zz-unknown')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 2, name: "We can't find that shipment" })).toBeInTheDocument()
    expect(await h1('Shipments')).toBeInTheDocument()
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
    expect(await h1('Home')).toBeInTheDocument()
  })

  it('keyboard 2 opens /risk and comma opens /settings', async () => {
    render(<App />)
    await h1('Home')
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

describe('links survive the real world (03-02)', () => {
  it('a signed-out visitor at /shipments sees sign-in, then the Shipments screen at the same address', async () => {
    harness.auth.user = null
    window.history.pushState(null, '', '/shipments')
    const view = render(<App />)
    await waitFor(() => expect(screen.queryByTestId('app-container')).toBeNull())
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).toBeNull()
    expect(window.location.pathname).toBe('/shipments')
    harness.auth.user = { id: 'test-user', email: 'test@example.com' }
    view.rerender(<App />)
    expect(await h1(/shipments/i)).toBeInTheDocument()
    expect(window.location.pathname).toBe('/shipments')
  })

  it.each(['/cbam-check', '/?public=cbam'])('signed out at %s shows the public checker without app chrome', async (url) => {
    harness.auth.user = null
    window.history.pushState(null, '', url)
    render(<App />)
    expect(await h1('Is your EU export subject to CBAM?')).toBeInTheDocument()
    expect(screen.queryByTestId('app-container')).toBeNull()
  })

  it('/?payment=success reaches the session refresh with the query still on the address', async () => {
    window.history.pushState(null, '', '/?payment=success&plan=growth')
    render(<App />)
    await waitFor(() => expect(harness.refreshSearch).toHaveLength(1))
    expect(harness.refreshSearch[0]).toContain('payment=success')
  })
})

describe('a crash, the drawer and Go to Settings (03-02)', () => {
  it('a crashed screen does not follow the user to the next screen', async () => {
    harness.settingsThrows = true
    window.history.pushState(null, '', '/settings')
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<App />)
    expect(await screen.findByText(/Something went wrong in settings/)).toBeInTheDocument()
    fireEvent.click(within(nav()).getByRole('button', { name: 'Risk Score' }))
    expect(await h1('Compliance Risk Analysis')).toBeInTheDocument()
    expect(screen.queryByText(/Something went wrong/)).toBeNull()
    spy.mockRestore()
  })

  it('Back closes the phone drawer', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 })
    try {
      render(<App />)
      await h1('Home')
      fireEvent.click(await screen.findByRole('button', { name: 'Open menu' }))
      fireEvent.click(within(nav()).getByRole('button', { name: 'Risk Score' }))
      await waitFor(() => expect(window.location.pathname).toBe('/risk'))
      await waitFor(() => expect(nav().style.left).toBe('-228px'))
      fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
      await waitFor(() => expect(nav().style.left).toBe('0px'))
      window.history.back()
      await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
      await waitFor(() => expect(nav().style.left).toBe('-228px'))
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: original })
    }
  })

  it.each([['/alerts', 'Settings', '/settings'], ['/checklist', 'Shipments', '/shipments']])('the empty %s screen has a Go to %s button that opens %s', async (path, label, target) => {
    // The checklist reads the company's shipments, which needs a loaded profile.
    if (path === '/checklist') harness.auth.profile = { id: 'test-user', email: 'test@example.com', company_id: 'co-1', role: 'member', company: null }
    window.history.pushState(null, '', path)
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: `Go to ${label}` }))
    await waitFor(() => expect(window.location.pathname).toBe(target))
  })
})

// Plan 03-04: a CA account is one that holds or has requested CA links (D-06); each role has one place for CA links (D-07).
const ownerProfile = {
  id: 'test-user', email: 'test@example.com', company_id: 'co-1', role: 'owner',
  company: { id: 'co-1', name: 'Acme Exports', size: 'small', iec: null, plan: 'free', onboarded_at: '2026-01-01T00:00:00Z' },
}
const caItem = () => within(nav()).queryByRole('button', { name: 'CA Dashboard' })

describe('who sees CA Dashboard and the Accountant access tab (03-04)', () => {
  beforeEach(() => { harness.auth.profile = ownerProfile })

  it('an owner with no links has no CA Dashboard item and keeps the Accountant access tab', async () => {
    window.history.pushState(null, '', '/settings')
    render(<App />)
    expect(await screen.findByRole('tab', { name: 'Accountant access' })).toBeInTheDocument()
    expect(caItem()).toBeNull()
  })

  it('an account holding a pending link sees CA Dashboard under HOME and keeps the Accountant access tab until the role is answered', async () => {
    harness.caLinks = [{ id: 'l1', status: 'pending' }]
    window.history.pushState(null, '', '/settings')
    render(<App />)
    await h1('Settings')
    const item = await within(nav()).findByRole('button', { name: 'CA Dashboard' })
    expect(within(screen.getByRole('group', { name: 'HOME' })).getByRole('button', { name: 'CA Dashboard' })).toBe(item)
    expect(screen.getByRole('tab', { name: 'Accountant access' })).toBeInTheDocument()
  })

  it('opening /ca-dashboard with no links shows the screen, and the first request surfaces the sidebar item', async () => {
    window.history.pushState(null, '', '/ca-dashboard')
    render(<App />)
    expect(await h1('Clients')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(caItem()).toBeNull()
    fireEvent.change(await screen.findByLabelText('Client email'), { target: { value: 'owner@client.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Request access' }))
    expect(await within(nav()).findByRole('button', { name: 'CA Dashboard' })).toBeInTheDocument()
  })

  it('a rejected link read hides CA Dashboard and keeps the exporter Accountant access tab', async () => {
    harness.caLinksFail = true
    window.history.pushState(null, '', '/settings')
    render(<App />)
    expect(await screen.findByRole('tab', { name: 'Accountant access' })).toBeInTheDocument()
    expect(caItem()).toBeNull()
  })
})

describe('Paywall off', () => {
  it('SC4: no lock mark anywhere in the sidebar and Invoices opens its real screen', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    const nav = within(screen.getByRole('navigation'))
    expect(nav.queryAllByRole('button', { name: /not in your plan/i })).toHaveLength(0)
    fireEvent.click(nav.getByRole('button', { name: /^Invoices/i }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Invoices' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Not in your plan' })).not.toBeInTheDocument()
  })
})
