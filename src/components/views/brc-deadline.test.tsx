// The BRC/FIRC screen counts the realisation deadline from the linked
// shipment's date, says where that date came from, and never says "overdue"
// for an export in the unsettled 14 Nov 2025 – 4 Jun 2026 window until the
// AD bank has confirmed the due date.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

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
    render(<BRCFIRCTracker companyId="co-1" />)
    fireEvent.click(await screen.findByRole('button', { name: /add record/i }))
    fireEvent.change(screen.getAllByPlaceholderText('0.00')[0], { target: { value: '100' } })
    fireEvent.change(document.querySelector('input[type="date"]')!, { target: { value: '2026-07-01' } })
    fireEvent.change(screen.getByLabelText('AD bank extension: new due date'), { target: { value: '2027-06-30' } })
    fireEvent.change(screen.getByLabelText('Due date confirmed by AD bank'), { target: { value: '2027-07-31' } })
    fireEvent.click(screen.getByRole('button', { name: /^add record$/i }))
    await waitFor(() => expect(writes.find(w => w.key === 'brc_firc_records:insert')).toBeDefined())
    expect(writes.find(w => w.key === 'brc_firc_records:insert')!.payload).toMatchObject({
      ad_extended_due_date: '2027-06-30', ad_confirmed_due_date: '2027-07-31',
    })
  })
})

// FIX-12: at a 930px window the table area is only about 594px, so the
// "Realise by" column must stay narrow. jsdom cannot measure layout; this pins
// the three things that make it narrow (checked in a real browser at 929, 930
// and 931px): a small minimum width, the two-date text allowed to wrap at "or",
// and each date kept whole.
describe('BRC/FIRC Realise by column is narrow enough for a 930px window', () => {
  it('lets two candidate dates wrap at "or" without splitting a date', async () => {
    results.shipments = ok([shipment('s1', '2025-12-01', 'shipping_bill')])
    results.brc_firc_records = ok([record({ shipment_id: 's1', invoice_date: '2025-11-20' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    const when = await screen.findByText(/2026 or .*2027/)
    expect(when).toHaveStyle({ whiteSpace: 'normal' })
    // Each date is joined with non-breaking spaces, so only the " or " can break.
    expect(when.textContent!.split(' or ').every(d => !d.includes(' ') && d.includes(String.fromCharCode(160)))).toBe(true)
    expect(when.textContent!.split(' or ')).toHaveLength(2)
  })

  it('keeps a single date on one line', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2026-07-01', ad_confirmed_due_date: '2027-03-31' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    const when = await screen.findByText(/31 Mar 2027/)
    expect(when).toHaveStyle({ whiteSpace: 'nowrap' })
  })

  it('the Realise by cell asks for no more than 110px', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2026-07-01' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    const cell = (await screen.findByText(/estimated from invoice date/)).closest('td')!
    expect(parseInt(cell.style.minWidth, 10)).toBeLessThanOrEqual(110)
  })
})

describe('BRC/FIRC status is never typed as overdue', () => {
  it('shows a record saved as "overdue" as Pending; the deadline column carries the warning', async () => {
    results.brc_firc_records = ok([record({ invoice_date: '2025-11-29', status: 'overdue' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText('Confirm with your AD bank')).toBeInTheDocument()
    expect(screen.queryByText(/^Overdue$/)).not.toBeInTheDocument()
    expect(screen.getByText('Pending', { selector: 'td span' })).toBeInTheDocument()
  })

  it('does not offer Overdue as a status to pick', async () => {
    render(<BRCFIRCTracker companyId="co-1" />)
    fireEvent.click(await screen.findByRole('button', { name: /add record/i }))
    expect(screen.queryByRole('option', { name: 'Overdue' })).not.toBeInTheDocument()
  })

  it('editing a record saved as "overdue" saves it as pending', async () => {
    results.brc_firc_records = ok([record({ status: 'overdue' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(writes.find(w => w.key === 'brc_firc_records:update')).toBeDefined())
    expect(writes.find(w => w.key === 'brc_firc_records:update')!.payload).toMatchObject({ status: 'pending' })
  })

  it('counts a record saved as "overdue" as pending', async () => {
    results.brc_firc_records = ok([record({ status: 'overdue' })])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText('INV-1')
    expect(screen.getByText('awaiting realization').previousElementSibling).toHaveTextContent('1')
  })
})
