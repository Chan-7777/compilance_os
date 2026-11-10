// IGST claims and BRC/FIRC records carry a nullable shipment_id the forms
// never filled, so every record was retyped and orphaned. Both forms now
// pick one of the company's shipments, save its id, and prefill empty
// fields from it where the shipment holds the same fact.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const { results, writes, filters } = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
  writes: [] as { key: string; payload: Record<string, unknown> }[],
  filters: [] as { table: string; col: string; val: unknown }[],
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    let key = table
    let returning = false
    const b: Record<string, unknown> = {}
    for (const m of ['in', 'not', 'order', 'limit', 'single']) b[m] = () => b
    b.eq = (col: string, val: unknown) => { filters.push({ table, col, val }); return b }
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

import { IGSTTracker } from './IGSTTracker'
import { BRCFIRCTracker } from './BRCFIRCTracker'

const ok = (rows: unknown[]) => ({ data: rows, error: null })

const usdShipment = {
  id: 's-usd', name: 'Steel coils to Rotterdam', date: '2026-08-10', shipping_bill_no: 'SB-9001',
  hs_code: '72081000', shipment_value: 42000, value_currency: 'USD',
}
const inrShipment = {
  id: 's-inr', name: 'Pipes to Nepal', date: '2026-07-02', shipping_bill_no: null,
  hs_code: '73041900', shipment_value: 850000, value_currency: 'INR',
}

const igstRow = {
  id: 'c1', shipment_id: 's-usd', shipping_bill_no: 'SB-111', shipping_bill_date: '2026-08-01', port_code: null,
  hs_code: null, invoice_value: 100000, igst_paid: 18000, arn_no: null, refund_status: 'filed',
  refund_amount: null, credited_date: null, notes: null, created_at: '2026-08-01',
}
const brcRow = {
  id: 'r1', shipment_id: null, document_type: 'brc', document_no: null, invoice_no: 'INV-222',
  invoice_date: '2026-08-01', invoice_amount: 5000, invoice_currency: 'USD', realized_amount: null,
  realized_currency: 'INR', realization_date: null, bank_name: null, ad_code: null, status: 'pending',
  notes: null, ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-08-01',
}

const picker = () => screen.getByLabelText(/linked shipment/i) as HTMLSelectElement
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement
const submit = () => screen.getByRole('button', { name: /^(save claim|save record)$/i })
const lastWrite = (key: string) => [...writes].reverse().find(w => w.key === key)?.payload

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
  writes.length = 0
  filters.length = 0
})

describe('IGST claim form: linked shipment', () => {
  const addClaim = async (user: ReturnType<typeof userEvent.setup>) => {
    // Wait for the claims to load (the stat strip stops waiting), then open the form.
    await waitFor(() => expect(document.querySelector('.ds-stats__cell [data-part="value"]')?.textContent).not.toBe('–'))
    await user.click(screen.getAllByRole('button', { name: 'Add IGST claim' })[0])
  }

  it("lists the company's shipments with their dates and saves the chosen one's id", async () => {
    const user = userEvent.setup()
    results.shipments = ok([usdShipment, inrShipment])
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    await waitFor(() => expect(picker().options.length).toBe(3))
    expect(filters).toContainEqual({ table: 'shipments', col: 'company_id', val: 'co-1' })
    expect(picker().options[0].textContent).toMatch(/no shipment/i)
    expect(picker().options[1].textContent).toBe('Steel coils to Rotterdam · 10 Aug 2026 · SB SB-9001')
    expect(picker().options[2].textContent).toBe('Pipes to Nepal · 2 Jul 2026')

    fireEvent.change(picker(), { target: { value: 's-usd' } })
    await user.type(input('Shipping bill date'), '12/08/2026')
    await user.type(input('IGST paid (₹)'), '7560')
    await user.click(submit())

    await waitFor(() => expect(lastWrite('igst_claims:insert')).toBeDefined())
    expect(lastWrite('igst_claims:insert')).toMatchObject({
      shipment_id: 's-usd', shipping_bill_no: 'SB-9001', shipping_bill_date: '2026-08-12', igst_paid: 7560,
    })
  })

  it('prefills bill no and HS code, but not a foreign-currency value into the rupee field', async () => {
    const user = userEvent.setup()
    results.shipments = ok([usdShipment])
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    await waitFor(() => expect(picker().options.length).toBe(2))
    fireEvent.change(picker(), { target: { value: 's-usd' } })
    expect(input('Shipping bill no').value).toBe('SB-9001')
    expect(input('HS code').value).toBe('72081000')
    expect(input('Invoice value (₹)')).toHaveValue(null)
  })

  it('prefills the invoice value from a rupee shipment', async () => {
    const user = userEvent.setup()
    results.shipments = ok([inrShipment])
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    await waitFor(() => expect(picker().options.length).toBe(2))
    fireEvent.change(picker(), { target: { value: 's-inr' } })
    expect(input('Invoice value (₹)')).toHaveValue(850000)
  })

  it('never overwrites a field already typed', async () => {
    const user = userEvent.setup()
    results.shipments = ok([usdShipment])
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    await waitFor(() => expect(picker().options.length).toBe(2))
    fireEvent.change(input('Shipping bill no'), { target: { value: 'TYPED-1' } })
    fireEvent.change(picker(), { target: { value: 's-usd' } })
    expect(input('Shipping bill no').value).toBe('TYPED-1')
    expect(input('HS code').value).toBe('72081000')
  })

  it('edit preselects the linked shipment; "No shipment" saves null', async () => {
    results.igst_claims = ok([igstRow])
    results.shipments = ok([usdShipment])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    fireEvent.click(screen.getByRole('button', { name: 'Edit SB SB-111' }))
    await waitFor(() => expect(picker().value).toBe('s-usd'))
    expect(input('Shipping bill no').value).toBe('SB-111')
    fireEvent.change(picker(), { target: { value: '' } })
    fireEvent.click(submit())
    await waitFor(() => expect(lastWrite('igst_claims:update')).toBeDefined())
    expect(lastWrite('igst_claims:update')).toMatchObject({ shipment_id: null })
  })

  it('a link missing from the list stays selected as "Linked shipment (not in list)"', async () => {
    results.igst_claims = ok([{ ...igstRow, shipment_id: 's-gone' }])
    results.shipments = ok([usdShipment])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    fireEvent.click(screen.getByRole('button', { name: 'Edit SB SB-111' }))
    await waitFor(() => expect(picker().options.length).toBe(3))
    expect(picker().value).toBe('s-gone')
    expect(picker().options[picker().selectedIndex].textContent).toBe('Linked shipment (not in list)')
    fireEvent.click(submit())
    await waitFor(() => expect(lastWrite('igst_claims:update')).toBeDefined())
    expect(lastWrite('igst_claims:update')).toMatchObject({ shipment_id: 's-gone' })
  })

  it('a failed shipments load says so and the claim still saves unlinked', async () => {
    const user = userEvent.setup()
    results.shipments = { data: null, error: { message: 'permission denied' } }
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    expect(await screen.findByText('Could not load your shipments. You can still save without a link.')).toBeInTheDocument()
    fireEvent.change(input('Shipping bill no'), { target: { value: 'SB-5' } })
    await user.type(input('Shipping bill date'), '12/08/2026')
    fireEvent.change(input('IGST paid (₹)'), { target: { value: '100' } })
    await user.click(submit())
    await waitFor(() => expect(lastWrite('igst_claims:insert')).toBeDefined())
    expect(lastWrite('igst_claims:insert')).toMatchObject({ shipment_id: null })
  })
})

describe('BRC/FIRC form: linked shipment', () => {
  const addRecord = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click((await screen.findAllByRole('button', { name: 'Add BRC / FIRC record' }))[0])
  const amount = () => screen.getByLabelText('Invoice amount') as HTMLInputElement
  const currency = () => screen.getByLabelText('Invoice currency') as HTMLSelectElement

  it("lists the company's shipments, prefills invoice amount and currency together, and saves the id", async () => {
    const user = userEvent.setup()
    results.shipments = ok([usdShipment])
    render(<BRCFIRCTracker companyId="co-1" />)
    await addRecord(user)
    await waitFor(() => expect(picker().options.length).toBe(2))
    expect(filters).toContainEqual({ table: 'shipments', col: 'company_id', val: 'co-1' })
    expect(picker().options[0].textContent).toMatch(/no shipment/i)
    expect(picker().options[1].textContent).toBe('Steel coils to Rotterdam · 10 Aug 2026 · SB SB-9001')
    fireEvent.change(picker(), { target: { value: 's-usd' } })
    expect(amount()).toHaveValue(42000)
    expect(currency().value).toBe('USD')
    await user.type(screen.getByLabelText('Invoice date'), '10/08/2026')
    await user.click(submit())
    await waitFor(() => expect(lastWrite('brc_firc_records:insert')).toBeDefined())
    expect(lastWrite('brc_firc_records:insert')).toMatchObject({
      company_id: 'co-1', shipment_id: 's-usd', invoice_amount: 42000, invoice_currency: 'USD',
    })
  })

  it('a rupee shipment sets the currency to INR, which the list then offers', async () => {
    const user = userEvent.setup()
    results.shipments = ok([inrShipment])
    render(<BRCFIRCTracker companyId="co-1" />)
    await addRecord(user)
    await waitFor(() => expect(picker().options.length).toBe(2))
    fireEvent.change(picker(), { target: { value: 's-inr' } })
    expect(currency().value).toBe('INR')
    expect(Array.from(currency().options).map(o => o.value)).toContain('INR')
    expect(amount()).toHaveValue(850000)
  })

  it('does not change amount or currency once an amount is typed', async () => {
    const user = userEvent.setup()
    results.shipments = ok([inrShipment])
    render(<BRCFIRCTracker companyId="co-1" />)
    await addRecord(user)
    await waitFor(() => expect(picker().options.length).toBe(2))
    fireEvent.change(amount(), { target: { value: '999' } })
    fireEvent.change(picker(), { target: { value: 's-inr' } })
    expect(amount()).toHaveValue(999)
    expect(currency().value).toBe('USD')
  })

  it('edit keeps an unlinked record unlinked unless a shipment is chosen', async () => {
    results.brc_firc_records = ok([brcRow])
    results.shipments = ok([usdShipment])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText('INV-222')
    fireEvent.click(screen.getByRole('button', { name: 'Edit INV-222' }))
    await waitFor(() => expect(picker().options.length).toBe(2))
    expect(picker().value).toBe('')
    fireEvent.change(picker(), { target: { value: 's-usd' } })
    expect(amount()).toHaveValue(5000)
    fireEvent.click(submit())
    await waitFor(() => expect(lastWrite('brc_firc_records:update')).toBeDefined())
    expect(lastWrite('brc_firc_records:update')).toMatchObject({ shipment_id: 's-usd', invoice_amount: 5000 })
  })

  it('edit preselects the linked shipment; "No shipment" saves null', async () => {
    results.brc_firc_records = ok([{ ...brcRow, shipment_id: 's-usd' }])
    results.shipments = ok([usdShipment])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText('INV-222')
    fireEvent.click(screen.getByRole('button', { name: 'Edit INV-222' }))
    await waitFor(() => expect(picker().value).toBe('s-usd'))
    fireEvent.change(picker(), { target: { value: '' } })
    fireEvent.click(submit())
    await waitFor(() => expect(lastWrite('brc_firc_records:update')).toBeDefined())
    expect(lastWrite('brc_firc_records:update')).toMatchObject({ shipment_id: null })
  })

  it('a failed shipments load says so and the record still saves unlinked', async () => {
    const user = userEvent.setup()
    results.shipments = { data: null, error: { message: 'permission denied' } }
    render(<BRCFIRCTracker companyId="co-1" />)
    await addRecord(user)
    expect(await screen.findByText(/could not load your shipments/i)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Invoice date'), '12/08/2026')
    await user.type(amount(), '100')
    await user.click(submit())
    await waitFor(() => expect(lastWrite('brc_firc_records:insert')).toBeDefined())
    expect(lastWrite('brc_firc_records:insert')).toMatchObject({ shipment_id: null })
  })
})
