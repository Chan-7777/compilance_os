import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import App from './App'
import { PAGE_HEADER_VIEWS } from '@/components/page-header-views'

// D-21 on the rendered App: the top bar keeps its h1 on every view except the ones
// whose content renders the ds PageHeader (brc-firc in this release), so a page
// never shows two h1s and never shows none.

// Same environment set-up as App.test.tsx: SUPABASE_ENABLED is read at import.
vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')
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

// A query that resolves immediately with no rows, typed without any.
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

describe('PAGE_HEADER_VIEWS', () => {
  it('holds brc-firc and no other view in this release', () => {
    expect(Array.from(PAGE_HEADER_VIEWS)).toEqual(['brc-firc'])
  })
})

describe('App top bar title (D-21)', () => {
  it('shows one h1 in the top bar on the default dashboard view', async () => {
    render(<App />)
    const bar = await screen.findByTestId('top-bar')
    const headings = within(bar).getAllByRole('heading', { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent('Compliance Dashboard')
  })

  it('shows no h1 in the top bar on BRC / FIRC, where the page owns the h1', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: /BRC \/ FIRC/i }))
    const bar = await screen.findByTestId('top-bar')
    await waitFor(() => expect(within(bar).queryAllByRole('heading', { level: 1 })).toHaveLength(0))
  })

  it('keeps the top bar h1 on another view after leaving BRC / FIRC', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    const nav = screen.getByRole('navigation')
    fireEvent.click(within(nav).getByRole('button', { name: /BRC \/ FIRC/i }))
    fireEvent.click(within(nav).getByRole('button', { name: /Shipments/i }))
    const bar = await screen.findByTestId('top-bar')
    await waitFor(() => expect(within(bar).getAllByRole('heading', { level: 1 })).toHaveLength(1))
    expect(within(bar).getByRole('heading', { level: 1 })).toHaveTextContent('Shipments')
  })
})
