// The five views below used to look the company up themselves
// (auth.getUser() -> user_profiles) and, on any failure, show an empty state,
// zero totals or an endless spinner. They now take companyId from App, like
// RoDTEPCalculator, and a failed load shows an error.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const { results } = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'in', 'not', 'order', 'limit', 'single']) b[m] = () => b
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      Promise.resolve(results[table] ?? { data: [], error: null }).then(ok, fail)
    return b
  }
  return {
    supabase: {
      from: (table: string) => builder(table),
      // A lookup through here must not be needed any more.
      auth: { getUser: () => Promise.resolve({ data: { user: null }, error: null }) },
    },
  }
})

vi.mock('@/lib/api', () => ({
  fetchShipmentLineFigures: () => Promise.resolve(new Map()),
  sendWhatsAppOutreach: vi.fn(),
  estimateEmissions: vi.fn(),
}))

import { IGSTTracker } from './IGSTTracker'
import { BRCFIRCTracker } from './BRCFIRCTracker'
import { LicenseTracker } from './LicenseTracker'
import { CBAMReadiness } from './CBAMReadiness'
import { CADashboard } from './CADashboard'

const failed = { data: null, error: { message: 'permission denied' } }

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
})

describe('IGSTTracker', () => {
  it('shows an error, not "No IGST claims yet", when the claims load fails', async () => {
    results.igst_claims = failed
    render(<IGSTTracker companyId="co-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/no igst claims yet/i)).toBeNull()
    expect(screen.queryByText(/loading claims/i)).toBeNull()
    expect(screen.queryByText(/total igst paid/i)).toBeNull()
  })

  it('asks for a company profile instead of spinning when there is no company', async () => {
    render(<IGSTTracker companyId={null} />)
    expect(await screen.findByText(/complete your company profile/i)).toBeInTheDocument()
    expect(screen.queryByText(/loading claims/i)).toBeNull()
  })

  it('still shows the empty state when the load succeeds with no rows', async () => {
    render(<IGSTTracker companyId="co-1" />)
    expect(await screen.findByText(/no igst claims yet/i)).toBeInTheDocument()
  })
})

describe('BRCFIRCTracker', () => {
  it('shows an error, not empty records or zero totals, when the load fails', async () => {
    results.brc_firc_records = failed
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/no brc \/ firc records yet/i)).toBeNull()
    expect(screen.queryByText(/loading records/i)).toBeNull()
    expect(screen.queryByText(/total invoiced/i)).toBeNull()
  })

  it('asks for a company profile instead of spinning when there is no company', async () => {
    render(<BRCFIRCTracker companyId={null} />)
    expect(await screen.findByText(/complete your company profile/i)).toBeInTheDocument()
    expect(screen.queryByText(/loading records/i)).toBeNull()
  })

  it('still shows the empty state when the load succeeds with no rows', async () => {
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText(/no brc \/ firc records yet/i)).toBeInTheDocument()
  })
})

describe('LicenseTracker', () => {
  it('shows an error, not "No AA licenses yet", when the AA load fails', async () => {
    results.aa_licenses = failed
    render(<LicenseTracker companyId="co-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/no aa licenses yet/i)).toBeNull()
    expect(screen.queryByText(/loading licenses/i)).toBeNull()
  })

  it('shows an error, not "No EPCG licenses yet", when the EPCG load fails', async () => {
    results.epcg_licenses = failed
    render(<LicenseTracker companyId="co-1" />)
    // AA loaded fine; its empty state is honest.
    expect(await screen.findByText(/no aa licenses yet/i)).toBeInTheDocument()
    screen.getByRole('button', { name: /epcg licenses/i }).click()
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/no epcg licenses yet/i)).toBeNull()
  })

  it('asks for a company profile instead of spinning when there is no company', async () => {
    render(<LicenseTracker companyId={null} />)
    expect(await screen.findByText(/complete your company profile/i)).toBeInTheDocument()
    expect(screen.queryByText(/loading licenses/i)).toBeNull()
  })
})

describe('CBAMReadiness', () => {
  it('shows an error, not "No shipments with HS codes yet", when the load fails', async () => {
    results.shipments = failed
    render(<CBAMReadiness product="Steel" companyId="co-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/no shipments with hs codes yet/i)).toBeNull()
    expect(screen.queryByText(/classifying your hs codes/i)).toBeNull()
  })

  it('asks for a company profile when there is no company', async () => {
    render(<CBAMReadiness product="Steel" companyId={null} />)
    expect(await screen.findByText(/complete your company profile/i)).toBeInTheDocument()
    expect(screen.queryByText(/no shipments with hs codes yet/i)).toBeNull()
  })

  it('still shows the empty state when the load succeeds with no rows', async () => {
    render(<CBAMReadiness product="Steel" companyId="co-1" />)
    expect(await screen.findByText(/no shipments with hs codes yet/i)).toBeInTheDocument()
  })
})

describe('CADashboard', () => {
  it('shows an error, not "No clients linked yet", when the client list fails', async () => {
    results.ca_relationships = failed
    render(<CADashboard companyId="ca-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/no clients linked yet/i)).toBeNull()
    expect(screen.queryByText(/loading clients/i)).toBeNull()
  })

  it('shows an error, not ₹0 unclaimed, when client shipments fail to load', async () => {
    results.ca_relationships = { data: [{ id: 'r1', client_company_id: 'c1', client_label: null }], error: null }
    results.companies = { data: [{ id: 'c1', name: 'Client One', plan: 'free' }], error: null }
    results.shipments = failed
    render(<CADashboard companyId="ca-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/total unclaimed rodtep/i)).toBeNull()
  })

  it('asks for a company profile when there is no company', async () => {
    render(<CADashboard companyId={null} />)
    expect(await screen.findByText(/complete your company profile/i)).toBeInTheDocument()
    expect(screen.queryByText(/no clients linked yet/i)).toBeNull()
    expect(screen.queryByText(/loading clients/i)).toBeNull()
  })

  it('still shows the empty state when the load succeeds with no links', async () => {
    render(<CADashboard companyId="ca-1" />)
    expect(await screen.findByText(/no clients linked yet/i)).toBeInTheDocument()
  })
})

// Run 3b: a CA link could name any company without its consent, so adding
// clients is paused until the client can approve. Existing links still work.
describe('CADashboard: adding clients is paused', () => {
  it('offers no email field or Add client button, and says why', async () => {
    render(<CADashboard companyId="ca-1" />)
    expect(await screen.findByText(/no clients linked yet/i)).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/exporter@company\.com/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /add client/i })).toBeNull()
    expect(screen.getByText(/adding clients is paused/i)).toBeInTheDocument()
    expect(screen.queryByText(/add your first client above/i)).toBeNull()
  })

  it('still lists an existing client with Remove', async () => {
    results.ca_relationships = { data: [{ id: 'r1', client_company_id: 'c1', client_label: null }], error: null }
    results.companies = { data: [{ id: 'c1', name: 'Client One', plan: 'free' }], error: null }
    render(<CADashboard companyId="ca-1" />)
    expect(await screen.findByText('Client One')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument()
  })
})
