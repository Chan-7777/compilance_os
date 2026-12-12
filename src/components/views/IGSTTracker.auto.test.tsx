// The auto IGST row (Phase 8, plan 08-02, D-03): the database creates it with no
// amounts and no ARN when a shipping bill is saved. The screen reads it as
// "Not filed yet" with "No data yet" amounts, never "Filed" and never Rs 0, and the
// exporter completes it by typing the ARN alone; empty amounts are saved as empty.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'

const { results, writes, payloads } = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
  writes: [] as string[],
  payloads: [] as { key: string; payload: Record<string, unknown> }[],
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
        writes.push(key)
        payloads.push({ key, payload: payload ?? {} })
        return b
      }
    }
    const fallback = () => ({ data: key === table ? [] : returning ? [{ id: 'x' }] : null, error: null })
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      Promise.resolve(results[key] ?? fallback()).then(ok, fail)
    return b
  }
  return {
    supabase: {
      from: (table: string) => builder(table),
      auth: { getUser: () => Promise.resolve({ data: { user: null }, error: null }) },
    },
  }
})

vi.mock('@/lib/api', () => ({
  fetchShipmentLineFigures: () => Promise.resolve(new Map()),
}))

import { IGSTTracker } from './IGSTTracker'

const ok = (rows: unknown[]) => ({ data: rows, error: null })

// What the database writes: bill number and date from the shipment, nothing else.
const autoRow = {
  id: 'auto1', shipment_id: 's1', shipping_bill_no: 'SB-777', shipping_bill_date: '2026-08-01', port_code: null,
  hs_code: null, invoice_value: null, igst_paid: null, arn_no: null, refund_status: 'filed',
  refund_amount: null, credited_date: null, notes: null, created_at: '2026-08-02', auto_created: true,
}
const typedRow = {
  id: 'c1', shipment_id: null, shipping_bill_no: 'SB-111', shipping_bill_date: '2026-08-01', port_code: 'INNSA1',
  hs_code: '72081000', invoice_value: 100000, igst_paid: 18000, arn_no: null, refund_status: 'filed',
  refund_amount: null, credited_date: null, notes: null, created_at: '2026-08-01', auto_created: false,
}

const statCell = (label: string) => {
  const cell = Array.from(document.querySelectorAll<HTMLElement>('.ds-stats__cell')).find(
    c => c.firstElementChild?.textContent === label,
  )
  expect(cell, `stat cell ${label}`).toBeDefined()
  return cell as HTMLElement
}
const statValue = (label: string) => statCell(label).querySelector('[data-part="value"]')!.textContent
const rowOf = (billNo: string) => screen.getAllByText(billNo)[0].closest('tr') as HTMLElement

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
  writes.length = 0
  payloads.length = 0
  setViewport(1280)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  resetViewport()
})

describe('IGST screen with an auto row', () => {
  it('the table row says Not filed yet, with No data yet for both amounts, never Filed or a rupee figure', async () => {
    results.igst_claims = ok([autoRow])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-777')
    const tr = rowOf('SB-777')
    expect(tr.textContent).toContain('Not filed yet')
    expect(tr.textContent).not.toMatch(/Filed(?! yet)/)
    expect(tr.textContent).not.toMatch(/₹|Rs/)
    expect(tr.textContent?.match(/No data yet/g)).toHaveLength(2)
  })

  it('with only auto rows the stat cards say No data yet, not ₹0', async () => {
    results.igst_claims = ok([autoRow])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-777')
    for (const label of ['Total IGST paid', 'Pending refund', 'Sanctioned', 'Credited to bank']) {
      expect(statValue(label), label).toBe('No data yet')
    }
    expect(statCell('Pending refund').textContent).toContain('0 pending')
  })

  it('beside a typed claim, the totals use the typed claim only and the paid card counts the empty one', async () => {
    results.igst_claims = ok([autoRow, typedRow])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    expect(statValue('Total IGST paid')).not.toBe('No data yet')
    expect(statCell('Total IGST paid').textContent).toContain('1 with no amount yet')
  })

  it('editing an auto row: typing only the ARN saves, and empty amounts go out as null, never 0', async () => {
    results.igst_claims = ok([autoRow])
    const user = userEvent.setup()
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-777')
    await user.click(screen.getByRole('button', { name: 'Edit SB SB-777' }))
    await user.type(screen.getByLabelText('ARN no (GST portal)'), 'AA270123456789A')
    await user.click(screen.getByRole('button', { name: 'Save claim' }))
    await waitFor(() => expect(writes).toContain('igst_claims:update'))
    expect(screen.queryByText('Shipping bill no, date and IGST paid are required.')).toBeNull()
    const { payload } = payloads.find(w => w.key === 'igst_claims:update')!
    expect(payload).toMatchObject({ arn_no: 'AA270123456789A', invoice_value: null, igst_paid: null, refund_amount: null })
    expect(payload.invoice_value).not.toBe(0)
    expect(payload.igst_paid).not.toBe(0)
  })

  it('a claim typed by hand still needs IGST paid, with today\'s message and no write', async () => {
    results.igst_claims = ok([typedRow])
    const user = userEvent.setup()
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    await user.click(screen.getAllByRole('button', { name: 'Add IGST claim' })[0])
    await user.type(screen.getByLabelText('Shipping bill no'), '1234567')
    await user.type(screen.getByLabelText('Shipping bill date'), '10/08/2026')
    await user.click(screen.getByRole('button', { name: 'Save claim' }))
    expect(await screen.findByText('Shipping bill no, date and IGST paid are required.')).toBeInTheDocument()
    expect(writes).not.toContain('igst_claims:insert')
  })

  it('an edit of a typed claim still sends its amounts as numbers', async () => {
    results.igst_claims = ok([typedRow])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    fireEvent.click(screen.getByRole('button', { name: 'Edit SB SB-111' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save claim' }))
    await waitFor(() => expect(writes).toContain('igst_claims:update'))
    expect(payloads.find(w => w.key === 'igst_claims:update')!.payload).toMatchObject({ invoice_value: 100000, igst_paid: 18000 })
  })
})
