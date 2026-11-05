// The BRC/FIRC screen counts the realisation deadline from the linked
// shipment's date, says where that date came from, and never says "overdue"
// for an export in the unsettled 14 Nov 2025 – 4 Jun 2026 window until the
// AD bank has confirmed the due date. It runs on the ds view; the 9 or 12 month
// period follows the invoice currency (owner decision cr01-a, 2026-11-05) and
// every deadline is measured from the user's own calendar day (WR-02).
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const { results, writes } = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
  writes: [] as { key: string; payload: Record<string, unknown> }[],
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    let key = table
    let returning = false
    const b: Record<string, unknown> = {}
    for (const m of ['in', 'not', 'order', 'limit', 'single', 'eq']) b[m] = () => b
    b.select = () => { if (key !== table) returning = true; return b }
    for (const op of ['insert', 'update', 'delete']) {
      b[op] = (payload?: Record<string, unknown>) => {
        key = `${table}:${op}`
        writes.push({ key, payload: payload ?? {} })
        return b
      }
    }
    const fallback = () => ({ data: key === table ? [] : returning ? [{ id: 'x' }] : null, error: null })
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      Promise.resolve(results[key] ?? fallback()).then(ok, fail)
    return b
  }
  return { supabase: { from: (table: string) => builder(table) } }
})

import { REALISATION_NOTE, RESTRICTED_NOTE } from '@/components/ds/brc-view-model'
import { BRCFIRCTracker } from './BRCFIRCTracker'

const ok = (rows: unknown[]) => ({ data: rows, error: null })

const shipment = (id: string, date: string, date_source: 'shipping_bill' | 'entered') => ({
  id, name: `Shipment ${id}`, date, date_source, shipping_bill_no: date_source === 'shipping_bill' ? `SB-${id}` : null,
  hs_code: '72081000', shipment_value: 5000, value_currency: 'USD',
})

const record = (over: Record<string, unknown>) => ({
  id: 'r1', shipment_id: null, document_type: 'brc', document_no: null, invoice_no: 'INV-1',
  invoice_date: '2026-07-01', invoice_amount: 5000, invoice_currency: 'USD', realized_amount: null,
  realized_currency: 'INR', realization_date: null, bank_name: null, ad_code: null, status: 'pending',
  notes: null, ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-07-01',
  ...over,
})

const ADD = 'Add BRC / FIRC record'
const realiseByCell = (invoiceNo: string) => {
  const row = screen.getByText(invoiceNo).closest('tr')!
  const col = within(screen.getByRole('table')).getAllByRole('columnheader').findIndex(h => h.textContent === 'Realise by')
  return within(row).getAllByRole('cell')[col]
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-09T09:00:00Z'))
  for (const k of Object.keys(results)) delete results[k]
  writes.length = 0
})
afterEach(() => vi.useRealTimers())

describe('BRC/FIRC realisation deadline', () => {
  it('asks to confirm with the AD bank, never "overdue", in the unsettled window', async () => {
    results.shipments = ok([shipment('s1', '2025-12-01', 'shipping_bill')])
    results.brc_firc_records = ok([record({ shipment_id: 's1', invoice_date: '2025-11-20' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText('Confirm with your AD bank')).toBeInTheDocument()
    expect(screen.getByText(/from shipping bill/)).toBeInTheDocument()
    expect(screen.getByText(/2026 or .*2027/)).toBeInTheDocument() // both dates shown
    expect(screen.queryByText(/^Overdue ·/)).not.toBeInTheDocument()
    expect(screen.getByText(/1 to confirm with your AD bank/)).toBeInTheDocument()
  })

  it('an AD-confirmed date replaces the label and the normal statuses apply', async () => {
    results.shipments = ok([shipment('s1', '2025-12-01', 'shipping_bill')])
    results.brc_firc_records = ok([record({ shipment_id: 's1', ad_confirmed_due_date: '2026-09-01' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText('Overdue · 38 days')).toBeInTheDocument()
    expect(screen.getByText(/confirmed by AD bank/)).toBeInTheDocument()
    expect(screen.queryByText('Confirm with your AD bank')).not.toBeInTheDocument()
  })

  it('an AD bank extension date moves the due date and says so', async () => {
    results.shipments = ok([shipment('s1', '2026-01-10', 'shipping_bill')])
    results.brc_firc_records = ok([record({ shipment_id: 's1', invoice_date: '2026-01-05', ad_extended_due_date: '2027-06-30' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText(/extended by AD bank/)
    expect(realiseByCell('INV-1')).toHaveTextContent('30 Jun 2027')
  })

  it('labels a typed ship date', async () => {
    results.shipments = ok([shipment('s2', '2026-10-05', 'entered')])
    results.brc_firc_records = ok([record({ shipment_id: 's2', invoice_date: '2026-09-20' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText(/from your entered ship date/)).toBeInTheDocument()
  })

  it('estimates from the invoice date when no shipment is linked', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2026-07-01' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText(/estimated from invoice date/)).toBeInTheDocument()
  })

  it('saves both AD bank dates', async () => {
    const user = userEvent.setup()
    render(<BRCFIRCTracker companyId="co-1" />)
    await user.click((await screen.findAllByRole('button', { name: ADD }))[0])
    await user.type(screen.getByLabelText('Invoice date'), '01/07/2026')
    await user.type(screen.getByLabelText('Invoice amount'), '100')
    fireEvent.change(screen.getByLabelText('AD bank extension: new due date'), { target: { value: '2027-06-30' } })
    fireEvent.change(screen.getByLabelText('Due date confirmed by AD bank'), { target: { value: '2027-07-31' } })
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    await waitFor(() => expect(writes.find(w => w.key === 'brc_firc_records:insert')).toBeDefined())
    expect(writes.find(w => w.key === 'brc_firc_records:insert')!.payload).toMatchObject({
      company_id: 'co-1', ad_extended_due_date: '2027-06-30', ad_confirmed_due_date: '2027-07-31',
    })
  })
})

// CR-01, owner decision cr01-a (2026-11-05): the invoice currency alone decides
// the period. Every saved row carries realized_currency 'INR', which the old
// tracker read as "settled in rupees" and so gave every USD or EUR invoice
// dated on or after 1 Oct 2026 twelve months instead of nine.
describe('BRC/FIRC realisation period follows the invoice currency (CR-01)', () => {
  it('gives a USD invoice dated 8 Oct 2026 nine months, due 8 Jul 2027', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2026-10-08', invoice_currency: 'USD' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText(/estimated from invoice date/)
    expect(realiseByCell('INV-1')).toHaveTextContent('8 Jul 2027')
    expect(realiseByCell('INV-1')).not.toHaveTextContent('8 Oct 2027')
  })

  it('gives a EUR invoice dated 8 Oct 2026 nine months too', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2026-10-08', invoice_currency: 'EUR' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText(/estimated from invoice date/)
    expect(realiseByCell('INV-1')).toHaveTextContent('8 Jul 2027')
  })

  it('keeps twelve months when the invoice itself is in rupees, due 8 Oct 2027', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2026-10-08', invoice_currency: 'INR' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText(/estimated from invoice date/)
    expect(realiseByCell('INV-1')).toHaveTextContent('8 Oct 2027')
  })

  it('leaves an earlier invoice on the period in force when it was shipped', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2026-09-08', invoice_currency: 'USD' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText(/estimated from invoice date/)
    // 5 Jun to 30 Sep 2026 is nine months whatever the currency: 8 Sep -> 8 Jun.
    expect(realiseByCell('INV-1')).toHaveTextContent('8 Jun 2027')
  })
})

// WR-02: "today" is the user's calendar day. At 01:30 in India on 10 Oct the
// UTC day is still 9 Oct, which made the old tracker count one day too few.
describe('BRC/FIRC deadlines are measured from the local calendar day (WR-02)', () => {
  const original = process.env.TZ
  beforeAll(() => { process.env.TZ = 'Asia/Kolkata' })
  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })

  it('reads "Due today" at 01:30 IST on the due date, not "1 day left"', async () => {
    vi.setSystemTime(new Date(2026, 9, 10, 1, 30))
    results.brc_firc_records = ok([record({ ad_confirmed_due_date: '2026-10-10' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText('Due today')).toBeInTheDocument()
    expect(screen.queryByText('1 day left')).not.toBeInTheDocument()
  })

  it('counts a deadline that passed yesterday (local) as overdue by one day', async () => {
    vi.setSystemTime(new Date(2026, 9, 10, 1, 30))
    results.brc_firc_records = ok([record({ ad_confirmed_due_date: '2026-10-09' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText('Overdue · 1 day')).toBeInTheDocument()
  })
})

// FIX-12: at a 930px window the table area is only about 594px, so the
// "Realise by" column must stay narrow. jsdom cannot measure layout; this pins
// the things that make it narrow: a small minimum width, the two-date text
// allowed to wrap at "or", and each date kept whole. The view's own tests cover
// the rest of the ledger fit.
describe('BRC/FIRC Realise by column is narrow enough for a 930px window', () => {
  it('lets two candidate dates wrap at "or" without splitting a date', async () => {
    results.shipments = ok([shipment('s1', '2025-12-01', 'shipping_bill')])
    results.brc_firc_records = ok([record({ shipment_id: 's1', invoice_date: '2025-11-20' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    const when = await screen.findByText(/2026 or .*2027/)
    // Each date is joined with non-breaking spaces, so only the " or " can break.
    expect(when.textContent!.split(' or ').every(d => !d.includes(' ') && d.includes(String.fromCharCode(160)))).toBe(true)
    expect(when.textContent!.split(' or ')).toHaveLength(2)
  })

  it('shows a single date whole', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2026-07-01', ad_confirmed_due_date: '2027-03-31' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText(/confirmed by AD bank/)
    expect(realiseByCell('INV-1')).toHaveTextContent('31 Mar 2027')
  })

  it('the Realise by cell asks for no more than 110px', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2026-07-01' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText(/estimated from invoice date/)
    const cell = realiseByCell('INV-1')
    const header = within(screen.getByRole('table')).getAllByRole('columnheader').find(h => h.textContent === 'Realise by')!
    const widths = [cell, header].map(c => parseInt(c.style.minWidth, 10)).filter(n => !Number.isNaN(n))
    expect(widths.length).toBeGreaterThan(0)
    for (const w of widths) expect(w).toBeLessThanOrEqual(110)
  })
})

describe('BRC/FIRC status is never typed as overdue', () => {
  it('shows a record saved as "overdue" as Pending; the deadline column carries the warning', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2025-11-29', status: 'overdue' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText('Confirm with your AD bank')).toBeInTheDocument()
    expect(screen.queryByText(/^Overdue$/)).not.toBeInTheDocument()
    const row = screen.getByText('INV-1').closest('tr')!
    expect(within(row).getByText('Pending')).toBeInTheDocument()
  })

  it('does not offer Overdue as a status to pick', async () => {
    render(<BRCFIRCTracker companyId="co-1" />)
    fireEvent.click((await screen.findAllByRole('button', { name: ADD }))[0])
    expect(screen.queryByRole('option', { name: 'Overdue' })).not.toBeInTheDocument()
  })

  it('editing a record saved as "overdue" saves it as pending', async () => {
    results.brc_firc_records = ok([record({ status: 'overdue' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit INV-1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save record' }))
    await waitFor(() => expect(writes.find(w => w.key === 'brc_firc_records:update')).toBeDefined())
    expect(writes.find(w => w.key === 'brc_firc_records:update')!.payload).toMatchObject({ status: 'pending' })
  })

  it('counts a record saved as "overdue" as pending', async () => {
    results.brc_firc_records = ok([record({ status: 'overdue' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText('INV-1')
    const cell = Array.from(document.querySelectorAll<HTMLElement>('.ds-stats__cell')).find(
      c => c.firstElementChild?.textContent === 'Pending / partial',
    )!
    expect(cell.querySelector('[data-part="value"]')).toHaveTextContent('1')
  })
})

// HR-9, HR-10: the FEMA realisation note is regulatory wording. The tracker used
// to hold it; it now reaches the screen through the view, and its words are
// pinned in brc-view-model.test.ts.
describe('BRC/FIRC FEMA realisation note', () => {
  it('is on screen word for word, without the over-one-year sentence while nothing is that late', async () => {
    results.brc_firc_records = ok([record({})])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText('INV-1')
    expect(screen.getByText(REALISATION_NOTE)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain(RESTRICTED_NOTE)
  })

  it('adds the over-one-year sentence once a record is more than a year past its due date', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2024-01-01', invoice_currency: 'USD' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText(`${REALISATION_NOTE} ${RESTRICTED_NOTE}`)).toBeInTheDocument()
  })

  it('is left off the sign-in screen, which shows only the sign-in note', () => {
    render(<BRCFIRCTracker companyId={null} />)
    expect(screen.queryByText(REALISATION_NOTE)).toBeNull()
  })
})
