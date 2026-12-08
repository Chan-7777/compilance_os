// The five views below used to look the company up themselves
// (auth.getUser() -> user_profiles) and, on any failure, show an empty state,
// zero totals or an endless spinner. They now take companyId from App, like
// RoDTEPCalculator, and a failed load shows an error.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const { results, tablesRead } = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
  // Every table a view asked for, so a test can show that no read happened.
  tablesRead: [] as string[],
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    tablesRead.push(table)
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'in', 'not', 'order', 'limit', 'single']) b[m] = () => b
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      Promise.resolve(results[table] ?? { data: [], error: null }).then(ok, fail)
    return b
  }
  return {
    supabase: {
      from: (table: string) => builder(table),
      rpc: (fn: string) => Promise.resolve(results[`rpc:${fn}`] ?? { data: [], error: null }),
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
import { CAHome } from '../ca/CAHome'

const failed = { data: null, error: { message: 'permission denied' } }

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
  tablesRead.length = 0
})

describe('IGSTTracker', () => {
  it('shows an error, not "No IGST claims yet" or zero totals, when the claims load fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.igst_claims = failed
    render(<IGSTTracker companyId="co-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't load/i)
    expect(screen.queryByText(/no igst claims yet/i)).toBeNull()
    expect(screen.queryByText(/loading claims/i)).toBeNull()
    expect(screen.queryByText(/total igst paid/i)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(document.querySelector('.ds-stats__cell')).toBeNull()
    // The database's own words stay in the console.
    expect(screen.getByRole('alert')).not.toHaveTextContent(/permission denied/i)
    expect(screen.getByRole('button', { name: 'Retry loading' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'IGST Refunds' })).toBeInTheDocument()
  })

  it('asks for a company profile instead of spinning, and reads nothing, when there is no company', async () => {
    render(<IGSTTracker companyId={null} />)
    expect(await screen.findByText(/complete your company profile/i)).toBeInTheDocument()
    expect(screen.queryByText(/loading claims/i)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(tablesRead).toEqual([])
  })

  it('still shows the empty state when the load succeeds with no rows', async () => {
    render(<IGSTTracker companyId="co-1" />)
    expect(await screen.findByText(/no igst claims yet/i)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add IGST claim' }).length).toBeGreaterThan(0)
  })
})

describe('BRCFIRCTracker', () => {
  it('shows an error, not empty records or zero totals, when the load fails', async () => {
    results.brc_firc_records = failed
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't load/i)
    expect(screen.queryByText(/no brc \/ firc records yet/i)).toBeNull()
    expect(screen.queryByText(/loading records/i)).toBeNull()
    expect(screen.queryByText(/total invoiced/i)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    // The database's own words stay in the console.
    expect(screen.getByRole('alert')).not.toHaveTextContent(/permission denied/i)
    expect(screen.getByRole('button', { name: 'Retry loading' })).toBeInTheDocument()
  })

  it('asks for a company profile instead of spinning, and reads nothing, when there is no company', async () => {
    render(<BRCFIRCTracker companyId={null} />)
    expect(await screen.findByText(/complete your company profile/i)).toBeInTheDocument()
    expect(screen.queryByText(/loading records/i)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(tablesRead).toEqual([])
  })

  it('still shows the empty state when the load succeeds with no rows', async () => {
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText(/no brc \/ firc records yet/i)).toBeInTheDocument()
  })
})

describe('LicenseTracker', () => {
  it('shows an error, not "No AA licences yet", when the AA load fails', async () => {
    results.aa_licenses = failed
    render(<LicenseTracker companyId="co-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't load/i)
    expect(screen.queryByText(/no aa licences yet/i)).toBeNull()
    expect(screen.queryByText(/loading licences/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Retry loading' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'AA & EPCG' })).toBeInTheDocument()
  })

  it('shows an error, not "No EPCG licences yet", when the EPCG load fails', async () => {
    results.epcg_licenses = failed
    render(<LicenseTracker companyId="co-1" />)
    // AA loaded fine; its empty state is honest.
    expect(await screen.findByText(/no aa licences yet/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'EPCG licences' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't load/i)
    expect(screen.queryByText(/no epcg licences yet/i)).toBeNull()
  })

  it('asks for a company profile instead of spinning when there is no company', async () => {
    render(<LicenseTracker companyId={null} />)
    expect(await screen.findByText(/complete your company profile/i)).toBeInTheDocument()
    expect(screen.queryByText(/loading licences/i)).toBeNull()
    expect(tablesRead).toEqual([])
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
    results['rpc:list_ca_links'] = failed
    render(<CAHome companyId="ca-1" onNavigatePath={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/no clients linked yet/i)).toBeNull()
    expect(screen.queryByText(/loading clients/i)).toBeNull()
  })

  it('shows an error, not ₹0 unclaimed, when client shipments fail to load', async () => {
    results['rpc:list_ca_links'] = { data: [{ id: 'r1', client_company_id: 'c1', client_label: null, status: 'accepted', requested_email: null, added_at: '2026-09-01', decided_at: '2026-09-02' }], error: null }
    results.companies = { data: [{ id: 'c1', name: 'Client One', plan: 'free' }], error: null }
    results.shipments = failed
    render(<CAHome companyId="ca-1" onNavigatePath={() => {}} />)
    expect(await screen.findByText(/couldn't load./i)).toBeInTheDocument()
    expect(screen.queryByText('₹0')).toBeNull()
    expect(screen.queryByText(/total unclaimed rodtep/i)).toBeNull()
  })

  it('asks for a company profile when there is no company', async () => {
    render(<CAHome companyId={null} onNavigatePath={() => {}} />)
    expect(await screen.findByText(/complete your company profile/i)).toBeInTheDocument()
    expect(screen.queryByText(/no clients linked yet/i)).toBeNull()
    expect(screen.queryByText(/loading clients/i)).toBeNull()
  })

  it('still shows the empty state when the load succeeds with no links', async () => {
    render(<CAHome companyId="ca-1" onNavigatePath={() => {}} />)
    expect(await screen.findByText(/no clients linked yet/i)).toBeInTheDocument()
  })
})
