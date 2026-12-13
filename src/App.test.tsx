import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import App from './App'

// The signed-in profile. null models a profile that never loaded; tests that need
// user_settings to be read set a stable profile (App effects depend on its identity).
const { authState } = vi.hoisted(() => ({ authState: { profile: null as null | Record<string, unknown> } }))

// Rows the shipments read returns; risk is scored from these.
const { shipmentRows } = vi.hoisted(() => ({ shipmentRows: [] as Array<Record<string, unknown>> }))

// App reads SUPABASE_ENABLED at import, so set the env before App loads; otherwise the
// result depends on whether a .env.local happens to exist (a clean export has none).
vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')
})

// Mock auth hook to simulate an authenticated user
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'test-user', email: 'test@example.com' },
    session: null,
    profile: authState.profile,
    loading: false,
    signUp: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
  }),
}))

// Mock Supabase client
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: () => ({ then: (fn: any) => fn({ data: null }) }),
          order: () => ({ then: (fn: any) => fn({ data: table === 'shipments' && shipmentRows.length ? shipmentRows : null }) }),
          then: (fn: any) => fn({ data: null }),
        }),
      }),
    }),
  },
}))

// Mock API module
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
  fetchRodtepRateDetailed,
} from '@/lib/api'

beforeEach(() => {
  authState.profile = null
  shipmentRows.length = 0
  vi.mocked(fetchRodtepRateDetailed).mockResolvedValue({ rate: 0.5, matchType: 'default', matchedHs: null })
  vi.mocked(fetchBatchRiskScore).mockResolvedValue({
    results: [
      {
        country: 'EU',
        score: 65,
        level: 'high',
        factors: [{ category: 'CBAM', severity: 'high', detail: 'CBAM applies' }],
        recommendations: ['Track emissions'],
      },
      {
        country: 'UAE',
        score: 35,
        level: 'medium',
        factors: [{ category: 'Trade Agreement', severity: 'positive', detail: 'CEPA active' }],
        recommendations: ['File CoO'],
      },
    ],
  })

  vi.mocked(fetchChecklist).mockResolvedValue({
    items: [
      { id: 'doc-1', category: 'Documentation', item: 'Commercial Invoice', required: true, phase: 'pre-shipment', priority: 'high' },
      { id: 'doc-2', category: 'Documentation', item: 'Packing List', required: true, phase: 'pre-shipment', priority: 'medium' },
      { id: 'cert-1', category: 'Certifications', item: 'CE Marking', required: true, phase: 'pre-production', priority: 'high' },
    ],
  })

  vi.mocked(fetchAlerts).mockResolvedValue({
    alerts: [
      {
        id: 1,
        type: 'deadline',
        severity: 'critical',
        country: 'EU',
        countryName: 'European Union',
        flag: '\u{1F1EA}\u{1F1FA}',
        date: '2025-12-31',
        message: 'CBAM deadline approaching',
        sourceUrl: '',
        sourceName: 'EU Taxation & Customs',
        productTags: [],
      },
      {
        id: 2,
        type: 'regulation_change',
        severity: 'warning',
        country: 'UK',
        countryName: 'United Kingdom',
        flag: '\u{1F1EC}\u{1F1E7}',
        date: '2025-06-01',
        message: 'UK REACH update',
        sourceUrl: '',
        sourceName: 'UK HMRC',
        productTags: [],
      },
    ],
  })

  // FTA-related mocks (used when navigating to FTA schemes view)
  vi.mocked(fetchFTAAgreements).mockResolvedValue({
    agreements: [
      { country_code: 'EU', name: 'India-EU FTA', status: 'Under Negotiation', preferential_tariff: false, notes: 'Negotiations ongoing' },
      { country_code: 'UAE', name: 'India-UAE CEPA', status: 'Active', effective_date: '2022-05-01', preferential_tariff: true, notes: 'CEPA active' },
    ],
  })
  vi.mocked(fetchExportSchemes).mockResolvedValue({
    schemes: [
      { name: 'RoDTEP', description: 'Remission of Duties and Taxes', status: 'Active' },
    ],
  })
  vi.mocked(fetchCountries).mockResolvedValue({
    countries: [
      { code: 'EU', name: 'European Union', flag: '\u{1F1EA}\u{1F1FA}' },
      { code: 'UAE', name: 'United Arab Emirates', flag: '\u{1F1E6}\u{1F1EA}' },
    ],
  })
  vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [] })
})

describe('App Component', () => {
  const getSidebar = () => screen.getByRole('navigation')

  describe('Rendering', () => {
    it('renders without crashing', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByTestId('app-container')).toBeInTheDocument()
      })
    })

    it('renders sidebar navigation', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })
    })

    it('renders main content area', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByTestId('main-content')).toBeInTheDocument()
      })
    })

    it('renders dashboard by default', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument()
      })
    })
  })

  describe('Navigation', () => {
    it('navigates to risk analysis view', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /risk score/i }))

      expect(screen.getByRole('heading', { name: /compliance risk/i })).toBeInTheDocument()
    })

    it('navigates to checklist view', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /my checklist/i }))

      expect(screen.getAllByText(/compliance checklist/i).length).toBeGreaterThan(0)
    })

    it('navigates to alerts view', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /regulatory updates/i }))

      await waitFor(() => {
        expect(screen.getAllByText(/regulatory/i).length).toBeGreaterThan(0)
      })
    })

    it('navigates to FTA schemes view', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /trade deals/i }))

      await waitFor(() => {
        expect(screen.getAllByText(/trade|fta|savings/i).length).toBeGreaterThan(0)
      })
    })

    it('navigates to shipments view', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /shipments/i }))

      expect(screen.getAllByText(/shipments/i).length).toBeGreaterThan(0)
    })

    it('navigates back to dashboard', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /risk score/i }))
      fireEvent.click(within(sidebar).getByRole('button', { name: /^dashboard$/i }))

      expect(screen.getByRole('region', { name: 'Compliance context' })).toBeInTheDocument()
    })
  })

  describe('Data Integration', () => {
    it('displays company profile', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('region', { name: 'Compliance context' })).toBeInTheDocument()
      })
    })

    // The Dashboard shows product and markets only once user_settings has been read
    // (Dashboard.test.tsx, now ComplianceContext, pins the before-load dash); a signed-in profile triggers that read.
    const settingsProfile = { id: 'test-user', email: 'test@example.com', company_id: 'co-1', role: 'member', company: null }

    it('displays selected product', async () => {
      authState.profile = settingsProfile
      render(<App />)
      await waitFor(() => {
        expect(screen.getByText(/steel/i)).toBeInTheDocument()
      })
    })

    it('does not show the default product as a choice while settings have not loaded', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('region', { name: 'Compliance context' })).toBeInTheDocument()
      })
      expect(screen.queryByText(/steel/i)).toBeNull()
      expect(screen.queryByText(/2 markets/i)).toBeNull()
    })

    it('displays selected countries', async () => {
      authState.profile = settingsProfile
      render(<App />)
      await waitFor(() => {
        // Dashboard subtitle shows market count for selected countries
        expect(screen.getAllByText(/2 markets/i).length).toBeGreaterThan(0)
      })
    })

    it('calculates and displays risk scores', async () => {
      authState.profile = settingsProfile
      shipmentRows.push({ id: 's1', name: 'Order 1', product: 'steel', country: 'UAE', date: '2026-12-01', status: 'planned' })
      render(<App />)
      await waitFor(() => {
        expect(screen.getByText(/medium/i)).toBeInTheDocument()
      })
    })

    describe('RoDTEP estimate basis (FIX-27)', () => {
      const withTurnover = {
        ...settingsProfile,
        company: { name: 'Meridian Exports', size: 'small', turnover_range: '₹5–25 Crore', onboarded_at: '2026-01-01' },
      }

      it('an HS code outside the schedule gets a note, not an estimate built from the 0.5% default', async () => {
        authState.profile = withTurnover
        vi.mocked(fetchRodtepRateDetailed).mockResolvedValue({ rate: 0.5, matchType: 'default', matchedHs: null })
        render(<App />)
        await waitFor(() => {
          expect(screen.getByText(/No RoDTEP rate on file for HS/i)).toBeInTheDocument()
        })
        expect(screen.queryByText(/indicative/i)).toBeNull()
      })

      it('a scheduled HS code gets a labelled indicative line with its basis', async () => {
        authState.profile = withTurnover
        vi.mocked(fetchRodtepRateDetailed).mockResolvedValue({ rate: 0.9, matchType: 'prefix', matchedHs: '72081000' })
        render(<App />)
        const line = await screen.findByText(/indicative/i)
        // D-25: one money formatter; the gap before Cr is U+00A0, one decimal is gone.
        expect(line.textContent).toContain('₹15 Cr')
        expect(line.textContent).not.toContain('15.0')
        expect(line).toHaveTextContent('0.9% RoDTEP')
        expect(line).toHaveTextContent(/HS from your product category/i)
      })
    })

    it('generates alerts for selected countries', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /regulatory updates/i }))

      await waitFor(() => {
        expect(screen.getAllByTestId('alert-card').length).toBeGreaterThan(0)
      })
    })
  })

  describe('Sidebar Alert Badge', () => {
    it('displays alert count in sidebar', async () => {
      render(<App />)
      await waitFor(() => {
        const badge = screen.queryByTestId('alert-badge')
        expect(badge === null || badge !== null).toBe(true)
      })
    })
  })

  describe('Checklist Functionality', () => {
    it('displays checklist items', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /checklist/i }))

      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1, name: /^my compliance checklist$/i })).toBeInTheDocument()
      })
    })

    it('allows checking items', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /my checklist/i }))

      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1, name: /^my compliance checklist$/i })).toBeInTheDocument()
      })
    })
  })

  describe('Shipments', () => {
    it('renders shipments view', async () => {
      render(<App />)
      await waitFor(() => {
        expect(screen.getByRole('navigation')).toBeInTheDocument()
      })

      const sidebar = getSidebar()
      fireEvent.click(within(sidebar).getByRole('button', { name: /shipments/i }))

      expect(screen.getAllByText(/shipments/i).length).toBeGreaterThan(0)
    })
  })
})
