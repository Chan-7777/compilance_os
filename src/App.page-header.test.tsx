import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import App from './App'
import { PAGE_HEADER_VIEWS } from '@/components/page-header-views'
import { PAGE_TITLES } from '@/components/page-titles'
import type { ViewType } from '@/types'
import { ds } from '@theme/ds'
import { colors } from '@theme/index'

// D-21 on the rendered App: the top bar keeps its h1 on every view except the ones
// whose content renders the ds PageHeader (every member of PAGE_HEADER_VIEWS), so a
// page never shows two h1s and never shows none. The per-view cases iterate
// PAGE_HEADER_VIEWS itself, so a view a later plan adds is checked with no edit here.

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

// Sidebar button names, copied from Sidebar.tsx. A PAGE_HEADER_VIEWS member without an
// entry here fails a test below instead of being skipped.
const NAV_LABEL: Partial<Record<ViewType, string>> = {
  dashboard: 'Dashboard',
  checklist: 'My Checklist',
  alerts: 'Regulatory Updates',
  risk: 'Risk Score',
  fta: 'Trade Deals',
  rodtep: 'RoDTEP Recovery',
  shipments: 'Shipments',
  invoices: 'Invoices',
  masters: 'Masters',
  'doc-review': 'Document Review',
  'contract-review': 'Contract Review',
  'eu-compliance': 'EU Compliance',
  'ca-dashboard': 'CA Dashboard',
  'label-validator': 'Label Checker',
  'igst-tracker': 'IGST Refunds',
  'brc-firc': 'BRC / FIRC',
  'license-tracker': 'AA & EPCG',
  upgrade: 'Upgrade',
  settings: 'Settings',
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

describe('PAGE_HEADER_VIEWS', () => {
  it('contains brc-firc', () => {
    expect(PAGE_HEADER_VIEWS.has('brc-firc')).toBe(true)
  })

  it('never holds the dashboard views (D-18: the dashboard top bar owns its h1)', () => {
    expect(PAGE_HEADER_VIEWS.has('dashboard')).toBe(false)
    expect(PAGE_HEADER_VIEWS.has('ca-dashboard')).toBe(false)
  })

  it.each(Array.from(PAGE_HEADER_VIEWS))('has a sidebar label in this test for member %s', (view) => {
    expect(NAV_LABEL[view], `add a NAV_LABEL entry for ${view}`).toBeTruthy()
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

  it('keeps the top bar h1 on another view after leaving a PageHeader view', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    const nav = screen.getByRole('navigation')
    fireEvent.click(within(nav).getByRole('button', { name: /BRC \/ FIRC/i }))
    // The first view that is not a PageHeader view (and not a dashboard or upgrade), so the case
    // needs no edit when risk, fta and label-validator join PAGE_HEADER_VIEWS.
    // Once every other view is a PageHeader view (end of B-3), the dashboard is the view that keeps the top bar title.
    const skip = new Set<ViewType>(['dashboard', 'ca-dashboard', 'upgrade'])
    const view = (Object.keys(NAV_LABEL) as ViewType[]).find(v => !PAGE_HEADER_VIEWS.has(v) && !skip.has(v)) ?? 'dashboard'
    fireEvent.click(within(nav).getByRole('button', { name: new RegExp(`^${escapeRegExp(NAV_LABEL[view] ?? '')}$`, 'i') }))
    const bar = await screen.findByTestId('top-bar')
    await waitFor(() => expect(within(bar).getAllByRole('heading', { level: 1 })).toHaveLength(1))
    expect(within(bar).getByRole('heading', { level: 1 })).toHaveTextContent(PAGE_TITLES[view])
  })
})

// The same rule on the whole page, not only in the top bar: for every view whose content
// renders the ds PageHeader, that header is the page's one h1, it reads the shared title
// (D-27) and the top bar leaves its title out. The fallback of a crashed screen also
// carries the title, so the crash text is ruled out explicitly.
describe.each(Array.from(PAGE_HEADER_VIEWS))('App on the PageHeader view %s (D-21, D-27)', (view) => {
  async function openView() {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    const label = NAV_LABEL[view]
    expect(label, `add a NAV_LABEL entry for ${view}`).toBeTruthy()
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: new RegExp(escapeRegExp(label ?? ''), 'i') }))
    return screen.findByRole('heading', { level: 1, name: PAGE_TITLES[view] })
  }

  it('shows exactly one h1, with the shared title, and it is not in the top bar', async () => {
    const heading = await openView()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toBe(heading)
    expect(h1s[0]).toHaveTextContent(PAGE_TITLES[view])
    expect(within(screen.getByTestId('top-bar')).queryAllByRole('heading', { level: 1 })).toHaveLength(0)
    expect(screen.queryByText(/Something went wrong/)).toBeNull()
  })
})

describe('App on the live BRC / FIRC screen (D-21)', () => {
  const DESCRIPTION = 'Record each BRC or FIRC and see what is still waiting to be realised.'

  it('shows the one-line description from the page header and no "Tracker" heading', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByTestId('app-container')).toBeInTheDocument())
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: /BRC \/ FIRC/i }))
    await screen.findByRole('heading', { level: 1, name: 'BRC / FIRC' })
    expect(screen.getByText(DESCRIPTION)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /BRC \/ FIRC Tracker/ })).toBeNull()
  })
})

describe('App keeps the top bar h1 as the only h1 on the dashboard (D-18, D-21)', () => {
  it('has exactly one h1 on the dashboard, in the top bar', async () => {
    render(<App />)
    const bar = await screen.findByTestId('top-bar')
    expect(within(bar).getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(within(bar).getByRole('heading', { level: 1 })).toHaveTextContent('Compliance Dashboard')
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
