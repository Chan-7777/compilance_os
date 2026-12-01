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

describe('A gated view on a free plan with the paywall enforced (Upgrade as the paywall fallback)', () => {
  it.each([
    ['Invoices', /^Invoices$/i],
    ['My Checklist', /My Checklist/i],
  ])('shows exactly one h1 on %s, not in the top bar, with the blocked-feature message', async (_label, name) => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name }))
    const bar = await screen.findByTestId('top-bar')
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Plans')
    expect(within(bar).queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })
})
