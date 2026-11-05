import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import App from './App'
import { PAGE_HEADER_VIEWS } from '@/components/page-header-views'
import { ds } from '@theme/ds'
import { colors } from '@theme/index'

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

// The same rule on the whole page, not only in the top bar: the BRC / FIRC
// screen is the live ds view, so its page header is the page's one h1 and the
// top bar leaves its title out (plan 02.1-10).
describe('App on the live BRC / FIRC screen (D-21)', () => {
  const DESCRIPTION = 'Record each BRC or FIRC and see what is still waiting to be realised.'

  async function openBrc() {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: /BRC \/ FIRC/i }))
    return screen.findByRole('heading', { level: 1, name: 'BRC / FIRC' })
  }

  it('shows exactly one h1, "BRC / FIRC", and it is not in the top bar', async () => {
    const heading = await openBrc()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toBe(heading)
    expect(h1s[0]).toHaveTextContent(/^BRC \/ FIRC$/)
    expect(within(screen.getByTestId('top-bar')).queryAllByRole('heading', { level: 1 })).toHaveLength(0)
    expect(screen.queryByRole('heading', { name: /BRC \/ FIRC Tracker/ })).toBeNull()
  })

  it('shows the one-line description from the page header', async () => {
    await openBrc()
    expect(screen.getByText(DESCRIPTION)).toBeInTheDocument()
  })
})

describe('App keeps the top bar h1 as the only h1 on other views (D-21)', () => {
  it('has exactly one h1 on the dashboard, in the top bar', async () => {
    render(<App />)
    const bar = await screen.findByTestId('top-bar')
    expect(within(bar).getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('has exactly one h1 on IGST Refunds, in the top bar', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: /IGST Refunds/i }))
    const bar = await screen.findByTestId('top-bar')
    await waitFor(() => expect(within(bar).getByRole('heading', { level: 1 })).toHaveTextContent('IGST Refunds'))
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })
})

describe('App chrome colours on the design system', () => {
  it('draws the mobile drawer backdrop in the scrim colour', async () => {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 500 })
    try {
      const { container } = render(<App />)
      fireEvent.click(await screen.findByRole('button', { name: 'Open menu' }))
      const backdrop = Array.from(container.querySelectorAll<HTMLElement>('div')).find(
        (d) => d.style.position === 'fixed' && d.style.zIndex === '150',
      )
      expect(backdrop).toBeDefined()
      const probe = document.createElement('div')
      probe.style.backgroundColor = `${ds.colors.scrim}80`
      expect(backdrop?.style.backgroundColor).toBe(probe.style.backgroundColor)
      expect(backdrop?.style.backgroundColor).not.toBe('')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: original })
    }
  })

  it('sets the footer disclaimer in the muted text colour with its wording unchanged', async () => {
    render(<App />)
    const footer = await screen.findByText(/informational guidance only/i)
    expect(footer).toHaveStyle({ color: colors.textMuted })
    expect(footer).toHaveTextContent(
      'ComplianceOS provides informational guidance only — not legal, tax, or trade advice. Always consult a qualified professional.',
    )
  })
})
