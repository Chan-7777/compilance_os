// A licence's "Days Left" cell must follow its status. A discharged (fulfilled)
// licence is not "Expired" just because its validity date has passed; only an
// active one (EPCG: active or extended) is. While licences load the stat cards
// read "–", and a failed load offers Retry.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

const { results, held, reads } = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
  // A key listed here does not answer until its promise resolves.
  held: {} as Record<string, Promise<void>>,
  // One entry per read of a table, to count loads and Retries.
  reads: [] as string[],
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {}
    for (const m of ['eq', 'in', 'not', 'order', 'limit', 'single', 'select']) b[m] = () => b
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => {
      reads.push(table)
      const gate = held[table] ?? Promise.resolve()
      return gate.then(() => results[table] ?? { data: [], error: null }).then(ok, fail)
    }
    return b
  }
  return { supabase: { from: (table: string) => builder(table) } }
})

import { LicenseTracker } from './LicenseTracker'

const failed = { data: null, error: { message: 'permission denied' } }
const ok = (rows: unknown[]) => ({ data: rows, error: null })

const DAY = 24 * 60 * 60 * 1000
const dateIn = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)

const aa = (license_no: string, status: string, validityInDays: number) => ({
  id: license_no, license_no, issue_date: '2020-01-01', validity_date: dateIn(validityInDays), hs_codes: null,
  import_obligation: null, export_obligation: null, import_fulfilled: 0, export_fulfilled: 0,
  status, notes: null, created_at: '2020-01-01',
})
const epcg = (license_no: string, status: string, validityInDays: number) => ({
  id: license_no, license_no, issue_date: '2020-01-01', validity_date: dateIn(validityInDays), duty_saved: 10000,
  export_obligation: 60000, export_fulfilled: 0, obligation_period_years: 6, status, notes: null,
  created_at: '2020-01-01',
})

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
  for (const k of Object.keys(held)) delete held[k]
  reads.length = 0
})
afterEach(() => vi.restoreAllMocks())

const daysLeftCell = (licenseNo: string) => {
  const row = screen.getByText(licenseNo).closest('tr')!
  return within(row).getAllByRole('cell')[3]
}
const openEpcg = () => fireEvent.click(screen.getByRole('button', { name: /epcg licenses/i }))
const readsOf = (table: string) => reads.filter(t => t === table).length
function hold(key: string) {
  let release = () => {}
  held[key] = new Promise<void>(r => { release = r })
  return release
}

describe('open licences keep their day count and an unknown status falls back to it', () => {
  it('AA shows days, EPCG shows days then years and months', async () => {
    results.aa_licenses = ok([aa('AA-SOON', 'active', 45), aa('AA-ODD', 'mystery', 20)])
    results.epcg_licenses = ok([epcg('EPCG-LONG', 'active', 800)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-SOON')
    expect(daysLeftCell('AA-SOON')).toHaveTextContent(/^4[45]d$/)
    expect(daysLeftCell('AA-ODD')).toHaveTextContent(/^(19|20)d$/)
    openEpcg()
    await screen.findByText('EPCG-LONG')
    expect(daysLeftCell('EPCG-LONG')).toHaveTextContent(/^2y \dm$/)
  })
})

describe('AA licence validity cell follows the status', () => {
  it('a fulfilled licence past its date reads Discharged, never Expired', async () => {
    results.aa_licenses = ok([aa('AA-FULL', 'fulfilled', -200)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-FULL')
    expect(daysLeftCell('AA-FULL')).toHaveTextContent('Discharged')
    expect(daysLeftCell('AA-FULL')).not.toHaveTextContent('Expired')
  })

  it('a surrendered licence reads Surrendered', async () => {
    results.aa_licenses = ok([aa('AA-SURR', 'surrendered', -10)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-SURR')
    expect(daysLeftCell('AA-SURR')).toHaveTextContent('Surrendered')
  })

  it('an active licence past its date reads Expired, a future one its day count', async () => {
    results.aa_licenses = ok([aa('AA-OLD', 'active', -5), aa('AA-NEW', 'active', 120)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-OLD')
    expect(daysLeftCell('AA-OLD')).toHaveTextContent('Expired')
    expect(daysLeftCell('AA-NEW')).toHaveTextContent(/^\d+d$/)
    expect(daysLeftCell('AA-NEW')).not.toHaveTextContent('Expired')
  })

  it('the Expired stat card counts what the table calls Expired, not a discharged licence', async () => {
    results.aa_licenses = ok([aa('AA-OLD', 'active', -5), aa('AA-FULL', 'fulfilled', -200)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-OLD')
    const card = within(screen.getByText('Active Licenses').parentElement!.parentElement!).getByText('Expired').parentElement!
    expect(card).toHaveTextContent(/Expired\s*1/)
  })
})

describe('EPCG licence validity cell follows the status', () => {
  it('fulfilled reads Discharged, defaulted reads Defaulted, extended past its date reads Expired', async () => {
    results.epcg_licenses = ok([
      epcg('EPCG-FULL', 'fulfilled', -300), epcg('EPCG-DEF', 'defaulted', -300), epcg('EPCG-EXT', 'extended', -3),
    ])
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await screen.findByText('EPCG-FULL')
    expect(daysLeftCell('EPCG-FULL')).toHaveTextContent('Discharged')
    expect(daysLeftCell('EPCG-FULL')).not.toHaveTextContent('Expired')
    expect(daysLeftCell('EPCG-DEF')).toHaveTextContent('Defaulted')
    expect(daysLeftCell('EPCG-EXT')).toHaveTextContent('Expired')
  })
})

describe('LicenseTracker loading and failed states', () => {
  it('shows "–" in every AA stat card while licences load, then the counts', async () => {
    results.aa_licenses = ok([aa('AA-NEW', 'active', 120)])
    const release = hold('aa_licenses')
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('Active Licenses')
    expect(screen.queryByText(/₹0/)).toBeNull()
    expect(screen.getAllByText('–')).toHaveLength(4)
    release()
    await screen.findByText('AA-NEW')
    expect(screen.queryByText('–')).toBeNull()
  })

  it('shows "–" in every EPCG stat card while licences load, never ₹0', async () => {
    results.epcg_licenses = ok([epcg('EPCG-1', 'active', 800)])
    const release = hold('epcg_licenses')
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await screen.findByText('Total Duty Saved')
    expect(screen.queryByText(/₹0/)).toBeNull()
    expect(screen.getAllByText('–')).toHaveLength(4)
    release()
    await screen.findByText('EPCG-1')
    expect(screen.queryByText('–')).toBeNull()
  })

  it('a failed AA load shows an alert with Retry that reads again', async () => {
    results.aa_licenses = failed
    render(<LicenseTracker companyId="co-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your AA licences.")
    expect(screen.queryByText(/reload the page/i)).toBeNull()
    results.aa_licenses = ok([aa('AA-NEW', 'active', 120)])
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('AA-NEW')
    expect(readsOf('aa_licenses')).toBe(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a failed EPCG load shows an alert with Retry that reads again', async () => {
    results.epcg_licenses = failed
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your EPCG licences.")
    results.epcg_licenses = ok([epcg('EPCG-1', 'active', 800)])
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('EPCG-1')
    expect(readsOf('epcg_licenses')).toBe(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('LicenseTracker phone layout classes', () => {
  it('the AA stats row is stats-4 and Edit/Delete are tap-44', async () => {
    results.aa_licenses = ok([aa('AA-NEW', 'active', 120)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-NEW')
    expect(screen.getByText('Active Licenses').parentElement!.parentElement).toHaveClass('stats-4')
    expect(screen.getByRole('button', { name: 'Edit' })).toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: '+ Add AA License' })).toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('tap-44')
  })

  it('the EPCG stats row is stats-4 and Edit/Delete are tap-44', async () => {
    results.epcg_licenses = ok([epcg('EPCG-1', 'active', 800)])
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await screen.findByText('EPCG-1')
    expect(screen.getByText('Total Duty Saved').parentElement!.parentElement).toHaveClass('stats-4')
    expect(screen.getByRole('button', { name: 'Edit' })).toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: '+ Add EPCG License' })).toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('tap-44')
  })
})
