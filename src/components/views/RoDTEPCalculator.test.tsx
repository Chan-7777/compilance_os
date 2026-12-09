// RoDTEP Recovery on the design system (02.2-08). The suite drives the real screen
// with only the network edges mocked (the database client, the network functions of
// @/lib/api, the report window). The claim helpers (@/lib/rodtep-claims,
// @/lib/rodtep) and the CSV parsing and register builder run for real, and the
// clock is fixed, so every rupee figure and deadline below is deterministic.
//
// It began as the 02.2-04 characterization of the screen as it was. Selectors moved
// to the new markup RED-first; every rupee figure and every argument a write is given
// is carried over unchanged.
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest'
import { render, screen, waitFor, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'
import { isoDatesIn, pageText } from '@/test/rendered-dates'
import { NOT_COVERED_NOTE } from '@/lib/rodtep-claims'
import type { CompanyProfile } from '@/types'

const h = vi.hoisted(() => ({
  // What the shipments read answers with, and an optional gate that holds it.
  shipments: { data: [] as unknown[] | null, error: null as unknown },
  hold: null as Promise<void> | null,
  // One entry per shipments read, with the filters the screen chained on it.
  reads: [] as { eqs: [string, unknown][]; nots: unknown[][]; orders: unknown[][]; select: string }[],
  api: {
    fetchRodtepRateDetailed: vi.fn(),
    backfillRodtepRates: vi.fn(),
    bulkImportShippingBills: vi.fn(),
    downloadTextFile: vi.fn(),
    updateRodtepClaimStatus: vi.fn(),
    checkHSMismatch: vi.fn(),
    fetchShipmentLineFigures: vi.fn(),
  },
  generateRoDTEPReport: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const read = { eqs: [] as [string, unknown][], nots: [] as unknown[][], orders: [] as unknown[][], select: '' }
      const b: Record<string, unknown> = {}
      b.select = (cols: string) => { read.select = cols; return b }
      b.eq = (col: string, val: unknown) => { read.eqs.push([col, val]); return b }
      b.not = (...args: unknown[]) => { read.nots.push(args); return b }
      b.order = (...args: unknown[]) => { read.orders.push(args); return b }
      b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => {
        if (table === 'shipments') h.reads.push(read)
        const gate = h.hold ?? Promise.resolve()
        return gate.then(() => ({ data: h.shipments.data, error: h.shipments.error })).then(ok, fail)
      }
      return b
    },
  },
}))

// Pure helpers (parseCSV, csvToShippingBills, buildRodtepClaimCSV) stay real.
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, ...h.api }
})

vi.mock('@/lib/rodtep-report', () => ({ generateRoDTEPReport: h.generateRoDTEPReport }))

import { RoDTEPCalculator } from './RoDTEPCalculator'

const profile = { name: 'Acme Exports Pvt Ltd', size: 'small', iec: '0913045672' } as CompanyProfile

// "Today" is 9 Oct 2026, mid-morning UTC, so no deadline depends on the day the
// suite runs. Only Date is faked: promises and user-event keep running.
const TODAY = '2026-10-09T09:00:00Z'

type Row = {
  id: string; name: string; hs_code: string | null; shipment_value: number | null; value_currency: string | null
  shipping_bill_no: string | null; date: string; rodtep_rate: number | null
  rodtep_match_type: 'exact' | 'prefix' | 'default' | null; rodtep_claimed: boolean
  rodtep_claim_status: 'unclaimed' | 'filed' | 'credited' | 'rejected' | null; rodtep_claim_note: string | null
}

function row(over: Partial<Row> & Pick<Row, 'id' | 'name' | 'shipping_bill_no' | 'date'>): Row {
  return {
    hs_code: '72081000', shipment_value: 1_000_000, value_currency: 'INR', rodtep_rate: 2,
    rodtep_match_type: 'exact', rodtep_claimed: false, rodtep_claim_status: 'unclaimed', rodtep_claim_note: null,
    ...over,
  }
}

// Entitlement is value x rate, in INR; the notified window ends 2026-12-31.
const A = row({ id: 's-a', name: 'Steel coils', shipping_bill_no: 'SB-1001', date: '2026-09-01' })                        // 20,000 filing-ready
const B = row({ id: 's-b', name: 'Cotton tees', shipping_bill_no: 'SB-1002', date: '2025-12-01', hs_code: '61091000', shipment_value: 500_000, rodtep_rate: 4 }) // 20,000, due in 53 days
const C = row({ id: 's-c', name: 'Rubber hoses', shipping_bill_no: 'SB-1003', date: '2026-08-15', hs_code: '40093100', shipment_value: 200_000, rodtep_rate: 1.5, rodtep_match_type: 'prefix', rodtep_claim_status: 'rejected', rodtep_claim_note: 'HS mismatch on SB' }) // 3,000 rejected
const D = row({ id: 's-d', name: 'Unlisted goods', shipping_bill_no: 'SB-1004', date: '2026-07-01', hs_code: '99999999', shipment_value: 100_000, rodtep_rate: 0.5, rodtep_match_type: 'default' }) // 500, default rate
const E = row({ id: 's-e', name: 'Late goods', shipping_bill_no: 'SB-1005', date: '2027-01-15', shipment_value: 100_000 })    // 2,000, after the window
const F = row({ id: 's-f', name: 'Old goods', shipping_bill_no: 'SB-1006', date: '2025-06-01', shipment_value: 300_000, rodtep_rate: 1 }) // 3,000, estimated date passed
const G = row({ id: 's-g', name: 'Credited goods', shipping_bill_no: 'SB-1007', date: '2026-06-01', shipment_value: 400_000, rodtep_rate: 2.5, rodtep_claimed: true, rodtep_claim_status: 'credited' }) // 10,000 credited
const NO_BILL = row({ id: 's-h', name: 'No bill yet', shipping_bill_no: null, date: '2026-09-10' })
const FIXTURE: Row[] = [A, B, C, D, E, F, G, NO_BILL]

// Open (unclaimed + rejected): A 20,000 + B 20,000 + C 3,000 + D 500 + E 2,000 + F 3,000 = 48,500 over 6 bills.
// Filing-ready: A, B, F = 43,000 (C is rejected, D is a default rate, E is past the window).

const MISMATCH = {
  mismatch: true, risk: 'high', confidence: 0.9, currentCode: { code: '72081000', description: 'Flat-rolled iron' },
  suggestedCodes: [{ code: '52081100', description: 'Woven cotton', reason: 'cotton', confidence: 0.8 }],
  findings: [], penaltyRisk: 'High', summary: 'The description reads as cotton fabric, not steel.',
}
const CLEAR = { ...MISMATCH, mismatch: false, risk: 'clear', suggestedCodes: [], summary: 'Matches.' }

const NBSP = ' '
const EN_DASH = '–'
const DESCRIPTION = 'See the RoDTEP you have not claimed on your shipping bills and record each claim.'

function showRows(rows: unknown[]) { h.shipments = { data: rows, error: null } }

// The four claim totals are one labelled group; a cell is found by its label.
const statGroup = () => screen.getByRole('group', { name: 'RoDTEP claim totals' })
const statCell = (label: string): HTMLElement => within(statGroup()).getByText(label).parentElement as HTMLElement

async function renderScreen(rows: unknown[] = FIXTURE, companyId: string | null = 'co-1') {
  showRows(rows)
  const user = userEvent.setup()
  const view = render(<RoDTEPCalculator companyProfile={profile} companyId={companyId} />)
  // Loaded when no stat is still waiting (no company: there is no strip at all).
  await waitFor(() => expect(view.container.querySelector('[aria-busy="true"]')).toBeNull())
  return { user, ...view }
}

// The row of a shipping bill: its table row, or its card on a phone.
function rowOf(sb: string): HTMLElement {
  const el = screen.getByText(sb).closest('tr, article')
  if (!el) throw new Error(`no row for ${sb}`)
  return el as HTMLElement
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(TODAY))
  // The ledger reads the window width. vi.restoreAllMocks below also wipes the
  // matchMedia stub from the test setup, so each test sets its own.
  setViewport(1280)
  h.shipments = { data: [], error: null }
  h.hold = null
  h.reads.length = 0
  for (const fn of [...Object.values(h.api), h.generateRoDTEPReport]) fn.mockReset()
  h.api.backfillRodtepRates.mockResolvedValue(0)
  h.api.fetchShipmentLineFigures.mockResolvedValue(new Map())
  h.api.updateRodtepClaimStatus.mockResolvedValue(undefined)
  h.api.checkHSMismatch.mockResolvedValue(CLEAR)
})
afterEach(() => {
  // Unmount first, while the matchMedia stub still answers: a passive effect that
  // runs after restoreAllMocks wipes the stub would throw in useMobile.
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
  resetViewport()
})

describe('RoDTEP Recovery: the page header (D-21, DS-05, DS-06)', () => {
  it('has exactly one h1, "RoDTEP Recovery", and the calculator and summary headings are h2', async () => {
    await renderScreen()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('RoDTEP Recovery')
    expect(screen.getByRole('heading', { level: 2, name: 'Unclaimed RoDTEP across your export history' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'RoDTEP Recovery Calculator' })).toBeInTheDocument()
  })

  it('has the same one h1 with no company', async () => {
    await renderScreen([], null)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('RoDTEP Recovery')
  })

  it('says in one short sentence what the page is for', async () => {
    await renderScreen()
    expect(DESCRIPTION.length).toBeLessThanOrEqual(90)
    expect(screen.getByText(DESCRIPTION)).toBeInTheDocument()
  })

  it('puts the claim register download in the header as the only primary action, and import and template below as secondary and ghost', async () => {
    await renderScreen()
    const header = screen.getByRole('banner')
    const download = within(header).getByRole('button', { name: 'Download claim register (CSV) · 3' })
    expect(download).toHaveAttribute('data-variant', 'primary')
    expect(within(header).queryByRole('button', { name: /Import shipping bills/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Import shipping bills (CSV)' })).toHaveAttribute('data-variant', 'secondary')
    expect(screen.getByRole('button', { name: 'Download template (CSV)' })).toHaveAttribute('data-variant', 'ghost')
  })

  it('disables the download and shows no count on it while the bills load', async () => {
    let release!: () => void
    h.hold = new Promise<void>(r => { release = r })
    showRows(FIXTURE)
    render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" />)
    const download = await screen.findByRole('button', { name: 'Download claim register (CSV)' })
    expect(download).toBeDisabled()
    release()
    expect(await screen.findByRole('button', { name: 'Download claim register (CSV) · 3' })).toBeEnabled()
  })
})

describe('RoDTEP Recovery: the claim summary', () => {
  it('shows the en dash in every stat, no sub-line claim and a loading skeleton while the shipments read is in flight', async () => {
    let release!: () => void
    h.hold = new Promise<void>(r => { release = r })
    showRows(FIXTURE)
    render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" />)
    expect(await screen.findByRole('group', { name: 'RoDTEP claim totals' })).toBeInTheDocument()
    for (const label of ['Unclaimed RoDTEP', 'Filing-ready', 'Credited to date', 'Rejected']) {
      expect(statCell(label)).toHaveTextContent(EN_DASH)
      expect(statCell(label)).toHaveAttribute('aria-busy', 'true')
      expect(statCell(label)).not.toHaveTextContent('₹')
    }
    expect(screen.queryByText(/across \d+ shipping bill/)).toBeNull()
    expect(screen.getByText('Loading')).toBeInTheDocument()
    expect(screen.queryByText('₹48,500')).toBeNull()
    release()
    await waitFor(() => expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹48,500'))
    expect(screen.queryByText('Loading')).toBeNull()
  })

  it('reads the company\'s shipments that have a shipping bill, newest first', async () => {
    await renderScreen()
    expect(h.reads).toHaveLength(1)
    expect(h.reads[0].select).toContain('rodtep_claim_status')
    expect(h.reads[0].eqs).toEqual([['company_id', 'co-1']])
    expect(h.reads[0].nots).toEqual([['shipping_bill_no', 'is', null]])
    expect(h.reads[0].orders).toEqual([['date', { ascending: false }]])
    expect(h.api.backfillRodtepRates).toHaveBeenCalledWith('co-1')
  })

  it('leads with the unclaimed rupee total, then filing-ready, credited to date and rejected, each with its count', async () => {
    await renderScreen()
    const labels = within(statGroup()).getAllByText(/^(Unclaimed RoDTEP|Filing-ready|Credited to date|Rejected)$/).map(e => e.textContent)
    expect(labels).toEqual(['Unclaimed RoDTEP', 'Filing-ready', 'Credited to date', 'Rejected'])
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹48,500')
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('across 6 shipping bills')
    expect(statCell('Filing-ready')).toHaveTextContent('₹43,000')
    expect(statCell('Filing-ready')).toHaveTextContent('3 shipping bills')
    expect(statCell('Credited to date')).toHaveTextContent('₹10,000')
    expect(statCell('Credited to date')).toHaveTextContent('1 shipping bill')
    expect(statCell('Rejected')).toHaveTextContent('₹3,000')
    expect(statCell('Rejected')).toHaveTextContent('1 shipping bill')
    expect(statCell('Unclaimed RoDTEP')).not.toHaveAttribute('aria-busy')
  })

  it('shows a lakh or crore total in compact form with the no-break space', async () => {
    const big = row({ id: 's-big', name: 'Big order', shipping_bill_no: 'SB-7001', date: '2026-09-01', shipment_value: 12_500_000 })
    await renderScreen([big])
    // 125 lakh x 2% = 2,50,000 -> 2.5 lakh
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹2.5 L')
    // toHaveTextContent folds the no-break space, so the raw character is checked on the text itself.
    expect(statCell('Unclaimed RoDTEP').textContent).toContain('₹2.5' + NBSP + 'L')
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('across 1 shipping bill')
    expect(statCell('Unclaimed RoDTEP')).not.toHaveTextContent('across 1 shipping bills')
  })

  it('agrees with the claim helpers for the same rows', async () => {
    const { buildClaimRows, summariseClaims } = await import('@/lib/rodtep-claims')
    const s = summariseClaims(buildClaimRows(FIXTURE, new Map()))
    expect(s.totalOpenInr).toBe(48_500)
    expect(s.open).toHaveLength(6)
    expect(s.totalFilingReadyInr).toBe(43_000)
    expect(s.filingReady).toHaveLength(3)
  })

  it('keeps each conditional sentence, with its wording, in one warning under the strip', async () => {
    await renderScreen()
    const note = screen.getByText(/estimated filing date within 90 days/)
    expect(note).toHaveTextContent('1 estimated filing date within 90 days')
    expect(note).toHaveTextContent('1 rejected — needs escalation, not filing-ready')
    expect(note).toHaveTextContent('1 not in schedule — manual check')
    expect(note).toHaveTextContent('1 dated after the scheme window — not filing-ready')
    expect(note.closest('[role="status"]')).not.toBeNull()
  })

  it('shows no warning when nothing needs doing', async () => {
    await renderScreen([A])
    expect(screen.queryByText(/estimated filing date/)).toBeNull()
    expect(screen.queryByText(/needs escalation/)).toBeNull()
    expect(screen.queryByText(/manual check/)).toBeNull()
    expect(screen.queryByText(/scheme window/)).toBeNull()
  })

  it('leaves a shipment with no shipping bill out of every count', async () => {
    await renderScreen()
    expect(screen.queryByText('No bill yet')).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Mark SB .* as filed$/ })).toHaveLength(6)
  })

  it('shows the error banner for a failed read with Retry loading, and never the empty-history sentence', async () => {
    h.shipments = { data: null, error: { message: 'permission denied' } }
    const user = userEvent.setup()
    render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load your shipping bills.")
    expect(alert).not.toHaveTextContent('permission denied')
    expect(screen.queryByText(/No shipping bills on file yet/)).toBeNull()
    expect(screen.queryByText('No shipping bills yet')).toBeNull()
    expect(screen.queryByRole('group', { name: 'RoDTEP claim totals' })).toBeNull()
    expect(screen.queryByText(/Reload the page/)).toBeNull()
    expect(h.reads).toHaveLength(1)

    // Behaviour change (02.2-08): Retry loading reads again, and the rows come back.
    showRows(FIXTURE)
    await user.click(within(alert).getByRole('button', { name: 'Retry loading' }))
    await waitFor(() => expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹48,500'))
    expect(h.reads).toHaveLength(2)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(h.api.backfillRodtepRates).toHaveBeenCalledTimes(1)
  })

  it('keeps the error banner when Retry loading fails again', async () => {
    h.shipments = { data: null, error: { message: 'down' } }
    const user = userEvent.setup()
    render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" />)
    await user.click(await screen.findByRole('button', { name: 'Retry loading' }))
    await waitFor(() => expect(h.reads).toHaveLength(2))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your shipping bills.")
    expect(screen.queryByText('No shipping bills yet')).toBeNull()
  })

  it('keeps the rows when only the line-figures read fails', async () => {
    h.api.fetchShipmentLineFigures.mockRejectedValue(new Error('down'))
    await renderScreen()
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹48,500')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows an empty state titled "No shipping bills yet" with the existing sentence and a secondary import button', async () => {
    await renderScreen([])
    expect(screen.getByRole('heading', { level: 2, name: 'No shipping bills yet' })).toBeInTheDocument()
    expect(screen.getByText(/^No shipping bills on file yet\. Import a CSV of your last 12–24 months of shipping bills \(from ICEGATE, your CHA, or Tally\) to see everything you have not claimed — in one pass\.$/)).toBeInTheDocument()
    const imports = screen.getAllByRole('button', { name: 'Import shipping bills (CSV)' })
    expect(imports).toHaveLength(2)
    for (const b of imports) expect(b).toHaveAttribute('data-variant', 'secondary')
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹0')
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('across 0 shipping bills')
    expect(screen.getByRole('button', { name: 'Download claim register (CSV) · 0' })).toBeDisabled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the sign-in note as an info banner and reads nothing when there is no company', async () => {
    await renderScreen([], null)
    const note = screen.getByText('Sign in and complete your company profile to see your shipping bills.')
    expect(note.closest('[role="status"]')).not.toBeNull()
    expect(screen.queryByText('No shipping bills yet')).toBeNull()
    expect(screen.queryByRole('group', { name: 'RoDTEP claim totals' })).toBeNull()
    expect(h.reads).toHaveLength(0)
    expect(h.api.backfillRodtepRates).not.toHaveBeenCalled()
  })

  it('says how many shipments the backfill fixed, as plain text, and still loads when the backfill fails', async () => {
    h.api.backfillRodtepRates.mockResolvedValue(3)
    await renderScreen()
    expect(screen.getByText('3 shipments had no cached rate — fixed on load')).toBeInTheDocument()
  })

  it('still loads the rows when the backfill throws', async () => {
    h.api.backfillRodtepRates.mockRejectedValue(new Error('edge down'))
    await renderScreen()
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹48,500')
    expect(screen.queryByText(/had no cached rate/)).toBeNull()
  })
})


describe('RoDTEP Recovery: the claim rows', () => {
  it('is a ledger with one column per field of a claim, in order', async () => {
    await renderScreen()
    const table = screen.getByRole('table', { name: 'RoDTEP claims' })
    expect(within(table).getAllByRole('columnheader').map(c => c.textContent)).toEqual([
      'Shipment', 'SB no', 'HS code', 'Rate', 'Entitlement', 'Filing deadline', 'Status', 'Actions',
    ])
    expect(within(table).getAllByRole('row')).toHaveLength(7)
  })

  it('lists every open claim with its bill, HS code, rate, match badge, entitlement, deadline and status', async () => {
    await renderScreen()
    const a = within(rowOf('SB-1001'))
    expect(a.getByText('Steel coils')).toBeInTheDocument()
    expect(a.getByText('72081000')).toBeInTheDocument()
    expect(a.getByText('2%')).toBeInTheDocument()
    expect(a.getByText('Exact match')).toHaveAttribute('data-variant', 'success')
    expect(a.getByText('₹20,000')).toBeInTheDocument()
    const due = a.getByText('file by ~1 Sep 2027 (est. from shipment date)')
    expect(due).toHaveAttribute('title', expect.stringContaining('Estimated as one year from the shipment date'))
    // getByText folds U+00A0 to a space, so the no-break check reads textContent: the date never splits.
    expect(due.textContent).toBe(`file by ~1${NBSP}Sep${NBSP}2027 (est. from shipment date)`)
    expect(a.getByText('Unclaimed')).toHaveAttribute('data-variant', 'warning')

    expect(within(rowOf('SB-1002')).getByText('file by ~1 Dec 2026 (est. from shipment date)')).toBeInTheDocument()
    expect(within(rowOf('SB-1003')).getByText('Estimated')).toHaveAttribute('data-variant', 'warning')
    expect(within(rowOf('SB-1004')).getByText('Not in schedule')).toHaveAttribute('data-variant', 'danger')
    expect(within(rowOf('SB-1006')).getByText('est. date passed (~1 Jun 2026, from shipment date)')).toBeInTheDocument()
  })

  it('shows a per-line shipment\'s rate basis instead of a single rate', async () => {
    h.api.fetchShipmentLineFigures.mockResolvedValue(new Map([
      ['s-a', {
        primaryHs: '72081000',
        rodtep: {
          amountInr: 5000, claimable: true, complete: false,
          lines: [
            { line: {}, ratePct: 2, matchType: 'exact', amountInr: 5000, claimable: true },
            { line: {}, ratePct: 0, matchType: 'exact', amountInr: null, claimable: false },
          ],
        },
      }],
    ]) as never)
    await renderScreen([A])
    const a = within(rowOf('SB-1001'))
    expect(a.getByText('2 invoice lines, rate per line (some lines have no figure)')).toBeInTheDocument()
    expect(a.queryByText('Exact match')).toBeNull()
    expect(a.getByText('₹5,000')).toBeInTheDocument()
  })

  it('reads the rate basis in the singular for a shipment with one invoice line', async () => {
    h.api.fetchShipmentLineFigures.mockResolvedValue(new Map([
      ['s-a', {
        primaryHs: '72081000',
        rodtep: {
          amountInr: 5000, claimable: true, complete: true,
          lines: [{ line: {}, ratePct: 2, matchType: 'exact', amountInr: 5000, claimable: true }],
        },
      }],
    ]) as never)
    await renderScreen([A])
    const a = within(rowOf('SB-1001'))
    expect(a.getByText('1 invoice line, rate per line')).toBeInTheDocument()
  })

  it('reads the rate basis in the plural for a shipment with two complete invoice lines', async () => {
    h.api.fetchShipmentLineFigures.mockResolvedValue(new Map([
      ['s-a', {
        primaryHs: '72081000',
        rodtep: {
          amountInr: 9000, claimable: true, complete: true,
          lines: [
            { line: {}, ratePct: 2, matchType: 'exact', amountInr: 5000, claimable: true },
            { line: {}, ratePct: 2, matchType: 'exact', amountInr: 4000, claimable: true },
          ],
        },
      }],
    ]) as never)
    await renderScreen([A])
    const a = within(rowOf('SB-1001'))
    expect(a.getByText('2 invoice lines, rate per line')).toBeInTheDocument()
  })

  it('says a claim after the scheme window is not covered, instead of a filing date', async () => {
    await renderScreen()
    const e = within(rowOf('SB-1005'))
    expect(e.getByText('Not covered: no notified rate after 2026-12-31 (DGFT may extend the scheme)')).toBeInTheDocument()
    expect(e.queryByText(/file by/)).toBeNull()
  })

  it('shows a rejected claim\'s note and a danger Rejected badge on its row', async () => {
    await renderScreen()
    const c = within(rowOf('SB-1003'))
    expect(c.getByText('Rejection: HS mismatch on SB')).toBeInTheDocument()
    expect(c.getByText('Rejected')).toHaveAttribute('data-variant', 'danger')
  })

  it('does not list a credited claim among the open ones', async () => {
    await renderScreen()
    expect(screen.queryByText('Credited goods')).toBeNull()
    expect(screen.queryByText('SB-1007')).toBeNull()
  })

  it('names each action with the shipping bill: Mark filed, Mark credited and Mark rejected, ghost write buttons', async () => {
    await renderScreen()
    const a = within(rowOf('SB-1001'))
    for (const [visible, name] of [
      ['Mark filed', 'Mark SB SB-1001 as filed'],
      ['Mark credited', 'Mark SB SB-1001 as credited'],
      ['Mark rejected', 'Mark SB SB-1001 as rejected'],
    ]) {
      const b = a.getByRole('button', { name })
      expect(b).toHaveTextContent(visible)
      expect(b).toHaveAttribute('data-variant', 'ghost')
    }
  })

  it('shows 12 rows, reveals the rest with Show all and hides them with Show fewer', async () => {
    const many = Array.from({ length: 14 }, (_, i) => row({
      id: `m-${i}`, name: `Bulk ${i}`, shipping_bill_no: `SB-90${String(i).padStart(2, '0')}`, date: '2026-09-01',
    }))
    const { user } = await renderScreen(many)
    const filed = () => screen.getAllByRole('button', { name: /^Mark SB .* as filed$/ })
    expect(filed()).toHaveLength(12)
    expect(screen.queryByText('SB-9013')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Show all 14 shipping bills' }))
    expect(filed()).toHaveLength(14)
    expect(screen.getByText('SB-9013')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show fewer shipping bills' }))
    expect(filed()).toHaveLength(12)
    expect(screen.queryByText('SB-9013')).toBeNull()
  })

  it('offers no Show all at 12 rows or fewer', async () => {
    await renderScreen()
    expect(screen.queryByRole('button', { name: /show all/i })).toBeNull()
  })

  it('at 390px lists the claims as cards with the SB number as title and the three actions (DS-08)', async () => {
    setViewport(390)
    await renderScreen()
    expect(screen.queryByRole('table')).toBeNull()
    const list = screen.getByRole('list', { name: 'RoDTEP claims' })
    expect(within(list).getAllByRole('article')).toHaveLength(6)
    const card = within(list).getByText('SB-1001').closest('article') as HTMLElement
    expect(card).not.toBeNull()
    for (const verb of ['filed', 'credited', 'rejected']) {
      expect(within(card).getByRole('button', { name: `Mark SB SB-1001 as ${verb}` })).toHaveAttribute('data-variant', 'ghost')
    }
    expect(within(card).getByText('Steel coils')).toBeInTheDocument()
    expect(within(card).getByText('₹20,000')).toBeInTheDocument()
    expect(statGroup()).toHaveClass('ds-stats')
    expect(screen.getAllByRole('button', { name: 'Import shipping bills (CSV)' })[0]).toHaveAttribute('data-variant', 'secondary')
  })

  it('at 390px the card prints the filing deadline in the display date format (DS-03)', async () => {
    setViewport(390)
    await renderScreen()
    const card = rowOf('SB-1001')
    expect(card.tagName).toBe('ARTICLE')
    expect(within(card).getByText('file by ~1 Sep 2027 (est. from shipment date)')).toBeInTheDocument()
  })
})

describe('RoDTEP Recovery: status writes', () => {
  const mark = (user: ReturnType<typeof userEvent.setup>, sb: string, verb: 'filed' | 'credited' | 'rejected') =>
    user.click(screen.getByRole('button', { name: `Mark SB ${sb} as ${verb}` }))
  const noRow = (sb: string) => expect(screen.queryByText(sb)).toBeNull()

  it('Mark credited writes (shipment id, credited, undefined), moves the claim out of the open total and into credited', async () => {
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'credited')
    await waitFor(() => noRow('SB-1001'))
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1)
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'credited', undefined)
    expect(h.api.checkHSMismatch).not.toHaveBeenCalled()
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹28,500')
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('across 5 shipping bills')
    expect(statCell('Credited to date')).toHaveTextContent('₹30,000')
    expect(statCell('Credited to date')).toHaveTextContent('2 shipping bills')
  })

  it('Mark rejected opens a Rejection reason field, and Save reason writes (shipment id, rejected, the note) and keeps the claim open', async () => {
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'rejected')
    expect(h.api.updateRodtepClaimStatus).not.toHaveBeenCalled()
    const note = screen.getByLabelText('Rejection reason')
    expect(note).toHaveValue('')
    await user.type(note, 'Query raised on ICEGATE')
    await user.click(screen.getByRole('button', { name: 'Save reason' }))
    await waitFor(() => expect(screen.queryByLabelText('Rejection reason')).toBeNull())
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1)
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'rejected', 'Query raised on ICEGATE')
    const a = within(rowOf('SB-1001'))
    expect(a.getByText('Rejection: Query raised on ICEGATE')).toBeInTheDocument()
    expect(a.getByText('Rejected')).toHaveAttribute('data-variant', 'danger')
    // Still money not yet received: the open total is unchanged, the filing-ready one is not.
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹48,500')
    expect(screen.getByText(/2 rejected — needs escalation, not filing-ready/)).toBeInTheDocument()
    expect(statCell('Filing-ready')).toHaveTextContent('₹23,000')
  })

  it('Mark rejected on an already rejected claim opens the field with the saved note, and a second press closes it', async () => {
    const { user } = await renderScreen()
    await mark(user, 'SB-1003', 'rejected')
    expect(screen.getByLabelText('Rejection reason')).toHaveValue('HS mismatch on SB')
    await mark(user, 'SB-1003', 'rejected')
    expect(screen.queryByLabelText('Rejection reason')).toBeNull()
    expect(h.api.updateRodtepClaimStatus).not.toHaveBeenCalled()
  })

  it('Mark filed with no mismatch asks nothing and writes (shipment id, filed, undefined)', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    await waitFor(() => noRow('SB-1001'))
    expect(h.api.checkHSMismatch).toHaveBeenCalledWith({ hsCode: '72081000', productDescription: 'Steel coils' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(confirm).not.toHaveBeenCalled()
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1)
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'filed', undefined)
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹28,500')
  })

  it('Mark filed with a mismatch asks first in the ds dialog, with the HS code, name, summary and suggested code in the body', async () => {
    h.api.checkHSMismatch.mockResolvedValue(MISMATCH)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    const dialog = await screen.findByRole('dialog', { name: 'HS code may not match the goods description' })
    expect(dialog).toHaveTextContent('72081000 - "Steel coils"')
    expect(dialog).toHaveTextContent('The description reads as cotton fabric, not steel.')
    expect(dialog).toHaveTextContent('Suggested: 52081100')
    expect(dialog).toHaveTextContent('This is the mismatch that gets RoDTEP claims rejected. File anyway?')
    expect(within(dialog).getByRole('button', { name: 'Mark as filed' })).toHaveAttribute('data-variant', 'primary')
    expect(within(dialog).getByRole('button', { name: 'Check HS code first' })).toBeInTheDocument()
    expect(h.api.updateRodtepClaimStatus).not.toHaveBeenCalled()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('keeps the body\'s line breaks', async () => {
    h.api.checkHSMismatch.mockResolvedValue(MISMATCH)
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    const dialog = await screen.findByRole('dialog')
    const body = within(dialog).getByText(/72081000 - "Steel coils"/)
    expect(body.textContent).toBe(
      '72081000 - "Steel coils"\n\nThe description reads as cotton fabric, not steel.\n\nSuggested: 52081100\n\nThis is the mismatch that gets RoDTEP claims rejected. File anyway?',
    )
  })

  it('Check HS code first writes nothing, leaves the claim open and its buttons usable', async () => {
    h.api.checkHSMismatch.mockResolvedValue(MISMATCH)
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    await user.click(await screen.findByRole('button', { name: 'Check HS code first' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(h.api.updateRodtepClaimStatus).not.toHaveBeenCalled()
    const a = within(rowOf('SB-1001'))
    await waitFor(() => expect(a.getByRole('button', { name: 'Mark SB SB-1001 as filed' })).toBeEnabled())
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹48,500')
  })

  it('Escape closes the dialog and writes nothing', async () => {
    h.api.checkHSMismatch.mockResolvedValue(MISMATCH)
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(h.api.updateRodtepClaimStatus).not.toHaveBeenCalled()
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹48,500')
  })

  it('leaving the screen while the dialog is open writes nothing', async () => {
    h.api.checkHSMismatch.mockResolvedValue(MISMATCH)
    const { user, unmount } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    await screen.findByRole('dialog')
    unmount()
    await new Promise(r => setTimeout(r, 0))
    expect(h.api.updateRodtepClaimStatus).not.toHaveBeenCalled()
  })

  it('Mark as filed in the dialog writes (shipment id, filed, undefined)', async () => {
    h.api.checkHSMismatch.mockResolvedValue(MISMATCH)
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    await user.click(await screen.findByRole('button', { name: 'Mark as filed' }))
    await waitFor(() => expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1))
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'filed', undefined)
    await waitFor(() => noRow('SB-1001'))
  })

  it('a mismatch the checker rates clear does not ask', async () => {
    h.api.checkHSMismatch.mockResolvedValue({ ...MISMATCH, risk: 'clear' })
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    await waitFor(() => expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'filed', undefined))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Mark filed when the checker rejects writes without asking', async () => {
    h.api.checkHSMismatch.mockRejectedValue(new Error('checker unavailable'))
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    await waitFor(() => expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1))
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'filed', undefined)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Mark filed on a claim with no goods name skips the check and writes', async () => {
    const nameless = row({ id: 's-n', name: '', shipping_bill_no: 'SB-3001', date: '2026-09-01' })
    const { user } = await renderScreen([nameless])
    await mark(user, 'SB-3001', 'filed')
    await waitFor(() => expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-n', 'filed', undefined))
    expect(h.api.checkHSMismatch).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('disables the claim\'s buttons while the mismatch check is in flight', async () => {
    let finish!: (v: unknown) => void
    h.api.checkHSMismatch.mockReturnValue(new Promise(r => { finish = r }))
    const { user } = await renderScreen()
    await mark(user, 'SB-1001', 'filed')
    const a = within(rowOf('SB-1001'))
    await waitFor(() => expect(a.getByRole('button', { name: 'Mark SB SB-1001 as filed' })).toBeDisabled())
    expect(a.getByRole('button', { name: 'Mark SB SB-1001 as credited' })).toBeDisabled()
    expect(a.getByRole('button', { name: 'Mark SB SB-1001 as rejected' })).toBeDisabled()
    expect(within(rowOf('SB-1002')).getByRole('button', { name: 'Mark SB SB-1002 as filed' })).toBeEnabled()
    finish(CLEAR)
    await waitFor(() => noRow('SB-1001'))
  })

  describe('a status write that fails (behaviour fix, 02.2-08)', () => {
    it('shows an error banner naming the shipping bill, logs it, keeps the old status and re-enables the buttons', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      h.api.updateRodtepClaimStatus.mockRejectedValue(new Error('rls denied'))
      const { user } = await renderScreen()
      await mark(user, 'SB-1001', 'credited')
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent("Couldn't save the claim status for SB SB-1001. Nothing was changed; try again.")
      expect(alert).not.toHaveTextContent('rls denied')
      expect(log).toHaveBeenCalled()
      const a = within(rowOf('SB-1001'))
      expect(a.getByText('Unclaimed')).toBeInTheDocument()
      await waitFor(() => expect(a.getByRole('button', { name: 'Mark SB SB-1001 as credited' })).toBeEnabled())
      expect(statCell('Unclaimed RoDTEP')).toHaveTextContent('₹48,500')
      expect(statCell('Credited to date')).toHaveTextContent('₹10,000')
    })

    it('keeps the typed rejection reason when saving it fails, and the next status action clears the banner', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      h.api.updateRodtepClaimStatus.mockRejectedValueOnce(new Error('down'))
      const { user } = await renderScreen()
      await mark(user, 'SB-1001', 'rejected')
      await user.type(screen.getByLabelText('Rejection reason'), 'Query raised')
      await user.click(screen.getByRole('button', { name: 'Save reason' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('SB-1001')
      expect(screen.getByLabelText('Rejection reason')).toHaveValue('Query raised')
      expect(within(rowOf('SB-1001')).queryByText(/Rejection:/)).toBeNull()

      await mark(user, 'SB-1002', 'credited')
      await waitFor(() => noRow('SB-1002'))
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })
})

// ── Single-shipment calculator ──────────────────────────────────────────────

const RATE = { rate: 2.5, matchType: 'exact', matchedHs: '72081000', validFrom: null, validUntil: null }

const hsField = () => screen.getByLabelText('HS code (4–8 digits)')
const valueField = () => screen.getByLabelText('Export value (FOB, ₹)')
// The result is one labelled group of two figures; a cell is found by its label.
const resultCell = (label: string): HTMLElement =>
  within(screen.getByRole('group', { name: 'RoDTEP estimate' })).getByText(label).parentElement as HTMLElement
// A preset is found by its exact text, so a missing no-break space fails the lookup.
const preset = (label: string): HTMLElement => {
  const b = screen.getAllByRole('button').find(x => x.textContent === label)
  if (!b) throw new Error(`no preset button with the exact text ${JSON.stringify(label)}`)
  return b
}

async function calculate(user: ReturnType<typeof userEvent.setup>, hs = '72081000') {
  await user.type(hsField(), hs)
  await user.click(screen.getByRole('button', { name: 'Calculate entitlement' }))
}

describe('RoDTEP Recovery: the single-shipment calculator', () => {
  it('has HS code and export value as ds text fields, with the value starting at ₹10 L', async () => {
    await renderScreen([])
    expect(hsField()).toHaveClass('ds-control')
    expect(hsField()).toHaveAttribute('placeholder', 'e.g. 72081000')
    expect(valueField()).toHaveClass('ds-control')
    expect(valueField()).toHaveValue(1_000_000)
    expect(screen.getByText('Enter your HS code and FOB export value to estimate entitlement for a single shipment.')).toBeInTheDocument()
  })

  it('keeps the calculator when the bills fail to load', async () => {
    h.shipments = { data: null, error: { message: 'down' } }
    render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" />)
    await screen.findByRole('alert')
    expect(hsField()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Calculate entitlement' })).toBeEnabled()
  })

  it('is the only other primary action on the page: presets are secondary, report secondary, reset ghost', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await calculate(user)
    await screen.findByRole('group', { name: 'RoDTEP estimate' })
    const primaries = screen.getAllByRole('button').filter(b => b.getAttribute('data-variant') === 'primary')
    expect(primaries.map(b => b.textContent)).toEqual(['Download claim register (CSV) · 0', 'Calculate entitlement'])
    expect(screen.getByRole('button', { name: 'Download report' })).toHaveAttribute('data-variant', 'secondary')
    expect(screen.getByRole('button', { name: 'Reset calculator' })).toHaveAttribute('data-variant', 'ghost')
    expect(preset('₹5 L')).toHaveAttribute('data-variant', 'secondary')
  })

  it('asks for at least a 4-digit HS code and does not look a rate up', async () => {
    const { user } = await renderScreen([])
    await calculate(user, '12')
    expect(screen.getByText('Enter at least a 4-digit HS code').closest('[role="alert"]')).not.toBeNull()
    expect(h.api.fetchRodtepRateDetailed).not.toHaveBeenCalled()
    expect(screen.queryByRole('group', { name: 'RoDTEP estimate' })).toBeNull()
  })

  it('asks for an export value above zero and does not look a rate up', async () => {
    const { user } = await renderScreen([])
    await user.clear(valueField())
    await calculate(user)
    expect(screen.getByText('Enter a valid export value')).toBeInTheDocument()
    expect(h.api.fetchRodtepRateDetailed).not.toHaveBeenCalled()
  })

  it('looks the HS code up and shows the rounded export value times the rate', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByRole('group', { name: 'RoDTEP estimate' })).toBeInTheDocument()
    expect(h.api.fetchRodtepRateDetailed).toHaveBeenCalledTimes(1)
    expect(h.api.fetchRodtepRateDetailed).toHaveBeenCalledWith('72081000')
    expect(resultCell('Estimated entitlement')).toHaveTextContent('₹25,000')
    expect(resultCell('Estimated entitlement')).toHaveTextContent('Unclaimed RoDTEP on ₹10 L export value')
    expect(resultCell('RoDTEP rate')).toHaveTextContent('2.5%')
    expect(resultCell('RoDTEP rate')).toHaveTextContent('Appendix 4R · row 72081000')
    expect(screen.getByText('Exact match')).toHaveAttribute('data-variant', 'success')
    expect(screen.getByText(/Calculation: ₹10 L × 2\.5% = ₹25,000\./)).toBeInTheDocument()
    expect(screen.getByText(/^How we got this: 8-digit HS code found in Appendix 4R\. Filing-ready\./)).toBeInTheDocument()
  })

  it('rounds a fractional entitlement to the rupee', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue({ ...RATE, rate: 1.7 })
    const { user } = await renderScreen([])
    await user.clear(valueField())
    await user.type(valueField(), '123457')
    await calculate(user)
    // 123457 x 1.7% = 2098.769
    expect(await screen.findByText('₹2,099')).toBeInTheDocument()
  })

  it.each([
    ['₹5 L', '₹5 L', '₹12,500'],
    ['₹10 L', '₹10 L', '₹25,000'],
    ['₹50 L', '₹50 L', '₹1,25,000'],
    ['₹1 Cr', '₹1 Cr', '₹2,50,000'],
  ])('the %j preset sets the value used by the next calculation', async (label, shown, entitlement) => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await user.click(preset(label))
    await calculate(user)
    await screen.findByRole('group', { name: 'RoDTEP estimate' })
    expect(resultCell('Estimated entitlement')).toHaveTextContent(`Unclaimed RoDTEP on ${shown} export value`)
    expect(resultCell('Estimated entitlement')).toHaveTextContent(entitlement)
  })

  it('marks the chosen preset with aria-pressed, and none when the value is typed', async () => {
    const { user } = await renderScreen([])
    const labels = ['₹5 L', '₹10 L', '₹50 L', '₹1 Cr']
    const pressed = () => labels.map(l => preset(l).getAttribute('aria-pressed'))
    expect(pressed()).toEqual(['false', 'true', 'false', 'false'])
    await user.click(preset('₹50 L'))
    expect(pressed()).toEqual(['false', 'false', 'true', 'false'])
    expect(valueField()).toHaveValue(5_000_000)
    await user.clear(valueField())
    await user.type(valueField(), '123')
    expect(pressed()).toEqual(['false', 'false', 'false', 'false'])
  })

  it('clears a shown result when the value, a preset or the HS code changes', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await calculate(user)
    await screen.findByRole('group', { name: 'RoDTEP estimate' })
    await user.click(preset('₹5 L'))
    expect(screen.queryByRole('group', { name: 'RoDTEP estimate' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Calculate entitlement' }))
    await screen.findByRole('group', { name: 'RoDTEP estimate' })
    await user.type(hsField(), '0')
    expect(screen.queryByRole('group', { name: 'RoDTEP estimate' })).toBeNull()
  })

  it('shows the connection error when the rate lookup rejects, and leaves the button usable', async () => {
    h.api.fetchRodtepRateDetailed.mockRejectedValue(new Error('network'))
    const { user } = await renderScreen([])
    await calculate(user)
    const text = await screen.findByText('Could not fetch RoDTEP rate. Check your connection.')
    expect(text.closest('[role="alert"]')).not.toBeNull()
    expect(screen.queryByRole('group', { name: 'RoDTEP estimate' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Calculate entitlement' })).toBeEnabled()
  })

  it('disables the button and says so while the rate is being fetched', async () => {
    let finish!: (v: unknown) => void
    h.api.fetchRodtepRateDetailed.mockReturnValue(new Promise(r => { finish = r }))
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByRole('button', { name: 'Fetching rate…' })).toBeDisabled()
    finish(RATE)
    expect(await screen.findByRole('group', { name: 'RoDTEP estimate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Calculate entitlement' })).toBeEnabled()
  })

  it('names the Notification 60 half-rate window for chapter 25 and above only, as an info banner after a calculation', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await user.type(hsField(), '72081000')
    expect(screen.getByText(/^Chapter 72: half this rate for let-export dates 23 Feb/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Calculate entitlement' }))
    const note = await screen.findByText(/^Notification 60\/2025-26: Ch 25\+ exports/)
    expect(note.closest('[role="status"]')).not.toBeNull()

    await user.clear(hsField())
    await user.type(hsField(), '10063020')
    expect(screen.queryByText(/half this rate/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Calculate entitlement' }))
    expect(await screen.findByText(/Calculation:/)).toBeInTheDocument()
    expect(screen.queryByText(/^Notification 60\/2025-26/)).toBeNull()
  })

  it('shows a NIL line as not eligible: no calculation, a zero entitlement, the reason in an info banner', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue({ ...RATE, rate: 0 })
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByText('NIL (not eligible)')).toHaveAttribute('data-variant', 'neutral')
    expect(resultCell('Estimated entitlement')).toHaveTextContent('₹0')
    expect(resultCell('RoDTEP rate')).toHaveTextContent('NIL')
    const reason = screen.getByText(/printed NIL in Appendix 4R: listed, not eligible for RoDTEP\./)
    expect(reason.closest('[role="status"]')).not.toBeNull()
    expect(screen.queryByText(/Calculation:/)).toBeNull()
  })

  it('Download report hands the HS code, export value, rate, company and match to generateRoDTEPReport', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await calculate(user)
    await user.click(await screen.findByRole('button', { name: 'Download report' }))
    expect(h.generateRoDTEPReport).toHaveBeenCalledTimes(1)
    expect(h.generateRoDTEPReport).toHaveBeenCalledWith('72081000', 1_000_000, 2.5, 'Acme Exports Pvt Ltd', 'exact', '72081000', undefined)
  })

  it('Download report for a NIL line adds the rate text and the reason', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue({ ...RATE, rate: 0 })
    const { user } = await renderScreen([])
    await calculate(user)
    await user.click(await screen.findByRole('button', { name: 'Download report' }))
    expect(h.generateRoDTEPReport).toHaveBeenCalledWith('72081000', 1_000_000, 0, 'Acme Exports Pvt Ltd', 'exact', '72081000', {
      rateText: 'NIL',
      reason: 'Tariff item 72081000 is printed NIL in Appendix 4R: listed, not eligible for RoDTEP.',
    })
  })

  it('Reset calculator clears the result, the HS code and the value', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await user.click(preset('₹5 L'))
    await calculate(user)
    await screen.findByRole('group', { name: 'RoDTEP estimate' })
    await user.click(screen.getByRole('button', { name: 'Reset calculator' }))
    expect(screen.queryByRole('group', { name: 'RoDTEP estimate' })).toBeNull()
    expect(hsField()).toHaveValue('')
    expect(valueField()).toHaveValue(1_000_000)
  })

  it('at 390px stacks the calculator in one column with ds fields and buttons (DS-08)', async () => {
    setViewport(390)
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    expect(hsField()).toHaveClass('ds-control')
    expect(valueField()).toHaveClass('ds-control')
    const calc = screen.getByRole('button', { name: 'Calculate entitlement' })
    expect(calc).toHaveClass('ds-btn')
    await calculate(user)
    await screen.findByRole('group', { name: 'RoDTEP estimate' })
    expect(screen.getByRole('button', { name: 'Download report' })).toHaveClass('ds-btn')
    expect(screen.getByRole('button', { name: 'Reset calculator' })).toHaveClass('ds-btn')
  })
})

// "Today" is the user's calendar day. At 00:30 on 1 Jan 2027 in India the UTC day is still
// 31 Dec 2026, which made the rate check and the register's file name a day behind.
describe('RoDTEP Recovery: "today" is the local calendar day (02.2-08)', () => {
  const original = process.env.TZ
  beforeAll(() => { process.env.TZ = 'Asia/Kolkata' })
  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })
  const JUST_AFTER_MIDNIGHT_IST = '2026-12-31T19:00:00Z'   // 00:30 IST on 1 Jan 2027

  it('checks the rate window against the local day: a row valid until 31 Dec has already left the schedule', async () => {
    vi.setSystemTime(new Date(JUST_AFTER_MIDNIGHT_IST))
    h.api.fetchRodtepRateDetailed.mockResolvedValue({ ...RATE, validUntil: '2026-12-31' })
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByText(/left Appendix 4R after 2026-12-31/)).toBeInTheDocument()
    expect(resultCell('Estimated entitlement')).toHaveTextContent('₹0')
    expect(screen.queryByText(/Calculation:/)).toBeNull()
  })

  it('still quotes the rate on 31 Dec itself', async () => {
    vi.setSystemTime(new Date('2026-12-31T05:00:00Z'))   // 10:30 IST on 31 Dec
    h.api.fetchRodtepRateDetailed.mockResolvedValue({ ...RATE, validUntil: '2026-12-31' })
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByText(/Calculation:/)).toBeInTheDocument()
    expect(screen.queryByText(/left Appendix 4R/)).toBeNull()
  })

  it('names the claim register file with the local day', async () => {
    vi.setSystemTime(new Date(JUST_AFTER_MIDNIGHT_IST))
    const { user } = await renderScreen()
    await user.click(registerButton(3))
    expect(h.api.downloadTextFile.mock.calls[0][0]).toBe('rodtep-claim-register-2027-01-01.csv')
  })
})

// ── CSV import ──────────────────────────────────────────────────────────────

const BILLS_CSV = [
  'shipping_bill_no,sb_date,hs_code,description,fob_value,currency,destination,buyer',
  '1234567,15/03/2026,72081000,Hot-rolled steel coils,45000,USD,EU,Muller Stahl GmbH',
  '1234890,02/04/2026,61091000,Cotton T-shirts,12000,EUR,EU,Textil Nord AB',
].join('\n')

const IMPORTED = {
  inserted: 2, updated: 1, linked: 0, skippedDuplicates: 0, rejected: [], iecUnchecked: 0, invoiceNotFound: 0,
  totalEntitlementINR: 48_000, byMatchType: { exact: 2, prefix: 1, default: 0 },
}

function fileInput(container: HTMLElement): HTMLInputElement {
  return container.querySelector('input[type="file"]') as HTMLInputElement
}
// jsdom's File has no .text(), which the screen reads the upload with.
function csvFile(text: string) {
  const file = new File([text], 'bills.csv', { type: 'text/csv' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) })
  return file
}

const importButton = () => screen.getAllByRole('button', { name: 'Import shipping bills (CSV)' })[0]

describe('RoDTEP Recovery: shipping-bill CSV import', () => {
  it('Import shipping bills opens the file picker', async () => {
    const { user, container } = await renderScreen([])
    const click = vi.spyOn(fileInput(container), 'click')
    await user.click(importButton())
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('imports the file\'s bills for the company, shows the counts in an ok banner and reloads the claims', async () => {
    h.api.bulkImportShippingBills.mockResolvedValue(IMPORTED)
    const { user, container } = await renderScreen([])
    expect(h.reads).toHaveLength(1)
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    const result = await screen.findByText(/^2 new, 1 updated shipment/)
    expect(result.closest('[role="status"]')).not.toBeNull()
    expect(h.api.bulkImportShippingBills).toHaveBeenCalledTimes(1)
    const [bills, companyId] = h.api.bulkImportShippingBills.mock.calls[0]
    expect(companyId).toBe('co-1')
    expect(bills).toEqual([
      expect.objectContaining({ shippingBillNo: '1234567', date: '2026-03-15', hsCode: '72081000', fobValue: 45000, currency: 'USD' }),
      expect.objectContaining({ shippingBillNo: '1234890', date: '2026-04-02', hsCode: '61091000', fobValue: 12000, currency: 'EUR' }),
    ])
    expect(result).toHaveTextContent('→ ₹48,000 entitlement on these bills')
    expect(result).toHaveTextContent('2 exact / 1 estimated / 0 not in schedule')
    expect(h.reads).toHaveLength(2)
  })

  it('after a successful import calls onImported once and offers the way back to the home', async () => {
    h.api.bulkImportShippingBills.mockResolvedValue(IMPORTED)
    const onImported = vi.fn()
    const onGoHome = vi.fn()
    showRows([])
    const user = userEvent.setup()
    const { container } = render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" onImported={onImported} onGoHome={onGoHome} />)
    await waitFor(() => expect(h.reads).toHaveLength(1))
    expect(screen.queryByRole('button', { name: 'Back to Home' })).toBeNull()
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    const back = await screen.findByRole('button', { name: 'Back to Home' })
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1))
    expect(back).toHaveAttribute('data-variant', 'secondary')
    await user.click(back)
    expect(onGoHome).toHaveBeenCalledTimes(1)
  })

  it('a failed import calls neither and offers no way back', async () => {
    h.api.bulkImportShippingBills.mockRejectedValue(new Error('Import failed'))
    const onImported = vi.fn()
    showRows([])
    const user = userEvent.setup()
    const { container } = render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" onImported={onImported} onGoHome={vi.fn()} />)
    await waitFor(() => expect(h.reads).toHaveLength(1))
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    expect(await screen.findByText('Import failed')).toBeInTheDocument()
    expect(onImported).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Back to Home' })).toBeNull()
  })

  it('shows the linked, repeated, unchecked and unmatched counts and caps the rejected rows at five', async () => {
    h.api.bulkImportShippingBills.mockResolvedValue({
      ...IMPORTED, linked: 1, skippedDuplicates: 3, iecUnchecked: 2, invoiceNotFound: 1,
      rejected: Array.from({ length: 7 }, (_, i) => ({ row: i + 2, reason: `bad HS ${i}` })),
    })
    const { user, container } = await renderScreen([])
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    const box = await screen.findByText(/^2 new, 1 updated shipment/)
    expect(box).toHaveTextContent('1 invoice linked')
    expect(box).toHaveTextContent('3 repeated in the file')
    expect(box).toHaveTextContent('2 rows had no IEC to check.')
    expect(box).toHaveTextContent('1 row named an invoice that matched no issued commercial invoice (check the number and date).')
    expect(screen.getAllByRole('listitem')).toHaveLength(6)
    expect(screen.getByText('Row 2: bad HS 0')).toBeInTheDocument()
    expect(screen.getByText('Row 6: bad HS 4')).toBeInTheDocument()
    expect(screen.queryByText('Row 7: bad HS 5')).toBeNull()
    expect(screen.getByText('…and 2 more')).toBeInTheDocument()
  })

  it('names the missing columns in an error banner and imports nothing', async () => {
    const { user, container } = await renderScreen([])
    await user.upload(fileInput(container), csvFile('foo,bar\n1,2'))
    const text = await screen.findByText('Could not find column(s): Shipping Bill No, Date, HS Code, FOB Value. Download the template to see the expected headers.')
    expect(text.closest('[role="alert"]')).not.toBeNull()
    expect(h.api.bulkImportShippingBills).not.toHaveBeenCalled()
    expect(h.reads).toHaveLength(1)
    expect(screen.queryByText(/updated shipment/)).toBeNull()
  })

  it('treats a header-only file as missing its data rows (the sentence still says "column(s)")', async () => {
    const { user, container } = await renderScreen([])
    await user.upload(fileInput(container), csvFile('shipping_bill_no,sb_date,hs_code,fob_value'))
    expect(await screen.findByText('Could not find column(s): No data rows found. Download the template to see the expected headers.')).toBeInTheDocument()
    expect(h.api.bulkImportShippingBills).not.toHaveBeenCalled()
  })

  it('shows the import error\'s own message, or "Import failed" when it has none', async () => {
    h.api.bulkImportShippingBills.mockRejectedValueOnce(new Error('IEC does not match your profile'))
    const { user, container } = await renderScreen([])
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    expect(await screen.findByText('IEC does not match your profile')).toBeInTheDocument()
    expect(h.reads).toHaveLength(1)

    h.api.bulkImportShippingBills.mockRejectedValueOnce({})
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    expect(await screen.findByText('Import failed')).toBeInTheDocument()
    expect(screen.queryByText('IEC does not match your profile')).toBeNull()
  })

  it('says Importing… and disables the button while the import runs', async () => {
    let finish!: (v: unknown) => void
    h.api.bulkImportShippingBills.mockReturnValue(new Promise(r => { finish = r }))
    const { user, container } = await renderScreen([])
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    expect(await screen.findByRole('button', { name: 'Importing…' })).toBeDisabled()
    finish(IMPORTED)
    await waitFor(() => expect(importButton()).toBeEnabled())
    expect(screen.queryByRole('button', { name: 'Importing…' })).toBeNull()
  })

  it('imports nothing without a company and says to sign in', async () => {
    const { user, container } = await renderScreen([], null)
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    expect(await screen.findByText('Sign in and complete your company profile first.')).toBeInTheDocument()
    expect(h.api.bulkImportShippingBills).not.toHaveBeenCalled()
  })

  it('Download template hands the template CSV with its headers and two sample bills to the download', async () => {
    const { user } = await renderScreen([])
    await user.click(screen.getByRole('button', { name: 'Download template (CSV)' }))
    expect(h.api.downloadTextFile).toHaveBeenCalledTimes(1)
    const [name, text] = h.api.downloadTextFile.mock.calls[0]
    expect(name).toBe('shipping-bills-template.csv')
    expect(text).toMatch(/^shipping_bill_no,sb_date,hs_code,description,fob_value,currency,destination,buyer,iec,gstin,invoice_no,invoice_date\n/)
    expect(String(text).split('\n')).toHaveLength(3)
  })
})

// ── Claim register export ───────────────────────────────────────────────────

const registerButton = (n: number) => screen.getByRole('button', { name: new RegExp(`^Download claim register \\(CSV\\) · ${n}$`) })

describe('RoDTEP Recovery: claim register export', () => {
  it('writes only the filing-ready claims to a dated register with the company\'s details', async () => {
    const { user } = await renderScreen()
    await user.click(registerButton(3))
    expect(h.api.downloadTextFile).toHaveBeenCalledTimes(1)
    const [name, csv] = h.api.downloadTextFile.mock.calls[0] as [string, string]
    expect(name).toBe('rodtep-claim-register-2026-10-09.csv')
    expect(csv).toContain('# Exporter: Acme Exports Pvt Ltd | IEC: 0913045672')
    for (const sb of ['SB-1001', 'SB-1002', 'SB-1006']) expect(csv).toContain(sb)
    // Rejected, default-rate, after-window and credited claims are not filing-ready.
    for (const sb of ['SB-1003', 'SB-1004', 'SB-1005', 'SB-1007']) expect(csv).not.toContain(sb)
    expect(csv).toContain('# TOTAL_ENTITLEMENT_INR,43000')
  })

  it('is disabled with no filing-ready claim and downloads nothing', async () => {
    const { user } = await renderScreen([C, D, E])
    expect(registerButton(0)).toBeDisabled()
    await user.click(registerButton(0))
    expect(h.api.downloadTextFile).not.toHaveBeenCalled()
  })

  it('drops a claim from the register once it is filed', async () => {
    const { user } = await renderScreen()
    await user.click(screen.getByRole('button', { name: 'Mark SB SB-1001 as filed' }))
    await waitFor(() => expect(screen.queryByText(/SB-1001/)).toBeNull())
    await user.click(registerButton(2))
    const csv = h.api.downloadTextFile.mock.calls[0][1] as string
    expect(csv).not.toContain('SB-1001')
    expect(csv).toContain('# TOTAL_ENTITLEMENT_INR,23000')
  })
})

// ── DS-03: no date prints as YYYY-MM-DD ─────────────────────────────────────
// The page text is read node by node. NOT_COVERED_NOTE (fixed HR-9 wording) is the
// one recorded exception; isoDatesIn spares only that note's own text.

describe('RoDTEP Recovery: no date prints as YYYY-MM-DD (DS-03)', () => {
  it('at 1280px: header, totals, warnings and the ledger hold no ISO date', async () => {
    setViewport(1280)
    await renderScreen()
    expect(screen.getByRole('table', { name: 'RoDTEP claims' })).toBeInTheDocument()
    expect(screen.getByText(NOT_COVERED_NOTE)).toBeInTheDocument()
    expect(screen.getByText('file by ~1 Sep 2027 (est. from shipment date)')).toBeInTheDocument()
    expect(isoDatesIn(pageText())).toEqual([])
  })

  it('at 390px: the cards hold no ISO date', async () => {
    setViewport(390)
    await renderScreen()
    expect(screen.queryByRole('table')).toBeNull()
    expect(within(screen.getByRole('list', { name: 'RoDTEP claims' })).getAllByRole('article')).toHaveLength(6)
    expect(isoDatesIn(pageText())).toEqual([])
  })

  it('after an in-window calculation: the estimate holds no ISO date', async () => {
    setViewport(1280)
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen()
    await calculate(user)
    expect(await screen.findByRole('group', { name: 'RoDTEP estimate' })).toBeInTheDocument()
    expect(isoDatesIn(pageText())).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// 07-11 (PLAN-01, D-07): with billing on and nothing bought, the total and the
// calculator stay; the per-bill register, status controls and claim register CSV
// become one locked card. Import works either way.
// ---------------------------------------------------------------------------

describe('RoDTEP Recovery: locked until a purchase', () => {
  async function renderLocked(rows: unknown[] = FIXTURE, onBuyCredits = vi.fn()) {
    showRows(rows)
    const user = userEvent.setup()
    const view = render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" recoveryLocked onBuyCredits={onBuyCredits} />)
    await waitFor(() => expect(view.container.querySelector('[aria-busy="true"]')).toBeNull())
    return { user, onBuyCredits, ...view }
  }

  it('still shows the unclaimed total and the calculator', async () => {
    await renderLocked()
    expect(statCell('Unclaimed RoDTEP')).toHaveTextContent(`48,500`)
    expect(screen.getByRole('heading', { level: 2, name: 'RoDTEP Recovery Calculator' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Calculate entitlement' })).toBeInTheDocument()
  })

  it('replaces the bill-by-bill list, status buttons and the register download with one locked card', async () => {
    await renderLocked()
    expect(screen.queryByRole('table', { name: 'RoDTEP claims' })).toBeNull()
    expect(screen.queryByText('SB-1001')).toBeNull()
    expect(screen.queryByRole('button', { name: /Mark filed/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Download claim register/ })).toBeNull()
    expect(screen.getByRole('heading', { level: 3, name: 'Bill-by-bill register and claim register' })).toBeInTheDocument()
    expect(screen.getByText('Opens for good after your first credit purchase')).toBeInTheDocument()
  })

  it('Buy credits on the card calls onBuyCredits once', async () => {
    const { user, onBuyCredits } = await renderLocked()
    await user.click(screen.getByRole('button', { name: 'Buy credits' }))
    expect(onBuyCredits).toHaveBeenCalledTimes(1)
  })

  it('keeps the CSV import and the template download', async () => {
    await renderLocked()
    expect(screen.getByRole('button', { name: 'Import shipping bills (CSV)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download template (CSV)' })).toBeInTheDocument()
  })

  it('with no shipping bills it shows the empty state and no locked card', async () => {
    await renderLocked([])
    expect(screen.getByText('No shipping bills yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Buy credits' })).toBeNull()
  })

  it('unlocked (the default) shows the register as before', async () => {
    await renderScreen()
    expect(screen.getByRole('table', { name: 'RoDTEP claims' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Buy credits' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Download claim register (CSV) · 3' })).toBeInTheDocument()
  })
})
