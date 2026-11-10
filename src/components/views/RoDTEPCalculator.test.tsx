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
