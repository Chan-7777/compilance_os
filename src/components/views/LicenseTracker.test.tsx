// A licence's "Days left" cell must follow its status. A discharged (fulfilled)
// licence is not "Expired" just because its validity date has passed; only an
// active one (EPCG: active or extended) is. While licences load every stat reads
// the en dash, and a failed load offers Retry loading. The screen is on the design
// system (02.2-07): one h1 from the page header, the shared Tabs, a stat strip and
// a ledger per tab, and a card per licence on a phone.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest'
import { render, screen, fireEvent, within, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'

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
  // The ledger and the forms read the window width. vi.restoreAllMocks below also wipes
  // the matchMedia stub from the test setup, so each test sets its own.
  setViewport(1280)
})
afterEach(() => {
  // Unmount first, while the matchMedia stub still answers: a passive effect that runs
  // after restoreAllMocks wipes the stub would throw in useMobile.
  cleanup()
  vi.restoreAllMocks()
  resetViewport()
})

const openEpcg = () => fireEvent.click(screen.getByRole('tab', { name: 'EPCG licences' }))
const readsOf = (table: string) => reads.filter(t => t === table).length
function hold(key: string) {
  let release = () => {}
  held[key] = new Promise<void>(r => { release = r })
  return release
}

// A cell of the open tab's ledger, found by the licence number and the column header.
const cellOf = (table: 'AA licences' | 'EPCG licences', licenseNo: string, header: string) => {
  const t = screen.getByRole('table', { name: table })
  const col = within(t).getAllByRole('columnheader').findIndex(h => h.textContent === header)
  expect(col, header).toBeGreaterThanOrEqual(0)
  const row = within(t).getByText(licenseNo).closest('tr')!
  return within(row).getAllByRole('cell')[col]
}
const daysLeftCell = (licenseNo: string, table: 'AA licences' | 'EPCG licences' = 'AA licences') =>
  cellOf(table, licenseNo, 'Days left')
const toneOf = (cell: HTMLElement) => cell.querySelector('.ds-badge')?.getAttribute('data-variant')

// The ds stat strip: each cell is a label plus value lines and a sub-line.
const statCell = (label: string) => {
  const cell = Array.from(document.querySelectorAll<HTMLElement>('.ds-stats__cell')).find(
    c => c.firstElementChild?.textContent === label,
  )
  expect(cell, `stat cell ${label}`).toBeDefined()
  return cell as HTMLElement
}
const statValue = (label: string) => statCell(label).querySelector('[data-part="value"]')!.textContent
const statSub = (label: string) => statCell(label).querySelector('[data-part="sub"]')!.textContent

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
    expect(daysLeftCell('EPCG-LONG', 'EPCG licences')).toHaveTextContent(/^2y \dm$/)
  })
})

describe('AA licence validity cell follows the status', () => {
  it('a fulfilled licence past its date reads Discharged, never Expired, as a success badge', async () => {
    results.aa_licenses = ok([aa('AA-FULL', 'fulfilled', -200)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-FULL')
    expect(daysLeftCell('AA-FULL')).toHaveTextContent('Discharged')
    expect(daysLeftCell('AA-FULL')).not.toHaveTextContent('Expired')
    expect(toneOf(daysLeftCell('AA-FULL'))).toBe('success')
  })

  it('a surrendered licence reads Surrendered as a neutral badge', async () => {
    results.aa_licenses = ok([aa('AA-SURR', 'surrendered', -10)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-SURR')
    expect(daysLeftCell('AA-SURR')).toHaveTextContent('Surrendered')
    expect(toneOf(daysLeftCell('AA-SURR'))).toBe('neutral')
  })

  it('an active licence past its date reads Expired (danger), a near one a warning day count, a far one a success one', async () => {
    results.aa_licenses = ok([aa('AA-OLD', 'active', -5), aa('AA-NEW', 'active', 120), aa('AA-NEAR', 'active', 30)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-OLD')
    expect(daysLeftCell('AA-OLD')).toHaveTextContent('Expired')
    expect(toneOf(daysLeftCell('AA-OLD'))).toBe('danger')
    expect(daysLeftCell('AA-NEW')).toHaveTextContent(/^\d+d$/)
    expect(daysLeftCell('AA-NEW')).not.toHaveTextContent('Expired')
    expect(toneOf(daysLeftCell('AA-NEW'))).toBe('success')
    expect(toneOf(daysLeftCell('AA-NEAR'))).toBe('warning')
  })

  it('the Expired stat counts what the table calls Expired, not a discharged licence', async () => {
    results.aa_licenses = ok([aa('AA-OLD', 'active', -5), aa('AA-FULL', 'fulfilled', -200)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-OLD')
    expect(statValue('Expired')).toBe('1')
    expect(daysLeftCell('AA-OLD')).toHaveTextContent('Expired')
    expect(daysLeftCell('AA-FULL')).toHaveTextContent('Discharged')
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
    expect(daysLeftCell('EPCG-FULL', 'EPCG licences')).toHaveTextContent('Discharged')
    expect(daysLeftCell('EPCG-FULL', 'EPCG licences')).not.toHaveTextContent('Expired')
    expect(daysLeftCell('EPCG-DEF', 'EPCG licences')).toHaveTextContent('Defaulted')
    expect(toneOf(daysLeftCell('EPCG-DEF', 'EPCG licences'))).toBe('danger')
    expect(daysLeftCell('EPCG-EXT', 'EPCG licences')).toHaveTextContent('Expired')
  })
})

describe('AA & EPCG header, tabs and actions (D-21, DS-05)', () => {
  const DESCRIPTION = 'Track each AA and EPCG licence, its obligations and its validity date.'

  it('has the description (90 characters or fewer) and the shared Tabs, AA first', async () => {
    results.aa_licenses = ok([aa('AA-NEW', 'active', 120)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-NEW')
    expect(screen.getByText(DESCRIPTION)).toBeInTheDocument()
    expect(DESCRIPTION.length).toBeLessThanOrEqual(90)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map(t => t.textContent)).toEqual(['Advance Authorization (AA)', 'EPCG licences'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('heading', { level: 2, name: /License Tracker/ })).toBeNull()
  })

  it('the one primary header action follows the open tab', async () => {
    results.aa_licenses = ok([aa('AA-NEW', 'active', 120)])
    results.epcg_licenses = ok([epcg('EPCG-1', 'active', 800)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-NEW')
    expect(screen.getAllByRole('button', { name: 'Add AA licence' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Add EPCG licence' })).toBeNull()
    openEpcg()
    await screen.findByText('EPCG-1')
    expect(screen.getAllByRole('button', { name: 'Add EPCG licence' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Add AA licence' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^\+ Add/ })).toBeNull()
  })

  it('without a company shows the header and the sign-in note, and no tabs or action', () => {
    render(<LicenseTracker companyId={null} />)
    expect(screen.getByText(DESCRIPTION)).toBeInTheDocument()
    expect(screen.getByText('Sign in and complete your company profile to track your licences.')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.queryByRole('button', { name: /Add (AA|EPCG) licence/ })).toBeNull()
    expect(reads).toHaveLength(0)
  })

  it('an empty AA list repeats the action as a secondary button next to the header one', async () => {
    results.aa_licenses = ok([])
    render(<LicenseTracker companyId="co-1" />)
    expect(await screen.findByText('No AA licences yet')).toBeInTheDocument()
    expect(screen.getByText('Add your DGFT Advance Authorization licences to track import/export obligations and expiry deadlines.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add AA licence' })).toHaveLength(2)
  })

  it('an empty EPCG list repeats the action as a secondary button next to the header one', async () => {
    results.aa_licenses = ok([])
    results.epcg_licenses = ok([])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('No AA licences yet')
    openEpcg()
    expect(await screen.findByText('No EPCG licences yet')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add EPCG licence' })).toHaveLength(2)
  })
})

describe('LicenseTracker loading and failed states', () => {
  const AA_STATS = ['Active licences', 'Expiring in 90 days or less', 'Fulfilled', 'Expired']
  const EPCG_STATS = ['Active licences', 'Total duty saved', 'Export obligation', 'Fulfilled']

  it('shows the en dash in every AA stat and no sub-line while licences load, then the counts', async () => {
    results.aa_licenses = ok([aa('AA-NEW', 'active', 120)])
    const release = hold('aa_licenses')
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('Active licences')
    for (const label of AA_STATS) {
      expect(statValue(label), label).toBe('–')
      expect(statSub(label), label).toBe('')
    }
    expect(screen.queryByText(/none expiring soon/)).toBeNull()
    expect(screen.queryByText(/₹0/)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText('No AA licences yet')).toBeNull()
    release()
    await screen.findByText('AA-NEW')
    expect(statValue('Active licences')).toBe('1')
    expect(statSub('Active licences')).toBe('1 total')
    expect(statValue('Expiring in 90 days or less')).toBe('0')
    expect(statSub('Expiring in 90 days or less')).toBe('none expiring soon')
    expect(statValue('Fulfilled')).toBe('0')
    expect(statValue('Expired')).toBe('0')
    expect(document.querySelectorAll('.ds-stats__cell [data-part="value"]')).toHaveLength(4)
    expect(screen.queryByText('–')).toBeNull()
  })

  it('shows the en dash in every EPCG stat while licences load, never ₹0, then the compact totals', async () => {
    results.epcg_licenses = ok([epcg('EPCG-1', 'active', 800), { ...epcg('EPCG-2', 'fulfilled', 800), duty_saved: 250000, export_obligation: 1500000, export_fulfilled: 1500000 }])
    const release = hold('epcg_licenses')
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await screen.findByText('Total duty saved')
    for (const label of EPCG_STATS) {
      expect(statValue(label), label).toBe('–')
      expect(statSub(label), label).toBe('')
    }
    expect(screen.queryByText(/₹0/)).toBeNull()
    release()
    await screen.findByText('EPCG-1')
    expect(statValue('Active licences')).toBe('1')
    expect(statSub('Active licences')).toBe('2 total')
    expect(statValue('Total duty saved')).toBe('₹2.6 L')
    expect(statSub('Total duty saved')).toBe('across all licences')
    expect(statValue('Export obligation')).toBe('₹15.6 L')
    expect(statSub('Export obligation')).toBe('6× duty saved')
    expect(statValue('Fulfilled')).toBe('₹15 L')
    expect(statSub('Fulfilled')).toBe('96% of total obligation')
    expect(screen.queryByText('–')).toBeNull()
  })

  it('a failed AA load shows only that tab\'s error with Retry loading, and Retry reads again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = failed
    render(<LicenseTracker companyId="co-1" />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load your AA licences.")
    expect(alert).not.toHaveTextContent(/permission denied/)
    expect(screen.queryByText(/reload the page/i)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(document.querySelector('.ds-stats__cell')).toBeNull()
    expect(screen.queryByText('No AA licences yet')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'AA & EPCG' })).toBeInTheDocument()
    results.aa_licenses = ok([aa('AA-NEW', 'active', 120)])
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    await screen.findByText('AA-NEW')
    expect(readsOf('aa_licenses')).toBe(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a failed EPCG load shows only that tab\'s error with Retry loading, the AA tab is unaffected', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = ok([aa('AA-NEW', 'active', 120)])
    results.epcg_licenses = failed
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-NEW')
    expect(screen.queryByRole('alert')).toBeNull()
    openEpcg()
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your EPCG licences.")
    expect(screen.queryByText('No EPCG licences yet')).toBeNull()
    results.epcg_licenses = ok([epcg('EPCG-1', 'active', 800)])
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    await screen.findByText('EPCG-1')
    expect(readsOf('epcg_licenses')).toBe(2)
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Advance Authorization (AA)' }))
    expect(await screen.findByText('AA-NEW')).toBeInTheDocument()
  })

  it('ignores a response from an older load when a newer one has already answered', async () => {
    results.aa_licenses = ok([aa('AA-OLD', 'active', 120)])
    const release = hold('aa_licenses')
    const view = render(<LicenseTracker companyId="co-1" />)
    await vi.waitFor(() => expect(readsOf('aa_licenses')).toBe(1))
    delete held.aa_licenses
    results.aa_licenses = ok([aa('AA-NEW', 'active', 120)])
    view.rerender(<LicenseTracker companyId="co-2" />)
    await screen.findByText('AA-NEW')
    results.aa_licenses = ok([aa('AA-OLD', 'active', 120)])
    release()
    await new Promise(r => setTimeout(r, 20))
    expect(screen.getByText('AA-NEW')).toBeInTheDocument()
    expect(screen.queryByText('AA-OLD')).toBeNull()
  })
})

describe('AA ledger', () => {
  const row = {
    ...aa('AA-1', 'active', 120), issue_date: '2026-07-15', hs_codes: ['72081000', '72082000'],
    import_obligation: 250000, export_obligation: 400000, import_fulfilled: 125000, export_fulfilled: 400000,
  }

  it('has the twelve columns in order, in sentence case', async () => {
    results.aa_licenses = ok([row])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    expect(within(screen.getByRole('table', { name: 'AA licences' })).getAllByRole('columnheader').map(h => h.textContent)).toEqual([
      'Licence no', 'Issue date', 'Valid until', 'Days left', 'HS codes', 'Import obligation', 'Import %',
      'Export obligation', 'Export %', 'Linked exports', 'Status', 'Actions',
    ])
  })

  it('reads dates like 15 Jul 2026, the full rupee amount and a progress bar per obligation', async () => {
    results.aa_licenses = ok([row])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    expect(cellOf('AA licences', 'AA-1', 'Issue date')).toHaveTextContent('15 Jul 2026')
    expect(cellOf('AA licences', 'AA-1', 'HS codes')).toHaveTextContent('72081000, 72082000')
    expect(cellOf('AA licences', 'AA-1', 'Import obligation')).toHaveTextContent('₹2,50,000')
    expect(cellOf('AA licences', 'AA-1', 'Export obligation')).toHaveTextContent('₹4,00,000')
    const imp = within(cellOf('AA licences', 'AA-1', 'Import %')).getByRole('progressbar')
    expect(imp).toHaveAttribute('aria-valuenow', '50')
    const exp = within(cellOf('AA licences', 'AA-1', 'Export %')).getByRole('progressbar')
    expect(exp).toHaveAttribute('aria-valuenow', '100')
    // Grey below 100%, green at 100% (never teal).
    expect(imp.querySelector('[data-part="fill"]')).toHaveAttribute('data-tone', 'neutral')
    expect(exp.querySelector('[data-part="fill"]')).toHaveAttribute('data-tone', 'success')
  })

  it('shows a dash for missing HS codes and obligations', async () => {
    results.aa_licenses = ok([aa('AA-2', 'active', 120)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-2')
    for (const h of ['HS codes', 'Import obligation', 'Export obligation']) {
      expect(cellOf('AA licences', 'AA-2', h)).toHaveTextContent('—')
    }
  })

  it.each([
    ['active', 'Active', 'neutral'],
    ['fulfilled', 'Fulfilled', 'success'],
    ['expired', 'Expired', 'danger'],
    ['surrendered', 'Surrendered', 'neutral'],
  ])('status %s is the badge %s in the %s tone', async (status, label, tone) => {
    results.aa_licenses = ok([aa('AA-3', status, 120)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-3')
    const cell = cellOf('AA licences', 'AA-3', 'Status')
    expect(cell).toHaveTextContent(label)
    expect(toneOf(cell)).toBe(tone)
  })

  it('keeps the order the query returned and the AA note as an info banner with its sentence unchanged', async () => {
    results.aa_licenses = ok([aa('AA-B', 'active', 120), aa('AA-A', 'active', 60)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-B')
    const body = within(screen.getByRole('table', { name: 'AA licences' })).getAllByRole('row').slice(1)
    expect(body.map(r => within(r).getAllByRole('cell')[0].textContent)).toEqual(['AA-B', 'AA-A'])
    const note = screen.getByText(/AA licenses require fulfilment of both import/)
    expect(note).toHaveTextContent(
      'AA licenses require fulfilment of both import (CIF basis) and export (FOB basis) obligations within the validity period. Failure attracts customs duty + 15% interest. Export fulfillment must be 100% of the license value.',
    )
  })

  it('the row actions are ds ghost buttons named after the licence, with no old tap-44 class', async () => {
    results.aa_licenses = ok([aa('AA-1', 'active', 120)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    expect(document.querySelector('.stats-4')).toBeNull()
    expect(document.querySelector('.ds-stats')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Edit AA-1' })).not.toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: 'Delete AA-1' })).toBeInTheDocument()
  })
})

describe('EPCG ledger', () => {
  const row = {
    ...epcg('EPCG-1', 'active', 800), issue_date: '2026-07-15', duty_saved: 100000, export_obligation: 600000, export_fulfilled: 150000,
  }
  const show = async (...rows: Record<string, unknown>[]) => {
    results.epcg_licenses = ok(rows)
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await screen.findByText(String(rows[0].license_no))
  }

  it('has the twelve columns in order, in sentence case', async () => {
    await show(row)
    expect(within(screen.getByRole('table', { name: 'EPCG licences' })).getAllByRole('columnheader').map(h => h.textContent)).toEqual([
      'Licence no', 'Issue date', 'Deadline', 'Days left', 'Duty saved', 'Export obligation', 'Fulfilled', 'Remaining',
      'Progress', 'Linked exports', 'Status', 'Actions',
    ])
  })

  it('reads dates, the full rupee amount, the remaining obligation and a progress bar with its percent', async () => {
    await show(row)
    expect(cellOf('EPCG licences', 'EPCG-1', 'Issue date')).toHaveTextContent('15 Jul 2026')
    expect(cellOf('EPCG licences', 'EPCG-1', 'Duty saved')).toHaveTextContent('₹1,00,000')
    expect(cellOf('EPCG licences', 'EPCG-1', 'Export obligation')).toHaveTextContent('₹6,00,000')
    expect(cellOf('EPCG licences', 'EPCG-1', 'Fulfilled')).toHaveTextContent('₹1,50,000')
    expect(cellOf('EPCG licences', 'EPCG-1', 'Remaining')).toHaveTextContent('₹4,50,000')
    const bar = within(cellOf('EPCG licences', 'EPCG-1', 'Progress')).getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '25')
    expect(cellOf('EPCG licences', 'EPCG-1', 'Progress')).toHaveTextContent('25%')
  })

  it.each([
    ['active', 'Active', 'neutral'],
    ['fulfilled', 'Fulfilled', 'success'],
    ['defaulted', 'Defaulted', 'danger'],
    ['extended', 'Extended', 'neutral'],
  ])('status %s is the badge %s in the %s tone', async (status, label, tone) => {
    await show(epcg('EPCG-3', status, 800))
    const cell = cellOf('EPCG licences', 'EPCG-3', 'Status')
    expect(cell).toHaveTextContent(label)
    expect(toneOf(cell)).toBe(tone)
  })

  it('shows the EPCG note as an info banner with its sentence unchanged', async () => {
    await show(row)
    const note = screen.getByText(/EPCG default attracts customs duty/)
    expect(note).toHaveTextContent(
      'EPCG default attracts customs duty + 15% interest p.a. + possible debarment from future licenses. File EO fulfillment with DGFT before the deadline using ANF 5B. Partial fulfillment reduces penalty proportionally.',
    )
  })

  it('the row actions are ds ghost buttons named after the licence', async () => {
    await show(row)
    expect(screen.getByRole('button', { name: 'Edit EPCG-1' })).not.toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: 'Delete EPCG-1' })).toBeInTheDocument()
  })
})

describe('AA & EPCG at 390px (DS-08)', () => {
  it('AA: one card per licence and no table, with the 2x2 ds stat strip and ds buttons', async () => {
    setViewport(390)
    results.aa_licenses = ok([aa('AA-1', 'active', 120), aa('AA-2', 'active', 60)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    expect(screen.queryByRole('table')).toBeNull()
    const list = screen.getByRole('list', { name: 'AA licences' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(document.querySelector('.ds-stats')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Edit AA-2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete AA-2' })).toBeInTheDocument()
  })

  it('EPCG: one card per licence and no table', async () => {
    setViewport(390)
    results.epcg_licenses = ok([epcg('EPCG-1', 'active', 800), epcg('EPCG-2', 'active', 800)])
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await screen.findByText('EPCG-1')
    expect(screen.queryByRole('table')).toBeNull()
    expect(within(screen.getByRole('list', { name: 'EPCG licences' })).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Delete EPCG-2' })).toBeInTheDocument()
  })
})

// The two Add / Edit forms are the generic ds FormPanel: dd/mm/yyyy date fields, sentence-case
// labels and 'Save licence' / 'Discard changes'. The writes are covered in tracker-writes.test.tsx.
describe('AA & EPCG forms (DS-03, DS-07)', () => {
  const panelHeading = (name: string) => screen.getByRole('heading', { level: 2, name })
  // Opens the form once the tab's licences have loaded, so no read answers after the test has ended.
  const openAdd = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
    await waitFor(() => expect(statValue('Active licences')).not.toBe('–'))
    // An empty list repeats the action in its empty state; the first one is the header's.
    await user.click(screen.getAllByRole('button', { name: label })[0])
  }

  it('Add AA licence opens the panel with focus on its heading and all ten fields', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await openAdd(user, 'Add AA licence')
    expect(panelHeading('Add AA licence')).toHaveFocus()
    for (const label of [
      'Licence no', 'Issue date', 'Validity date', 'HS codes (comma-separated)', 'Import obligation (₹ CIF)',
      'Export obligation (₹ FOB)', 'Import fulfilled (₹)', 'Export fulfilled (₹)', 'Status', 'Notes',
    ]) {
      expect(screen.getByLabelText(label), label).toBeInTheDocument()
    }
    const status = screen.getByLabelText('Status') as HTMLSelectElement
    expect(Array.from(status.options).map(o => o.value)).toEqual(['active', 'fulfilled', 'expired', 'surrendered'])
    expect(status.value).toBe('active')
    expect(screen.getByLabelText('Issue date')).toHaveAttribute('inputmode', 'numeric')
    expect(document.querySelector('input[type="date"]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Save licence' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Discard changes' })).toBeInTheDocument()
  })

  it('Edit opens the panel titled Edit AA licence, filled with that licence', async () => {
    results.aa_licenses = ok([{
      ...aa('AA-1', 'surrendered', 120), issue_date: '2026-07-15', validity_date: '2027-07-14', hs_codes: ['7208', '7209'],
      import_obligation: 250000, export_obligation: 400000, import_fulfilled: 125000, export_fulfilled: 1000, notes: 'n',
    }])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    fireEvent.click(screen.getByRole('button', { name: 'Edit AA-1' }))
    expect(panelHeading('Edit AA licence')).toHaveFocus()
    expect(screen.getByLabelText('Licence no')).toHaveValue('AA-1')
    expect(screen.getByLabelText('Issue date')).toHaveValue('15/07/2026')
    expect(screen.getByLabelText('Validity date')).toHaveValue('14/07/2027')
    expect(screen.getByLabelText('HS codes (comma-separated)')).toHaveValue('7208, 7209')
    expect(screen.getByLabelText('Import obligation (₹ CIF)')).toHaveValue(250000)
    expect(screen.getByLabelText('Export obligation (₹ FOB)')).toHaveValue(400000)
    expect(screen.getByLabelText('Import fulfilled (₹)')).toHaveValue(125000)
    expect(screen.getByLabelText('Export fulfilled (₹)')).toHaveValue(1000)
    expect(screen.getByLabelText('Status')).toHaveValue('surrendered')
    expect(screen.getByLabelText('Notes')).toHaveValue('n')
  })

  it('Add EPCG licence opens the panel with all nine fields, the export obligation placeholder following the duty saved', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await openAdd(user, 'Add EPCG licence')
    expect(panelHeading('Add EPCG licence')).toHaveFocus()
    for (const label of [
      'Licence no', 'Issue date', 'Validity / obligation end date', 'Duty saved (₹)', 'Export obligation (₹)',
      'Export fulfilled to date (₹)', 'Obligation period (years)', 'Status', 'Notes',
    ]) {
      expect(screen.getByLabelText(label), label).toBeInTheDocument()
    }
    expect(screen.getByLabelText('Export obligation (₹)')).toHaveAttribute('placeholder', 'Auto-calculated as 6× duty saved: —')
    await user.type(screen.getByLabelText('Duty saved (₹)'), '10000')
    expect(screen.getByLabelText('Export obligation (₹)')).toHaveAttribute('placeholder', 'Auto-calculated as 6× duty saved: ₹60,000')
    const period = screen.getByLabelText('Obligation period (years)') as HTMLSelectElement
    expect(Array.from(period.options).map(o => o.value)).toEqual(['6', '12'])
    const status = screen.getByLabelText('Status') as HTMLSelectElement
    expect(Array.from(status.options).map(o => o.value)).toEqual(['active', 'fulfilled', 'defaulted', 'extended'])
    expect(document.querySelectorAll('input[type="date"]')).toHaveLength(0)
  })

  it('Edit opens the panel titled Edit EPCG licence, filled with that licence', async () => {
    results.epcg_licenses = ok([{ ...epcg('EPCG-1', 'extended', 800), issue_date: '2026-07-15', validity_date: '2032-07-14', notes: 'n' }])
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await screen.findByText('EPCG-1')
    fireEvent.click(screen.getByRole('button', { name: 'Edit EPCG-1' }))
    expect(panelHeading('Edit EPCG licence')).toHaveFocus()
    expect(screen.getByLabelText('Licence no')).toHaveValue('EPCG-1')
    expect(screen.getByLabelText('Issue date')).toHaveValue('15/07/2026')
    expect(screen.getByLabelText('Validity / obligation end date')).toHaveValue('14/07/2032')
    expect(screen.getByLabelText('Duty saved (₹)')).toHaveValue(10000)
    expect(screen.getByLabelText('Export obligation (₹)')).toHaveValue(60000)
    expect(screen.getByLabelText('Export fulfilled to date (₹)')).toHaveValue(0)
    expect(screen.getByLabelText('Obligation period (years)')).toHaveValue('6')
    expect(screen.getByLabelText('Status')).toHaveValue('extended')
    expect(screen.getByLabelText('Notes')).toHaveValue('n')
  })

  it('a form left open on one tab is still there, with its values, when that tab is opened again', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await openAdd(user, 'Add AA licence')
    await user.type(screen.getByLabelText('Licence no'), 'AA-KEEP')
    openEpcg()
    expect(screen.queryByRole('heading', { level: 2, name: 'Add AA licence' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Advance Authorization (AA)' }))
    expect(panelHeading('Add AA licence')).toBeInTheDocument()
    expect(screen.getByLabelText('Licence no')).toHaveValue('AA-KEEP')
  })

  it('at 390px each form is a dialog named by its title', async () => {
    setViewport(390)
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await openAdd(user, 'Add AA licence')
    expect(await screen.findByRole('dialog', { name: 'Add AA licence' })).toBeInTheDocument()
    expect(screen.getByLabelText('Licence no')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    openEpcg()
    await waitFor(() => expect(statValue('Total duty saved')).not.toBe('–'))
    await user.click(screen.getAllByRole('button', { name: 'Add EPCG licence' })[0])
    expect(await screen.findByRole('dialog', { name: 'Add EPCG licence' })).toBeInTheDocument()
  })
})

// WR-02: a licence is valid through its "Valid until" date, counted in the user's calendar
// days. Read as UTC midnight, an active licence turned Expired at 05:30 IST on its last
// valid day. The zone is set in-process (the RoDTEP screen tests do the same) and only
// Date is faked, so the render and the async finds keep real timers.
describe('a licence is valid through its validity date, by the local calendar day (WR-02)', () => {
  const original = process.env.TZ
  beforeAll(() => { process.env.TZ = 'Asia/Kolkata' })
  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }) })
  afterEach(() => { vi.useRealTimers() })

  const lastDay = (no: string, validity = '2026-11-20') => ({ ...aa(no, 'active', 0), validity_date: validity })
  const showAt = async (iso: string, ...rows: Record<string, unknown>[]) => {
    vi.setSystemTime(new Date(iso))
    results.aa_licenses = ok(rows)
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText(String(rows[0].license_no))
  }

  it('at 12:00 IST on 19 Nov a licence valid until 20 Nov reads 1d', async () => {
    await showAt('2026-11-19T06:30:00Z', lastDay('AA-LAST'))
    expect(daysLeftCell('AA-LAST')).toHaveTextContent(/^1d$/)
  })

  it('at 01:30 IST on 20 Nov (the UTC day is still 19 Nov) it reads 0d, not Expired, and is not counted Expired', async () => {
    await showAt('2026-11-19T20:00:00Z', lastDay('AA-LAST'))
    expect(daysLeftCell('AA-LAST')).toHaveTextContent(/^0d$/)
    expect(toneOf(daysLeftCell('AA-LAST'))).toBe('warning')
    expect(statValue('Expired')).toBe('0')
  })

  it('at 06:00 IST on 20 Nov it still reads 0d (warning), is not Expired, and counts as expiring', async () => {
    await showAt('2026-11-20T00:30:00Z', lastDay('AA-LAST'))
    expect(daysLeftCell('AA-LAST')).toHaveTextContent(/^0d$/)
    expect(daysLeftCell('AA-LAST')).not.toHaveTextContent('Expired')
    expect(toneOf(daysLeftCell('AA-LAST'))).toBe('warning')
    expect(statValue('Expired')).toBe('0')
    expect(statValue('Expiring in 90 days or less')).toBe('1')
  })

  it('from 00:30 IST on 21 Nov it reads Expired (danger) and the Expired stat counts it', async () => {
    await showAt('2026-11-20T19:00:00Z', lastDay('AA-LAST'))
    expect(daysLeftCell('AA-LAST')).toHaveTextContent('Expired')
    expect(toneOf(daysLeftCell('AA-LAST'))).toBe('danger')
    expect(statValue('Expired')).toBe('1')
  })

  it('an EPCG extended licence whose deadline is today reads 0d, not Expired', async () => {
    vi.setSystemTime(new Date('2026-11-20T00:30:00Z'))
    results.epcg_licenses = ok([{ ...epcg('EPCG-EXT', 'extended', 0), validity_date: '2026-11-20' }])
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await screen.findByText('EPCG-EXT')
    expect(daysLeftCell('EPCG-EXT', 'EPCG licences')).toHaveTextContent(/^0d$/)
    expect(daysLeftCell('EPCG-EXT', 'EPCG licences')).not.toHaveTextContent('Expired')
  })

  it('the 90-day warning boundary is exact in calendar days: 2027-02-18 reads 90d (warning), 2027-02-19 reads 91d (success)', async () => {
    await showAt('2026-11-20T00:30:00Z', lastDay('AA-90', '2027-02-18'), lastDay('AA-91', '2027-02-19'))
    expect(daysLeftCell('AA-90')).toHaveTextContent(/^90d$/)
    expect(toneOf(daysLeftCell('AA-90'))).toBe('warning')
    expect(daysLeftCell('AA-91')).toHaveTextContent(/^91d$/)
    expect(toneOf(daysLeftCell('AA-91'))).toBe('success')
    expect(statValue('Expiring in 90 days or less')).toBe('1')
  })
})

// WR-01: green means done. The percent used to round, so 99.5% to 99.99% read as a full
// green 100% while the Remaining column still showed money owed.
describe('an obligation reads 100% only when it is met (WR-01)', () => {
  const epcgWith = (no: string, obligation: number | null, fulfilled: number) => ({
    ...epcg(no, 'active', 800), export_obligation: obligation, export_fulfilled: fulfilled,
  })
  const showEpcg = async (...rows: Record<string, unknown>[]) => {
    results.epcg_licenses = ok(rows)
    render(<LicenseTracker companyId="co-1" />)
    openEpcg()
    await screen.findByText(String(rows[0].license_no))
  }
  const epcgBar = (no: string) => within(cellOf('EPCG licences', no, 'Progress')).getByRole('progressbar')
  const fillTone = (bar: HTMLElement) => bar.querySelector('[data-part="fill"]')!.getAttribute('data-tone')

  const aaWith = (no: string, patch: Record<string, unknown>) => ({ ...aa(no, 'active', 120), ...patch })
  const showAa = async (...rows: Record<string, unknown>[]) => {
    results.aa_licenses = ok(rows)
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText(String(rows[0].license_no))
  }
  const aaBar = (no: string, header: 'Import %' | 'Export %') =>
    within(cellOf('AA licences', no, header)).getByRole('progressbar')

  it('EPCG 996000 of 1000000 reads 99, neutral, with 99% in the cell and the spoken text, and Remaining Rs 4,000', async () => {
    await showEpcg(epcgWith('EPCG-NEAR', 1000000, 996000))
    const bar = epcgBar('EPCG-NEAR')
    expect(bar).toHaveAttribute('aria-valuenow', '99')
    expect(bar).toHaveAttribute('aria-valuetext', '99% of the export obligation, EPCG-NEAR')
    expect(fillTone(bar)).toBe('neutral')
    expect(cellOf('EPCG licences', 'EPCG-NEAR', 'Progress')).toHaveTextContent('99%')
    expect(cellOf('EPCG licences', 'EPCG-NEAR', 'Remaining')).toHaveTextContent('₹4,000')
  })

  it('the EPCG Fulfilled stat line follows the same rule: 99% for 996000 of 1000000', async () => {
    await showEpcg(epcgWith('EPCG-NEAR', 1000000, 996000))
    await waitFor(() => expect(statValue('Total duty saved')).not.toBe('–'))
    expect(statSub('Fulfilled')).toBe('99% of total obligation')
  })

  it('AA 995 of 1000 reads 99, neutral, not 100', async () => {
    await showAa(aaWith('AA-NEAR', { import_obligation: 1000, import_fulfilled: 995 }))
    const bar = aaBar('AA-NEAR', 'Import %')
    expect(bar).toHaveAttribute('aria-valuenow', '99')
    expect(fillTone(bar)).toBe('neutral')
  })

  it('AA 29 of 100 reads 29, not 28 (no floating-point drop)', async () => {
    await showAa(aaWith('AA-29', { export_obligation: 100, export_fulfilled: 29 }))
    expect(aaBar('AA-29', 'Export %')).toHaveAttribute('aria-valuenow', '29')
  })

  it('EPCG 1000000 of 1000000 and 1100000 of 1000000 read 100 with the success tone', async () => {
    await showEpcg(epcgWith('EPCG-MET', 1000000, 1000000), epcgWith('EPCG-OVER', 1000000, 1100000))
    for (const no of ['EPCG-MET', 'EPCG-OVER']) {
      expect(epcgBar(no)).toHaveAttribute('aria-valuenow', '100')
      expect(fillTone(epcgBar(no))).toBe('success')
    }
  })

  it('a zero or missing obligation reads 0', async () => {
    await showEpcg(epcgWith('EPCG-ZERO', 0, 500))
    expect(epcgBar('EPCG-ZERO')).toHaveAttribute('aria-valuenow', '0')
    cleanup()
    await showAa(aaWith('AA-NULL', { import_obligation: null, import_fulfilled: 500 }))
    expect(aaBar('AA-NULL', 'Import %')).toHaveAttribute('aria-valuenow', '0')
  })

  // CR-01: the percent floored a floating-point product, so a fully met obligation with paise
  // (45954333.59 of itself) read 99 in grey next to a Remaining of Rs 0. It now counts whole paise.
  describe('amounts with paise are counted in whole paise (CR-01)', () => {
    it('a fully met EPCG obligation with paise reads 100, success, Rs 0 remaining and 100% of total obligation', async () => {
      await showEpcg(epcgWith('EPCG-PAISE', 45954333.59, 45954333.59))
      const bar = epcgBar('EPCG-PAISE')
      expect(bar).toHaveAttribute('aria-valuenow', '100')
      expect(bar).toHaveAttribute('aria-valuetext', '100% of the export obligation, EPCG-PAISE')
      expect(fillTone(bar)).toBe('success')
      expect(cellOf('EPCG licences', 'EPCG-PAISE', 'Progress')).toHaveTextContent('100%')
      expect(cellOf('EPCG licences', 'EPCG-PAISE', 'Remaining')).toHaveTextContent(/^₹0$/)
      await waitFor(() => expect(statValue('Total duty saved')).not.toBe('–'))
      expect(statSub('Fulfilled')).toBe('100% of total obligation')
    })

    it('one paisa short (45954333.58 of 45954333.59) reads 99, neutral: no false green', async () => {
      await showEpcg(epcgWith('EPCG-SHORT', 45954333.59, 45954333.58))
      const bar = epcgBar('EPCG-SHORT')
      expect(bar).toHaveAttribute('aria-valuenow', '99')
      expect(fillTone(bar)).toBe('neutral')
    })

    it('AA 0.29 of 1 reads 29, not 28 (no floating-point drop)', async () => {
      await showAa(aaWith('AA-PAISE', { export_obligation: 1, export_fulfilled: 0.29 }))
      expect(aaBar('AA-PAISE', 'Export %')).toHaveAttribute('aria-valuenow', '29')
    })

    it('database strings are coerced: EPCG 996000.00 of 1000000.00 reads 99, neutral, and the stat reads 99%', async () => {
      await showEpcg({
        ...epcg('EPCG-STR', 'active', 800), export_obligation: '1000000.00', export_fulfilled: '996000.00',
      })
      const bar = epcgBar('EPCG-STR')
      expect(bar).toHaveAttribute('aria-valuenow', '99')
      expect(fillTone(bar)).toBe('neutral')
      expect(bar).toHaveAttribute('aria-valuetext', '99% of the export obligation, EPCG-STR')
      await waitFor(() => expect(statValue('Total duty saved')).not.toBe('–'))
      expect(statSub('Fulfilled')).toBe('99% of total obligation')
    })

    it('EPCG sums that differ by one floating-point ulp read 100% of total obligation, each bar on its own amounts', async () => {
      await showEpcg(
        epcgWith('EPCG-A', 49738006.09, 19303223.29),
        epcgWith('EPCG-B', 3051705.46, 33486488.26),
      )
      await waitFor(() => expect(statValue('Total duty saved')).not.toBe('–'))
      expect(statSub('Fulfilled')).toBe('100% of total obligation')
      expect(epcgBar('EPCG-A')).toHaveAttribute('aria-valuenow', '38')
      expect(fillTone(epcgBar('EPCG-A'))).toBe('neutral')
      expect(epcgBar('EPCG-B')).toHaveAttribute('aria-valuenow', '100')
      expect(fillTone(epcgBar('EPCG-B'))).toBe('success')
    })

    it('the other met amounts with paise (44672895.02, 47871531.09, 5921139.23) read 100 with the success tone', async () => {
      await showEpcg(
        epcgWith('EPCG-M1', 44672895.02, 44672895.02),
        epcgWith('EPCG-M2', 47871531.09, 47871531.09),
        epcgWith('EPCG-M3', 5921139.23, 5921139.23),
      )
      for (const no of ['EPCG-M1', 'EPCG-M2', 'EPCG-M3']) {
        expect(epcgBar(no)).toHaveAttribute('aria-valuenow', '100')
        expect(fillTone(epcgBar(no))).toBe('success')
      }
    })

    it('a negative fulfilled amount reads 0 in the bar and in the spoken text (IN-01)', async () => {
      await showEpcg(epcgWith('EPCG-NEG', 1000, -500))
      const bar = epcgBar('EPCG-NEG')
      expect(bar).toHaveAttribute('aria-valuenow', '0')
      expect(bar).toHaveAttribute('aria-valuetext', '0% of the export obligation, EPCG-NEG')
    })

    it('an unreadable fulfilled amount reads 0, not busy, and the spoken text agrees (IN-01)', async () => {
      await showAa(aaWith('AA-NAN', { import_obligation: 1000, import_fulfilled: 'abc' }))
      const bar = aaBar('AA-NAN', 'Import %')
      expect(bar).toHaveAttribute('aria-valuenow', '0')
      expect(bar).toHaveAttribute('aria-valuetext', '0% of the import obligation, AA-NAN')
      expect(bar).not.toHaveAttribute('aria-busy')
    })
  })
})

// Linked shipments (08-03, D-16): what a licence has exported is what the user linked
// to it, by id, per currency. A typed licence number is never matched.
describe('linked shipments on a licence', () => {
  const shipment = (id: string, value: number | null, currency: string | null, extra: object = {}) => ({
    id, name: `Ship ${id}`, date: '2026-08-01', date_source: 'entered', shipping_bill_no: null, hs_code: null,
    shipment_value: value, value_currency: currency, ...extra,
  })
  const linkRow = (shipment_id: string, aaId: string | null, epcgId: string | null) =>
    ({ id: `l-${shipment_id}`, company_id: 'co-1', aa_license_id: aaId, epcg_license_id: epcgId, shipment_id })
  const linkedCell = (table: 'AA licences' | 'EPCG licences', no: string) => cellOf(table, no, 'Linked exports')

  it('an AA row with one linked USD shipment shows its value in that currency and the count', async () => {
    results.aa_licenses = ok([aa('AA-1', 'active', 200)])
    results.shipments = ok([shipment('s1', 40000, 'USD')])
    results.licence_shipments = ok([linkRow('s1', 'AA-1', null)])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    await waitFor(() => expect(linkedCell('AA licences', 'AA-1')).toHaveTextContent('Exported on linked shipments: USD 40,000 (1 shipment)'))
  })

  it('with nothing linked it says so and offers Link shipments', async () => {
    results.aa_licenses = ok([aa('AA-1', 'active', 200)])
    results.shipments = ok([shipment('s1', 40000, 'USD')])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    await waitFor(() => expect(linkedCell('AA licences', 'AA-1')).toHaveTextContent('No shipments linked yet'))
    expect(within(linkedCell('AA licences', 'AA-1')).getByRole('button', { name: /link shipments/i })).toBeInTheDocument()
  })

  it('two currencies stay on two figures and a linked shipment with no value is said, not zeroed', async () => {
    results.aa_licenses = ok([aa('AA-1', 'active', 200)])
    results.shipments = ok([
      shipment('s1', 40000, 'USD'), shipment('s2', 5000, 'USD'), shipment('s3', 12000, 'EUR'), shipment('s4', null, 'USD'),
    ])
    results.licence_shipments = ok(['s1', 's2', 's3', 's4'].map(s => linkRow(s, 'AA-1', null)))
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    await waitFor(() => expect(linkedCell('AA licences', 'AA-1')).toHaveTextContent('EUR 12,000, USD 45,000'))
    const text = linkedCell('AA licences', 'AA-1').textContent!
    expect(text).toContain('(4 shipments)')
    expect(text).toContain('1 without a value')
    expect(text).not.toMatch(/57,000/)
  })

  it('a shipment that only carries the licence number in its text is not counted', async () => {
    results.aa_licenses = ok([aa('AA-1', 'active', 200)])
    results.shipments = ok([shipment('s1', 40000, 'USD', { name: 'AA-1 steel', notes: 'against AA-1' })])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    await waitFor(() => expect(linkedCell('AA licences', 'AA-1')).toHaveTextContent('No shipments linked yet'))
  })

  it('a link of one kind is not read as the other kind', async () => {
    results.aa_licenses = ok([aa('SAME', 'active', 200)])
    results.epcg_licenses = ok([epcg('SAME', 'active', 200)])
    results.shipments = ok([shipment('s1', 40000, 'USD')])
    results.licence_shipments = ok([linkRow('s1', null, 'SAME')])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findAllByText('SAME')
    await waitFor(() => expect(linkedCell('AA licences', 'SAME')).toHaveTextContent('No shipments linked yet'))
    openEpcg()
    await waitFor(() => expect(linkedCell('EPCG licences', 'SAME')).toHaveTextContent('USD 40,000 (1 shipment)'))
  })

  it('a failed load of the links says so and never claims nothing is linked', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = ok([aa('AA-1', 'active', 200)])
    results.licence_shipments = failed
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-1')
    await waitFor(() => expect(linkedCell('AA licences', 'AA-1')).toHaveTextContent("Couldn't load linked shipments"))
    expect(linkedCell('AA licences', 'AA-1')).not.toHaveTextContent('No shipments linked yet')
  })

  describe('the percent met', () => {
    const exportBar = (table: 'AA licences' | 'EPCG licences', no: string, header: string) =>
      cellOf(table, no, header)

    it('EPCG: the bar stays on the typed figure, labelled as entered, and an INR-only link adds a linked percent', async () => {
      results.epcg_licenses = ok([{ ...epcg('EP-1', 'active', 800), export_obligation: 10000, export_fulfilled: 4000 }])
      results.shipments = ok([shipment('s1', 2000, 'INR'), shipment('s2', 3000, 'INR')])
      results.licence_shipments = ok([linkRow('s1', null, 'EP-1'), linkRow('s2', null, 'EP-1')])
      render(<LicenseTracker companyId="co-1" />)
      openEpcg()
      await screen.findByText('EP-1')
      const cell = exportBar('EPCG licences', 'EP-1', 'Progress')
      expect(within(cell).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
      expect(cell).toHaveTextContent('as entered')
      await waitFor(() => expect(cell).toHaveTextContent('50% met by linked shipments'))
    })

    it('EPCG: any linked shipment in another currency shows no linked percent', async () => {
      results.epcg_licenses = ok([{ ...epcg('EP-1', 'active', 800), export_obligation: 10000, export_fulfilled: 4000 }])
      results.shipments = ok([shipment('s1', 2000, 'INR'), shipment('s2', 3000, 'USD')])
      results.licence_shipments = ok([linkRow('s1', null, 'EP-1'), linkRow('s2', null, 'EP-1')])
      render(<LicenseTracker companyId="co-1" />)
      openEpcg()
      await screen.findByText('EP-1')
      await waitFor(() => expect(linkedCell('EPCG licences', 'EP-1')).toHaveTextContent('USD 3,000'))
      const cell = exportBar('EPCG licences', 'EP-1', 'Progress')
      expect(cell).toHaveTextContent('as entered')
      expect(cell).not.toHaveTextContent('met by linked shipments')
    })

    it('AA: the export bar is labelled as entered and the import bar is not touched', async () => {
      results.aa_licenses = ok([{ ...aa('AA-1', 'active', 200), export_obligation: 10000, export_fulfilled: 2500, import_obligation: 10000, import_fulfilled: 1000 }])
      render(<LicenseTracker companyId="co-1" />)
      await screen.findByText('AA-1')
      expect(exportBar('AA licences', 'AA-1', 'Export %')).toHaveTextContent('as entered')
      expect(exportBar('AA licences', 'AA-1', 'Import %')).not.toHaveTextContent('as entered')
    })
  })
})
