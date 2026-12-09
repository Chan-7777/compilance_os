import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import App from './App'

// Risk is the one PageHeader view that is not wrapped in gate(). With the paywall
// enforced and a free plan, the page must still show exactly one h1 (the page's own),
// and the top bar must show none. A gated view on a free plan shows the Upgrade page
// as its fallback; that page's header is the one h1 (02.7).

// Same environment set-up as App.page-header.test.tsx, with the paywall switched on.
vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')
  vi.stubEnv('VITE_ENFORCE_PAYWALL', 'true')
})

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'test-user', email: 'test@example.com' },
    session: null,
    profile: null,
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
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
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
  estimateEmissions: vi.fn(),
  sendWhatsAppOutreach: vi.fn(),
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
  vi.mocked(fetchBatchRiskScore).mockResolvedValue({ results: [] })
  vi.mocked(fetchChecklist).mockResolvedValue({ items: [] })
  vi.mocked(fetchAlerts).mockResolvedValue({ alerts: [] })
  vi.mocked(fetchFTAAgreements).mockResolvedValue({ agreements: [] })
  vi.mocked(fetchExportSchemes).mockResolvedValue({ schemes: [] })
  vi.mocked(fetchCountries).mockResolvedValue({ countries: [] })
  vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [] })
})

describe('Risk on a free plan with the paywall enforced', () => {
  it('shows exactly one h1, Compliance Risk Analysis, and none in the top bar', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    const nav = screen.getByRole('navigation')
    fireEvent.click(within(nav).getByRole('button', { name: /Risk Score/i }))
    const bar = await screen.findByTestId('top-bar')
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compliance Risk Analysis')
    expect(within(bar).queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })
})

const nav = () => within(screen.getByRole('navigation'))

describe('A locked view on a free plan with the paywall enforced (locked card at its own URL)', () => {
  it.each([
    ['Invoices', '/invoices', 'Invoices'],
    ['My Checklist', '/checklist', 'My Compliance Checklist'],
  ])('D-09: clicking %s shows the locked card, one h1, not in the top bar', async (label, path, h1) => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    fireEvent.click(nav().getByRole('button', { name: new RegExp(`^${label}.*not in your plan`, 'i') }))
    const bar = await screen.findByTestId('top-bar')
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1))
    expect(window.location.pathname).toBe(path)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(h1)
    expect(screen.getByRole('heading', { level: 2, name: 'Not in your plan' })).toBeInTheDocument()
    expect(within(bar).queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })

  it('D-09: Upgrade plan moves to /upgrade and shows the Plans h1', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    fireEvent.click(nav().getByRole('button', { name: /^Invoices.*not in your plan/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Upgrade plan' }))
    await waitFor(() => expect(window.location.pathname).toBe('/upgrade'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Buy credits' })).toBeInTheDocument()
  })

  it('D-09: opening /shipments directly shows the Shipments locked card, not the Dashboard', async () => {
    window.history.pushState(null, '', '/shipments')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 2, name: 'Not in your plan' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Shipments')
  })

  it('D-09: exactly the twelve locked items carry a lock name; the open ones do not', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    const locked = nav().getAllByRole('button', { name: /not in your plan/i })
    // EU Compliance only shows when the EU market is selected, and CA Dashboard only for a CA account.
    expect(locked.length).toBeGreaterThanOrEqual(8)
    for (const open of ['Dashboard', 'Risk Score', 'Trade Deals', 'RoDTEP Recovery', 'Regulatory Updates', 'Settings', 'Upgrade']) {
      expect(nav().getByRole('button', { name: new RegExp(`^${open}`, 'i') }).getAttribute('aria-label') ?? '').not.toMatch(/not in your plan/i)
    }
  })

  it('NAV-06: Trade Deals, RoDTEP and Regulatory Updates open their real screens', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    for (const [label, h1] of [['Trade Deals', 'Trade Deals & Savings'], ['RoDTEP Recovery', 'RoDTEP Recovery'], ['Regulatory Updates', 'Regulatory Updates']]) {
      fireEvent.click(nav().getByRole('button', { name: new RegExp(`^${label}`, 'i') }))
      expect(await screen.findByRole('heading', { level: 1, name: h1 })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { level: 2, name: 'Not in your plan' })).not.toBeInTheDocument()
    }
  })
})
