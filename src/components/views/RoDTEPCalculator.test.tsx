// Characterization of RoDTEP Recovery as it behaves today, written before the
// screen moves onto the design system (02.2-08). It drives the real screen with
// only the network edges mocked (the database client, the network functions of
// @/lib/api, the report window). The claim helpers (@/lib/rodtep-claims,
// @/lib/rodtep) and the CSV parsing and register builder run for real, and the
// clock is fixed, so every rupee figure and deadline below is deterministic.
//
// Selectors here are the current screen's text and roles. 02.2-08 rewrites
// them RED-first; the assertions on money and on what each write is given must
// survive that rewrite unchanged.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

function showRows(rows: unknown[]) { h.shipments = { data: rows, error: null } }

async function renderScreen(rows: unknown[] = FIXTURE, companyId: string | null = 'co-1') {
  showRows(rows)
  const user = userEvent.setup()
  const view = render(<RoDTEPCalculator companyProfile={profile} companyId={companyId} />)
  if (companyId) await screen.findByText('Unclaimed RoDTEP across your export history')
  return { user, ...view }
}

// The row of a shipping bill: the card around the line that holds its "SB-…"
// text and its Filed button (the rejection note and note input sit in the card,
// under that line).
function rowOf(sb: string): HTMLElement {
  let el: HTMLElement | null = screen.getByText(new RegExp(sb))
  while (el && !within(el).queryByRole('button', { name: 'Filed' })) el = el.parentElement
  if (!el?.parentElement) throw new Error(`no row for ${sb}`)
  return el.parentElement
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(TODAY))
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
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('RoDTEP Recovery: the claim summary', () => {
  it('shows the loading sentence and no figure while the shipments read is in flight', async () => {
    let release!: () => void
    h.hold = new Promise<void>(r => { release = r })
    showRows(FIXTURE)
    render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" />)
    expect(await screen.findByText('Auditing your shipping bills against Appendix 4R…')).toBeInTheDocument()
    expect(screen.queryByText('Unclaimed RoDTEP across your export history')).toBeNull()
    expect(screen.queryByText('₹48,500')).toBeNull()
    expect(screen.queryByText(/filing-ready/)).toBeNull()
    release()
    expect(await screen.findByText('₹48,500')).toBeInTheDocument()
    expect(screen.queryByText('Auditing your shipping bills against Appendix 4R…')).toBeNull()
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

  it('totals the open claims, the filing-ready ones and what was credited', async () => {
    await renderScreen()
    expect(screen.getByText('₹48,500')).toBeInTheDocument()
    expect(screen.getByText('across 6 shipping bills')).toBeInTheDocument()
    expect(screen.getByText('₹43,000')).toBeInTheDocument()
    expect(screen.getByText(/filing-ready \(3\)/)).toBeInTheDocument()
    expect(screen.getByText('₹10,000')).toBeInTheDocument()
    expect(screen.getByText(/credited to date/)).toBeInTheDocument()
    // The two claim states that are not filing-ready say why.
    expect(screen.getByText(/not in schedule — manual check/)).toBeInTheDocument()
    expect(screen.getByText(/dated after the scheme window — not filing-ready/)).toBeInTheDocument()
    expect(screen.getByText('1 rejected — needs escalation, not filing-ready')).toBeInTheDocument()
    expect(screen.getByText('1 estimated filing date within 90 days')).toBeInTheDocument()
  })

  it('agrees with the claim helpers for the same rows', async () => {
    const { buildClaimRows, summariseClaims } = await import('@/lib/rodtep-claims')
    const s = summariseClaims(buildClaimRows(FIXTURE, new Map()))
    expect(s.totalOpenInr).toBe(48_500)
    expect(s.open).toHaveLength(6)
    expect(s.totalFilingReadyInr).toBe(43_000)
    expect(s.filingReady).toHaveLength(3)
  })

  it('leaves a shipment with no shipping bill out of every count', async () => {
    await renderScreen()
    expect(screen.queryByText('No bill yet')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Filed' })).toHaveLength(6)
  })

  it('shows today\'s sentence for a failed read, never the empty-history sentence, and offers no Retry', async () => {
    h.shipments = { data: null, error: { message: 'permission denied' } }
    render(<RoDTEPCalculator companyProfile={profile} companyId="co-1" />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not load your shipping bills. Reload the page to try again.')
    expect(screen.queryByText(/No shipping bills on file yet/)).toBeNull()
    expect(screen.queryByText('Unclaimed RoDTEP across your export history')).toBeNull()
    // Known gap for 02.2-08: the only way out of a failed load is to reload the page.
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull()
  })

  it('keeps the rows when only the line-figures read fails', async () => {
    h.api.fetchShipmentLineFigures.mockRejectedValue(new Error('down'))
    await renderScreen()
    expect(screen.getByText('₹48,500')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the empty-history sentence when there are no shipping bills', async () => {
    await renderScreen([])
    expect(screen.getByText(/^No shipping bills on file yet\./)).toBeInTheDocument()
    // The open total and the filing-ready one both read ₹0.
    expect(screen.getAllByText('₹0')).toHaveLength(2)
    expect(screen.getByText('across 0 shipping bills')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Download claim register \(CSV\)/ })).toBeDisabled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the sign-in sentence and reads nothing when there is no company', async () => {
    render(<RoDTEPCalculator companyProfile={profile} companyId={null} />)
    expect(await screen.findByText('Sign in and complete your company profile to see your shipping bills.')).toBeInTheDocument()
    expect(screen.queryByText(/^No shipping bills on file yet\./)).toBeNull()
    expect(h.reads).toHaveLength(0)
    expect(h.api.backfillRodtepRates).not.toHaveBeenCalled()
  })

  it('says how many shipments the backfill fixed, and still loads when the backfill fails', async () => {
    h.api.backfillRodtepRates.mockResolvedValue(3)
    await renderScreen()
    expect(screen.getByText('3 shipments had no cached rate — fixed on load')).toBeInTheDocument()
  })

  it('still loads the rows when the backfill throws', async () => {
    h.api.backfillRodtepRates.mockRejectedValue(new Error('edge down'))
    await renderScreen()
    expect(screen.getByText('₹48,500')).toBeInTheDocument()
    expect(screen.queryByText(/had no cached rate/)).toBeNull()
  })
})

describe('RoDTEP Recovery: the claim rows', () => {
  it('lists every open claim with its bill, HS code, rate, badge, entitlement and deadline', async () => {
    await renderScreen()
    const a = within(rowOf('SB-1001'))
    expect(a.getByText('Steel coils')).toBeInTheDocument()
    expect(a.getByText('· HS 72081000')).toBeInTheDocument()
    expect(a.getByText('· 2%')).toBeInTheDocument()
    expect(a.getByText('Exact match')).toBeInTheDocument()
    expect(a.getByText('₹20,000')).toBeInTheDocument()
    expect(a.getByText('file by ~2027-09-01 (est. from shipment date)')).toBeInTheDocument()

    expect(within(rowOf('SB-1002')).getByText('file by ~2026-12-01 (est. from shipment date)')).toBeInTheDocument()
    expect(within(rowOf('SB-1003')).getByText('Estimated')).toBeInTheDocument()
    expect(within(rowOf('SB-1004')).getByText('Not in schedule')).toBeInTheDocument()
    expect(within(rowOf('SB-1006')).getByText('est. date passed (~2026-06-01, from shipment date)')).toBeInTheDocument()
  })

  it('says a claim after the scheme window is not covered', async () => {
    await renderScreen()
    expect(within(rowOf('SB-1005')).getByText('Not covered: no notified rate after 2026-12-31 (DGFT may extend the scheme)')).toBeInTheDocument()
  })

  it('shows a rejected claim\'s note on its row', async () => {
    await renderScreen()
    expect(within(rowOf('SB-1003')).getByText('Rejection: HS mismatch on SB')).toBeInTheDocument()
  })

  it('does not list a credited claim among the open ones', async () => {
    await renderScreen()
    expect(screen.queryByText('Credited goods')).toBeNull()
    expect(screen.queryByText(/SB-1007/)).toBeNull()
  })

  it('shows 12 rows, reveals the rest with Show all and hides them with Show fewer', async () => {
    const many = Array.from({ length: 14 }, (_, i) => row({
      id: `m-${i}`, name: `Bulk ${i}`, shipping_bill_no: `SB-90${String(i).padStart(2, '0')}`, date: '2026-09-01',
    }))
    const { user } = await renderScreen(many)
    expect(screen.getAllByRole('button', { name: 'Filed' })).toHaveLength(12)
    expect(screen.queryByText(/SB-9013/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Show all 14' }))
    expect(screen.getAllByRole('button', { name: 'Filed' })).toHaveLength(14)
    expect(screen.getByText(/SB-9013/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show fewer' }))
    expect(screen.getAllByRole('button', { name: 'Filed' })).toHaveLength(12)
    expect(screen.queryByText(/SB-9013/)).toBeNull()
  })

  it('offers no Show all at 12 rows or fewer', async () => {
    await renderScreen()
    expect(screen.queryByRole('button', { name: /show all/i })).toBeNull()
  })
})

describe('RoDTEP Recovery: status writes', () => {
  it('Credited writes (shipment id, credited, undefined), moves the claim out of the open total and into credited', async () => {
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Credited' }))
    await waitFor(() => expect(screen.queryByText(/SB-1001/)).toBeNull())
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1)
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'credited', undefined)
    expect(h.api.checkHSMismatch).not.toHaveBeenCalled()
    expect(screen.getByText('₹28,500')).toBeInTheDocument()
    expect(screen.getByText('across 5 shipping bills')).toBeInTheDocument()
    expect(screen.getByText('₹30,000')).toBeInTheDocument()
    expect(screen.getByText(/credited to date/)).toBeInTheDocument()
  })

  it('Rejected opens a note input, and Save writes (shipment id, rejected, the note) and keeps the claim open', async () => {
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Rejected' }))
    expect(h.api.updateRodtepClaimStatus).not.toHaveBeenCalled()
    const note = screen.getByPlaceholderText(/ICEGATE rejection reason/)
    expect(note).toHaveValue('')
    await user.type(note, 'Query raised on ICEGATE')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByPlaceholderText(/ICEGATE rejection reason/)).toBeNull())
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1)
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'rejected', 'Query raised on ICEGATE')
    expect(within(rowOf('SB-1001')).getByText('Rejection: Query raised on ICEGATE')).toBeInTheDocument()
    // Still money not yet received: the open total is unchanged, the filing-ready one is not.
    expect(screen.getByText('₹48,500')).toBeInTheDocument()
    expect(screen.getByText('2 rejected — needs escalation, not filing-ready')).toBeInTheDocument()
    expect(screen.getByText('₹23,000')).toBeInTheDocument()
  })

  it('Rejected on an already rejected claim opens the note input with the saved note', async () => {
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1003')).getByRole('button', { name: 'Rejected' }))
    expect(screen.getByPlaceholderText(/ICEGATE rejection reason/)).toHaveValue('HS mismatch on SB')
    await user.click(within(rowOf('SB-1003')).getByRole('button', { name: 'Rejected' }))
    expect(screen.queryByPlaceholderText(/ICEGATE rejection reason/)).toBeNull()
    expect(h.api.updateRodtepClaimStatus).not.toHaveBeenCalled()
  })

  it('Filed with no mismatch asks nothing and writes (shipment id, filed, undefined)', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Filed' }))
    await waitFor(() => expect(screen.queryByText(/SB-1001/)).toBeNull())
    expect(h.api.checkHSMismatch).toHaveBeenCalledWith({ hsCode: '72081000', productDescription: 'Steel coils' })
    expect(confirm).not.toHaveBeenCalled()
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1)
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'filed', undefined)
    expect(screen.getByText('₹28,500')).toBeInTheDocument()
  })

  it('Filed with a mismatch asks first, in a message ending "File anyway?"', async () => {
    h.api.checkHSMismatch.mockResolvedValue(MISMATCH)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Filed' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    const message = String(confirm.mock.calls[0][0])
    expect(message).toMatch(/File anyway\?$/)
    expect(message).toContain('72081000 — "Steel coils"')
    expect(message).toContain('The description reads as cotton fabric, not steel.')
    expect(message).toContain('Suggested: 52081100')
  })

  it('declining the mismatch confirmation writes nothing and leaves the claim open and its buttons usable', async () => {
    h.api.checkHSMismatch.mockResolvedValue(MISMATCH)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Filed' }))
    await waitFor(() => expect(confirm).toHaveBeenCalled())
    expect(h.api.updateRodtepClaimStatus).not.toHaveBeenCalled()
    const a = within(rowOf('SB-1001'))
    await waitFor(() => expect(a.getByRole('button', { name: 'Filed' })).toBeEnabled())
    expect(screen.getByText('₹48,500')).toBeInTheDocument()
  })

  it('accepting the mismatch confirmation writes (shipment id, filed, undefined)', async () => {
    h.api.checkHSMismatch.mockResolvedValue(MISMATCH)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Filed' }))
    await waitFor(() => expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1))
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'filed', undefined)
    await waitFor(() => expect(screen.queryByText(/SB-1001/)).toBeNull())
  })

  it('a mismatch the checker rates clear does not ask', async () => {
    h.api.checkHSMismatch.mockResolvedValue({ ...MISMATCH, risk: 'clear' })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Filed' }))
    await waitFor(() => expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'filed', undefined))
    expect(confirm).not.toHaveBeenCalled()
  })

  it('Filed when the checker rejects writes without asking', async () => {
    h.api.checkHSMismatch.mockRejectedValue(new Error('checker unavailable'))
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Filed' }))
    await waitFor(() => expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledTimes(1))
    expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-a', 'filed', undefined)
    expect(confirm).not.toHaveBeenCalled()
  })

  it('Filed on a claim with no goods name skips the check and writes', async () => {
    const nameless = row({ id: 's-n', name: '', shipping_bill_no: 'SB-3001', date: '2026-09-01' })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { user } = await renderScreen([nameless])
    await user.click(within(rowOf('SB-3001')).getByRole('button', { name: 'Filed' }))
    await waitFor(() => expect(h.api.updateRodtepClaimStatus).toHaveBeenCalledWith('s-n', 'filed', undefined))
    expect(h.api.checkHSMismatch).not.toHaveBeenCalled()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('disables the claim\'s buttons while the mismatch check is in flight', async () => {
    let finish!: (v: unknown) => void
    h.api.checkHSMismatch.mockReturnValue(new Promise(r => { finish = r }))
    const { user } = await renderScreen()
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Filed' }))
    const a = within(rowOf('SB-1001'))
    await waitFor(() => expect(a.getByRole('button', { name: 'Filed' })).toBeDisabled())
    expect(a.getByRole('button', { name: 'Credited' })).toBeDisabled()
    expect(a.getByRole('button', { name: 'Rejected' })).toBeDisabled()
    expect(within(rowOf('SB-1002')).getByRole('button', { name: 'Filed' })).toBeEnabled()
    finish(CLEAR)
    await waitFor(() => expect(screen.queryByText(/SB-1001/)).toBeNull())
  })
})

// ── Single-shipment calculator ──────────────────────────────────────────────

const RATE = { rate: 2.5, matchType: 'exact', matchedHs: '72081000', validFrom: null, validUntil: null }

async function calculate(user: ReturnType<typeof userEvent.setup>, hs = '72081000') {
  await user.type(screen.getByPlaceholderText('e.g. 72081000'), hs)
  await user.click(screen.getByRole('button', { name: 'Calculate Entitlement' }))
}

describe('RoDTEP Recovery: the single-shipment calculator', () => {
  it('asks for at least a 4-digit HS code and does not look a rate up', async () => {
    const { user } = await renderScreen([])
    await calculate(user, '12')
    expect(screen.getByText('Enter at least a 4-digit HS code')).toBeInTheDocument()
    expect(h.api.fetchRodtepRateDetailed).not.toHaveBeenCalled()
    expect(screen.queryByText('Estimated Entitlement')).toBeNull()
  })

  it('asks for an export value above zero and does not look a rate up', async () => {
    const { user } = await renderScreen([])
    await user.clear(screen.getByDisplayValue('1000000'))
    await calculate(user)
    expect(screen.getByText('Enter a valid export value')).toBeInTheDocument()
    expect(h.api.fetchRodtepRateDetailed).not.toHaveBeenCalled()
  })

  it('looks the HS code up and shows the rounded export value times the rate', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByText('Estimated Entitlement')).toBeInTheDocument()
    expect(h.api.fetchRodtepRateDetailed).toHaveBeenCalledTimes(1)
    expect(h.api.fetchRodtepRateDetailed).toHaveBeenCalledWith('72081000')
    expect(screen.getByText('₹25,000')).toBeInTheDocument()
    expect(screen.getByText('2.5%')).toBeInTheDocument()
    expect(screen.getByText('Exact match')).toBeInTheDocument()
    expect(screen.getByText('Unclaimed RoDTEP on ₹10.00 L export value')).toBeInTheDocument()
    expect(screen.getByText('RoDTEP rate · Appendix 4R · row 72081000')).toBeInTheDocument()
    expect(screen.getByText(/Calculation: ₹10\.00 L × 2\.5% = ₹25,000\./)).toBeInTheDocument()
  })

  it('rounds a fractional entitlement to the rupee', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue({ ...RATE, rate: 1.7 })
    const { user } = await renderScreen([])
    await user.clear(screen.getByDisplayValue('1000000'))
    await user.type(screen.getByRole('spinbutton'), '123457')
    await calculate(user)
    // 123457 x 1.7% = 2098.769
    expect(await screen.findByText('₹2,099')).toBeInTheDocument()
  })

  it.each([
    ['₹5L', '₹5.00 L', '₹12,500'],
    ['₹10L', '₹10.00 L', '₹25,000'],
    ['₹50L', '₹50.00 L', '₹1.25 L'],
    ['₹1Cr', '₹1.00 Cr', '₹2.50 L'],
  ])('the %s preset sets the value used by the next calculation', async (preset, shown, entitlement) => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await user.click(screen.getByRole('button', { name: preset }))
    await calculate(user)
    expect(await screen.findByText(`Unclaimed RoDTEP on ${shown} export value`)).toBeInTheDocument()
    expect(screen.getByText(entitlement)).toBeInTheDocument()
  })

  it('clears a shown result when the value, a preset or the HS code changes', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await calculate(user)
    await screen.findByText('Estimated Entitlement')
    await user.click(screen.getByRole('button', { name: '₹5L' }))
    expect(screen.queryByText('Estimated Entitlement')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Calculate Entitlement' }))
    await screen.findByText('Estimated Entitlement')
    await user.type(screen.getByPlaceholderText('e.g. 72081000'), '0')
    expect(screen.queryByText('Estimated Entitlement')).toBeNull()
  })

  it('shows the connection error when the rate lookup rejects, and leaves the button usable', async () => {
    h.api.fetchRodtepRateDetailed.mockRejectedValue(new Error('network'))
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByText('Could not fetch RoDTEP rate. Check your connection.')).toBeInTheDocument()
    expect(screen.queryByText('Estimated Entitlement')).toBeNull()
    expect(screen.getByRole('button', { name: 'Calculate Entitlement' })).toBeEnabled()
  })

  it('disables the button and says so while the rate is being fetched', async () => {
    let finish!: (v: unknown) => void
    h.api.fetchRodtepRateDetailed.mockReturnValue(new Promise(r => { finish = r }))
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByRole('button', { name: 'Fetching rate…' })).toBeDisabled()
    finish(RATE)
    expect(await screen.findByText('Estimated Entitlement')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Calculate Entitlement' })).toBeEnabled()
  })

  it('names the Notification 60 half-rate window for chapter 25 and above only', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await user.type(screen.getByPlaceholderText('e.g. 72081000'), '72081000')
    expect(screen.getByText(/^Chapter 72: half this rate for let-export dates 23 Feb/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Calculate Entitlement' }))
    const how = await screen.findByText(/Calculation:/)
    expect(how).toHaveTextContent('Notification 60/2025-26: Ch 25+ exports')

    await user.clear(screen.getByPlaceholderText('e.g. 72081000'))
    await user.type(screen.getByPlaceholderText('e.g. 72081000'), '10063020')
    expect(screen.queryByText(/half this rate/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Calculate Entitlement' }))
    expect(await screen.findByText(/Calculation:/)).not.toHaveTextContent('Notification 60/2025-26')
  })

  it('shows a NIL line as not eligible: no calculation, a zero entitlement', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue({ ...RATE, rate: 0 })
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByText('NIL (not eligible)')).toBeInTheDocument()
    expect(screen.getByText('Unclaimed RoDTEP on ₹10.00 L export value').previousElementSibling).toHaveTextContent('₹0')
    expect(screen.getByText('NIL')).toBeInTheDocument()
    expect(screen.getByText(/printed NIL in Appendix 4R: listed, not eligible for RoDTEP\./)).toBeInTheDocument()
    expect(screen.queryByText(/Calculation:/)).toBeNull()
  })

  it('Download Report hands the HS code, export value, rate, company and match to generateRoDTEPReport', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await calculate(user)
    await user.click(await screen.findByRole('button', { name: 'Download Report' }))
    expect(h.generateRoDTEPReport).toHaveBeenCalledTimes(1)
    expect(h.generateRoDTEPReport).toHaveBeenCalledWith('72081000', 1_000_000, 2.5, 'Acme Exports Pvt Ltd', 'exact', '72081000', undefined)
  })

  it('Download Report for a NIL line adds the rate text and the reason', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue({ ...RATE, rate: 0 })
    const { user } = await renderScreen([])
    await calculate(user)
    await user.click(await screen.findByRole('button', { name: 'Download Report' }))
    expect(h.generateRoDTEPReport).toHaveBeenCalledWith('72081000', 1_000_000, 0, 'Acme Exports Pvt Ltd', 'exact', '72081000', {
      rateText: 'NIL',
      reason: 'Tariff item 72081000 is printed NIL in Appendix 4R: listed, not eligible for RoDTEP.',
    })
  })

  it('Reset clears the result, the HS code and the value', async () => {
    h.api.fetchRodtepRateDetailed.mockResolvedValue(RATE)
    const { user } = await renderScreen([])
    await user.click(screen.getByRole('button', { name: '₹5L' }))
    await calculate(user)
    await screen.findByText('Estimated Entitlement')
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.queryByText('Estimated Entitlement')).toBeNull()
    expect(screen.getByPlaceholderText('e.g. 72081000')).toHaveValue('')
    expect(screen.getByRole('spinbutton')).toHaveValue(1_000_000)
  })

  it('known gap: "today" for a rate window is the UTC day, so just after midnight IST it is still yesterday', async () => {
    // 01:30 IST on 10 Oct is 20:00 UTC on 9 Oct. A row valid until 9 Oct is still
    // quoted at that hour; by the IST calendar it has already left the schedule.
    vi.setSystemTime(new Date('2026-10-09T20:00:00Z'))
    h.api.fetchRodtepRateDetailed.mockResolvedValue({ ...RATE, validUntil: '2026-10-09' })
    const { user } = await renderScreen([])
    await calculate(user)
    expect(await screen.findByText('₹25,000')).toBeInTheDocument()
    expect(screen.queryByText(/left Appendix 4R/)).toBeNull()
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

describe('RoDTEP Recovery: shipping-bill CSV import', () => {
  it('Import shipping bills opens the file picker', async () => {
    const { user, container } = await renderScreen([])
    const click = vi.spyOn(fileInput(container), 'click')
    await user.click(screen.getByRole('button', { name: 'Import shipping bills (CSV)' }))
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('imports the file\'s bills for the company, shows the counts and reloads the claims', async () => {
    h.api.bulkImportShippingBills.mockResolvedValue(IMPORTED)
    const { user, container } = await renderScreen([])
    expect(h.reads).toHaveLength(1)
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    expect(await screen.findByText('2 new')).toBeInTheDocument()
    expect(h.api.bulkImportShippingBills).toHaveBeenCalledTimes(1)
    const [bills, companyId] = h.api.bulkImportShippingBills.mock.calls[0]
    expect(companyId).toBe('co-1')
    expect(bills).toEqual([
      expect.objectContaining({ shippingBillNo: '1234567', date: '2026-03-15', hsCode: '72081000', fobValue: 45000, currency: 'USD' }),
      expect.objectContaining({ shippingBillNo: '1234890', date: '2026-04-02', hsCode: '61091000', fobValue: 12000, currency: 'EUR' }),
    ])
    expect(screen.getByText('1 updated')).toBeInTheDocument()
    expect(screen.getByText('₹48,000')).toBeInTheDocument()
    expect(screen.getByText(/2 exact \/ 1 estimated \/ 0 not in schedule/)).toBeInTheDocument()
    expect(h.reads).toHaveLength(2)
  })

  it('shows the linked, repeated, unchecked and unmatched counts and caps the rejected rows at five', async () => {
    h.api.bulkImportShippingBills.mockResolvedValue({
      ...IMPORTED, linked: 1, skippedDuplicates: 3, iecUnchecked: 2, invoiceNotFound: 1,
      rejected: Array.from({ length: 7 }, (_, i) => ({ row: i + 2, reason: `bad HS ${i}` })),
    })
    const { user, container } = await renderScreen([])
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    const box = (await screen.findByText('2 new')).parentElement as HTMLElement
    expect(box).toHaveTextContent('1 invoice linked')
    expect(box).toHaveTextContent('3 repeated in the file')
    expect(box).toHaveTextContent('2 rows had no IEC to check.')
    expect(box).toHaveTextContent('1 row named an invoice that matched no issued commercial invoice (check the number and date).')
    expect(within(box).getAllByRole('listitem')).toHaveLength(6)
    expect(within(box).getByText('Row 2: bad HS 0')).toBeInTheDocument()
    expect(within(box).getByText('Row 6: bad HS 4')).toBeInTheDocument()
    expect(within(box).queryByText('Row 7: bad HS 5')).toBeNull()
    expect(within(box).getByText('…and 2 more')).toBeInTheDocument()
  })

  it('names the missing columns and imports nothing', async () => {
    const { user, container } = await renderScreen([])
    await user.upload(fileInput(container), csvFile('foo,bar\n1,2'))
    expect(await screen.findByText('Could not find column(s): Shipping Bill No, Date, HS Code, FOB Value. Download the template to see the expected headers.')).toBeInTheDocument()
    expect(h.api.bulkImportShippingBills).not.toHaveBeenCalled()
    expect(h.reads).toHaveLength(1)
    expect(screen.queryByText('2 new')).toBeNull()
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
    expect(await screen.findByRole('button', { name: 'Import shipping bills (CSV)' })).toBeEnabled()
  })

  it('imports nothing without a company and says to sign in', async () => {
    const { user, container } = await renderScreen([], null)
    await user.upload(fileInput(container), csvFile(BILLS_CSV))
    expect(await screen.findByText('Sign in and complete your company profile first.')).toBeInTheDocument()
    expect(h.api.bulkImportShippingBills).not.toHaveBeenCalled()
  })

  it('Template downloads the template CSV with its headers and two sample bills', async () => {
    const { user } = await renderScreen([])
    await user.click(screen.getByRole('button', { name: 'Template' }))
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
    await user.click(within(rowOf('SB-1001')).getByRole('button', { name: 'Filed' }))
    await waitFor(() => expect(screen.queryByText(/SB-1001/)).toBeNull())
    await user.click(registerButton(2))
    const csv = h.api.downloadTextFile.mock.calls[0][1] as string
    expect(csv).not.toContain('SB-1001')
    expect(csv).toContain('# TOTAL_ENTITLEMENT_INR,23000')
  })

  it('known gap: the register\'s file name uses the UTC day, so just after midnight IST it is yesterday\'s', async () => {
    vi.setSystemTime(new Date('2026-10-09T20:00:00Z'))   // 01:30 IST on 10 Oct
    const { user } = await renderScreen()
    await user.click(registerButton(3))
    expect(h.api.downloadTextFile.mock.calls[0][0]).toBe('rodtep-claim-register-2026-10-09.csv')
  })
})
