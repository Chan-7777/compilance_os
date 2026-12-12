import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from 'vitest'
import { recoveriesFor, type RecoveriesInput } from './recoveries'
import type { IgstClaimRow, ShipmentRow } from './records'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import { invoiceDocumentFromRows, type InvoiceDocument } from '@/lib/invoice-documents'
import { buildClaimRows, deadlineLabel, NOT_COVERED_NOTE } from '@/lib/rodtep-claims'
import { fxIsEstimate } from '@/lib/fx'
import type { ShipmentLineFigures } from '@/lib/api'

// Every expected date below is worked out from src/lib/brc.ts (the authority) and
// matches the cases in src/lib/brc.test.ts: 15 months and 9 months from the
// shipment date inside the 14 Nov 2025 to 4 Jun 2026 window, 9 months outside it.

const TODAY = '2028-01-01'
const NOW = new Date('2026-12-02T10:00:00Z')

function shipment(over: Partial<ShipmentRow> = {}): ShipmentRow {
  return {
    id: 'ship-a',
    name: 'Order A',
    date: '2026-07-28',
    date_source: 'shipping_bill',
    gate_status: null,
    shipping_bill_no: 'SB-1',
    hs_code: '73043111',
    shipment_value: 1000,
    value_currency: 'USD',
    rodtep_rate: 0.45,
    rodtep_match_type: 'exact',
    rodtep_claimed: false,
    rodtep_claim_status: 'unclaimed',
    ...over,
  }
}

function brc(over: Partial<BRCRecord> = {}): BRCRecord {
  return {
    id: 'brc-1',
    shipment_id: 'ship-a',
    document_type: 'brc',
    document_no: 'BRC-1',
    invoice_no: 'INV-1',
    invoice_date: '2026-07-20',
    invoice_amount: 5000,
    invoice_currency: 'USD',
    realized_amount: null,
    realized_currency: 'INR',
    realization_date: null,
    bank_name: null,
    ad_code: null,
    status: 'pending',
    notes: null,
    ad_extended_due_date: null,
    ad_confirmed_due_date: null,
    created_at: '2026-08-01T00:00:00Z',
    ...over,
  }
}

function invoice(over: { currency?: string; status?: 'draft' | 'issued' | 'cancelled'; amounts?: number[] } = {}): InvoiceDocument {
  const amounts = over.amounts ?? [100.1, 200.2]
  return invoiceDocumentFromRows(
    { id: `inv-${over.currency ?? 'USD'}-${over.status ?? 'issued'}`, kind: 'commercial', status: over.status ?? 'issued', currency: over.currency ?? 'USD' },
    amounts.map((amount, i) => ({
      line_no: i + 1, description: 'Pipe', hs_code: '73043111', quantity: 1, uom: 'PCS', unit_price: amount, amount,
    })),
  )
}

function input(over: Partial<RecoveriesInput> = {}): RecoveriesInput {
  return { row: shipment(), figures: null, invoices: [], igst: [], brc: [], ...over }
}

function igst(over: Partial<IgstClaimRow> = {}): IgstClaimRow {
  return {
    id: 'ig-1', shipment_id: 'ship-a', shipping_bill_no: 'SB-1', shipping_bill_date: '2026-07-28', port_code: null,
    hs_code: null, invoice_value: 100000, igst_paid: 18000, arn_no: null, refund_status: 'filed', refund_amount: null,
    credited_date: null, notes: null, created_at: '2026-08-01T00:00:00Z', ...over,
  }
}

const line = (over: Parameters<typeof input>[0]) => recoveriesFor(input(over), TODAY, NOW).buyerPayment[0]

describe('buyer payment with no BRC record (shipment date is the basis)', () => {
  it('is one line from the shipment, with no record id', () => {
    const r = recoveriesFor(input({ row: shipment({ date: '2026-07-01' }) }), TODAY, NOW)
    expect(r.buyerPayment).toHaveLength(1)
    expect(r.buyerPayment[0]).toMatchObject({ source: 'shipment', recordId: null })
    // 9 months from 1 Jul 2026 (rule from 5 Jun 2026)
    expect(r.buyerPayment[0].dates).toMatchObject({ computedDue: '2027-04-01', alternateDue: null })
    expect(r.buyerPayment[0].unsettled).toBe(false)
  })

  it.each([
    ['2025-11-13', false, '2026-08-13', null],
    ['2025-11-14', true, '2027-02-14', '2026-08-14'],
    ['2025-12-01', true, '2027-03-01', '2026-09-01'], // the case in brc.test.ts
    ['2026-06-04', true, '2027-09-04', '2027-03-04'],
    ['2026-06-05', false, '2027-03-05', null],
  ])('window boundary %s: unsettled %s, computed %s, alternate %s', (date, unsettled, computed, alternate) => {
    const l = line({ row: shipment({ date, date_source: 'shipping_bill' }) })
    expect(l.unsettled).toBe(unsettled)
    expect(l.dates.computedDue).toBe(computed)
    expect(l.dates.alternateDue).toBe(alternate)
  })

  it('in the window with no AD date it is never overdue, however late today is', () => {
    const row = shipment({ date: '2026-01-10' })
    for (const today of ['2028-01-01', '2035-06-30', '2099-01-01']) {
      const l = recoveriesFor(input({ row }), today, NOW).buyerPayment[0]
      expect(l.state.status).toBe('confirm_with_ad')
      expect(l.badge).toEqual({ text: 'Confirm with your AD bank', tone: 'warning' })
    }
  })

  it('an AD-extended date alone does not change that', () => {
    const l = line({ row: shipment({ date: '2026-01-10' }), brc: [brc({ ad_extended_due_date: '2026-12-31' })] })
    expect(l.state.status).toBe('confirm_with_ad')
    expect(l.badge?.text).toBe('Confirm with your AD bank')
    expect(l.unsettled).toBe(true)
  })

  it('an AD-confirmed date that has passed may read Overdue', () => {
    const l = line({ row: shipment({ date: '2026-01-10' }), brc: [brc({ ad_confirmed_due_date: '2027-01-01' })] })
    expect(l.state.status).toBe('overdue')
    expect(l.badge).toEqual({ text: 'Overdue · 365 days', tone: 'danger' })
    expect(l.unsettled).toBe(false)
    expect(l.dates.dueDate).toBe('2027-01-01')
  })

  it('outside the window, past due and not realised, it is overdue', () => {
    const l = recoveriesFor(input({ row: shipment({ date: '2026-07-01' }) }), '2027-06-01', NOW).buyerPayment[0]
    expect(l.state.status).toBe('overdue')
    expect(l.badge?.text).toBe('Overdue · 61 days')
  })

  it('outside the window and before the due date it is on track', () => {
    const l = recoveriesFor(input({ row: shipment({ date: '2026-07-01' }) }), '2027-03-25', NOW).buyerPayment[0]
    expect(l.state.status).toBe('on_track')
    expect(l.badge?.text).toBe('7 days left')
  })

  it('the invoice currency picks the 12-month rupee period from 1 Oct 2026: newest non-cancelled invoice', () => {
    const row = shipment({ date: '2026-10-15', value_currency: 'USD' })
    const withInr = line({ row, invoices: [invoice({ currency: 'EUR', status: 'cancelled' }), invoice({ currency: 'INR' })] })
    expect(withInr.dates.computedDue).toBe('2027-10-15') // 12 months
    const withEur = line({ row, invoices: [invoice({ currency: 'EUR' }), invoice({ currency: 'INR' })] })
    expect(withEur.dates.computedDue).toBe('2027-07-15') // 9 months
  })

  it('with no invoice the row currency is used, then none', () => {
    expect(line({ row: shipment({ date: '2026-10-15', value_currency: 'INR' }) }).dates.computedDue).toBe('2027-10-15')
    expect(line({ row: shipment({ date: '2026-10-15', value_currency: 'USD' }) }).dates.computedDue).toBe('2027-07-15')
    expect(line({ row: shipment({ date: '2026-10-15', value_currency: null }) }).dates.computedDue).toBe('2027-07-15')
  })

  it('invoiced is the invoice total in its own currency, never converted', () => {
    const l = line({ invoices: [invoice({ currency: 'EUR', amounts: [100.1, 200.2] })] })
    expect(l.invoiced).toEqual({ amount: 300.3, currency: 'EUR' })
  })

  it('no invoice, or an invoice with no lines, gives no invoiced amount (never 0)', () => {
    expect(line({}).invoiced.amount).toBeNull()
    expect(line({ invoices: [invoice({ amounts: [] })] }).invoiced.amount).toBeNull()
    expect(line({ invoices: [invoice({ status: 'cancelled' })] }).invoiced.amount).toBeNull()
  })

  it('has no realised figure and no outstanding figure', () => {
    const l = line({})
    expect(l.realised).toBeNull()
    expect(Object.keys(l)).not.toContain('outstanding')
  })
})

describe('buyer payment with BRC records', () => {
  it('a record dated outside the window, linked to a shipment inside it, is computed from the shipment date', () => {
    const l = line({
      row: shipment({ date: '2026-01-10', date_source: 'shipping_bill' }),
      brc: [brc({ invoice_date: '2025-10-01' })],
    })
    expect(l.source).toBe('brc')
    expect(l.unsettled).toBe(true)
    expect(l.dates).toMatchObject({ computedDue: '2027-04-10', alternateDue: '2026-10-10' })
    expect(l.state.status).toBe('confirm_with_ad') // today 2028-01-01, never overdue
    expect(l.due?.basisSource).toBe('shipping_bill')
  })

  it('a realised record reads realised, with the realised amount and currency as recorded', () => {
    const l = line({
      brc: [brc({ status: 'realized', realized_amount: 4200, realized_currency: 'USD', invoice_amount: 5000, invoice_currency: 'EUR' })],
    })
    expect(l.state.status).toBe('realised')
    expect(l.realised).toEqual({ amount: 4200, currency: 'USD' })
    expect(l.invoiced).toEqual({ amount: 5000, currency: 'EUR' })
    expect(l.badge).toBeNull()
  })

  it('a realised record with no amount gives realised.amount null, never a figure from the invoice', () => {
    const l = line({ brc: [brc({ status: 'realized', realized_amount: null, invoice_amount: 5000 })] })
    expect(l.state.status).toBe('realised')
    expect(l.realised?.amount).toBeNull()
  })

  it('a record saved as overdue is read as pending', () => {
    const l = line({ brc: [brc({ status: 'overdue' })] })
    expect(l.recordStatus).toBe('pending')
  })

  it('several records give one line each, in the order given', () => {
    const lines = recoveriesFor(
      input({
        row: shipment({ date: '2026-07-01' }),
        brc: [
          brc({ id: 'newer', invoice_amount: 700, invoice_currency: 'EUR' }),
          brc({ id: 'older', status: 'realized', realized_amount: 90, realized_currency: 'INR' }),
        ],
      }),
      '2027-06-01',
      NOW,
    ).buyerPayment
    expect(lines.map((l) => l.recordId)).toEqual(['newer', 'older'])
    expect(lines[0].state.status).toBe('overdue')
    expect(lines[1].state.status).toBe('realised')
    expect(lines[0].invoiced).toEqual({ amount: 700, currency: 'EUR' })
  })

  it('the settlement currency stays null: a USD invoice with the default INR realised currency gets 9 months, not 12', () => {
    const l = line({
      row: shipment({ date: '2026-10-15' }),
      brc: [brc({ invoice_currency: 'USD', realized_currency: 'INR', invoice_date: '2026-10-10' })],
    })
    expect(l.dates.computedDue).toBe('2027-07-15')
  })
})

describe('today is the local calendar day (IST)', () => {
  const original = process.env.TZ
  beforeAll(() => {
    process.env.TZ = 'Asia/Kolkata'
  })
  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('at 00:30 IST on 4 Jun an AD-confirmed due date of 3 Jun reads overdue by its default today', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-06-03T19:00:00Z')) // 00:30 IST on 4 Jun, still 3 Jun in UTC
    expect(new Date().toISOString().slice(0, 10)).toBe('2026-06-03')
    const r = recoveriesFor(input({
      row: shipment({ date: '2026-01-10' }),
      brc: [brc({ ad_confirmed_due_date: '2026-06-03' })],
    }))
    expect(r.buyerPayment[0].state.status).toBe('overdue')
    expect(r.buyerPayment[0].state.daysToDue).toBe(-1)
  })
})

describe('RoDTEP', () => {
  it('no shipping bill is no_data, never 0', () => {
    expect(recoveriesFor(input({ row: shipment({ shipping_bill_no: null }) }), TODAY, NOW).rodtep).toEqual({ kind: 'no_data' })
  })

  it('a row the claim builder drops (no HS code) is no_data', () => {
    expect(recoveriesFor(input({ row: shipment({ hs_code: null }) }), TODAY, NOW).rodtep).toEqual({ kind: 'no_data' })
  })

  it('a row with a shipping bill is a claim with the canonical entitlement and status', () => {
    const row = shipment({ date: '2026-07-28', rodtep_claim_status: 'filed' })
    const r = recoveriesFor(input({ row }), TODAY, NOW).rodtep
    const canonical = buildClaimRows([row], new Map())[0]
    if (r.kind !== 'claim') throw new Error('expected a claim')
    expect(r.amountInr).toBe(canonical.entitlement)
    expect(r.amountInr).toBe(378) // 1000 USD x 84 x 0.45%
    expect(r.status).toBe('filed')
    expect(r.estimate).toMatchObject({ fxEstimated: fxIsEstimate('2026-07-28'), matchType: 'exact', lineCount: null, linesComplete: null })
  })

  it('a claim with no computable entitlement has amountInr null, not 0', () => {
    const r = recoveriesFor(input({ row: shipment({ rodtep_rate: null }) }), TODAY, NOW).rodtep
    if (r.kind !== 'claim') throw new Error('expected a claim')
    expect(r.amountInr).toBeNull()
  })

  it('per-line figures give their own total, and say whether every line has one', () => {
    const figures = {
      lines: [],
      hsCodes: [],
      primaryHs: '73043111',
      rodtep: { amountInr: 5000, claimable: true, complete: false, lines: [{}, {}] },
    } as unknown as ShipmentLineFigures
    const r = recoveriesFor(input({ figures }), TODAY, NOW).rodtep
    if (r.kind !== 'claim') throw new Error('expected a claim')
    expect(r.amountInr).toBe(5000)
    expect(r.estimate).toMatchObject({ lineCount: 2, linesComplete: false })
  })

  it('the deadline is the labelled estimate RoDTEP Recovery shows', () => {
    const row = shipment({ date: '2026-07-28' })
    const r = recoveriesFor(input({ row }), TODAY, NOW).rodtep
    if (r.kind !== 'claim') throw new Error('expected a claim')
    const dl = deadlineLabel('2026-07-28', NOW)
    expect(r.deadline).toEqual({ kind: 'estimate', date: dl.date, daysLeft: dl.daysLeft, passed: dl.passed, text: dl.text, title: dl.title })
    expect(dl.text).toContain('file by ~')
    expect(dl.text).toContain('(est. from shipment date)')
  })

  it('a shipment after the notified window carries the not-covered note instead', () => {
    const r = recoveriesFor(input({ row: shipment({ date: '2027-02-01' }) }), TODAY, NOW).rodtep
    if (r.kind !== 'claim') throw new Error('expected a claim')
    expect(r.deadline).toEqual({ kind: 'not_covered', note: NOT_COVERED_NOTE })
  })
})

describe('IGST', () => {
  it('no claims is an empty list', () => {
    expect(recoveriesFor(input(), TODAY, NOW).igst).toEqual([])
  })

  it('each claim carries the helper figure, its status and credited date, newest first', () => {
    const r = recoveriesFor(
      input({
        igst: [
          igst({ id: 'old', created_at: '2026-08-01T00:00:00Z', igst_paid: 18000, refund_status: 'filed' }),
          igst({ id: 'new', created_at: '2026-09-01T00:00:00Z', igst_paid: 20000, refund_amount: 19000, refund_status: 'credited', credited_date: '2026-11-20' }),
        ],
      }),
      TODAY,
      NOW,
    ).igst
    expect(r.map((c) => c.id)).toEqual(['new', 'old'])
    expect(r[0]).toMatchObject({ amountInr: 19000, basis: 'refund', status: 'credited', creditedDate: '2026-11-20' })
    expect(r[1]).toMatchObject({ amountInr: 18000, basis: 'paid', status: 'filed', creditedDate: null })
  })

  it('a claim with no amount paid has amountInr null', () => {
    const r = recoveriesFor(input({ igst: [igst({ igst_paid: null })] }), TODAY, NOW).igst
    expect(r[0].amountInr).toBeNull()
  })
})

// ---- Auto rows (Phase 8, plan 08-02, D-03) ----------------------------------

const autoIgst = (over: Partial<IgstClaimRow> = {}) =>
  igst({
    id: 'ig-auto', auto_created: true, invoice_value: null, igst_paid: null, arn_no: null,
    refund_status: 'filed', ...over,
  })

const autoBrc = (over: Partial<BRCRecord> = {}) =>
  brc({
    id: 'brc-auto', document_no: null, invoice_no: null, invoice_date: null, invoice_amount: null,
    invoice_currency: 'USD', status: 'pending', ...over,
  })

describe('an auto IGST row', () => {
  it('is not filed yet and has no amount, never a zero', () => {
    const r = recoveriesFor(input({ igst: [autoIgst()] }), TODAY, NOW).igst
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ amountInr: null, notFiledYet: true })
  })

  it('with an ARN typed it is a normal claim again, status from refund_status', () => {
    const r = recoveriesFor(input({ igst: [autoIgst({ arn_no: 'AA270123456789A', igst_paid: 18000 })] }), TODAY, NOW).igst
    expect(r[0]).toMatchObject({ amountInr: 18000, notFiledYet: false, status: 'filed' })
  })

  it('a hand-typed claim with no ARN is not marked not-filed-yet', () => {
    const r = recoveriesFor(input({ igst: [igst({ auto_created: false, arn_no: null })] }), TODAY, NOW).igst
    expect(r[0].notFiledYet).toBe(false)
  })
})

describe('RoDTEP needs no inserted row (COLL-01, OQ5)', () => {
  it('a shipment with a shipping bill and no IGST or BRC row still has its RoDTEP claim', () => {
    const r = recoveriesFor(input({ igst: [], brc: [] }), TODAY, NOW).rodtep
    expect(r.kind).toBe('claim')
  })
})

describe('an auto BRC row (pending, no amount, no dates)', () => {
  it('inside the 14 Nov 2025 to 4 Jun 2026 window shows both dates and is never overdue', () => {
    for (const today of ['2028-01-01', '2035-06-30']) {
      const l = recoveriesFor(
        input({ row: shipment({ date: '2026-01-10', date_source: 'shipping_bill' }), brc: [autoBrc()] }), today, NOW,
      ).buyerPayment[0]
      expect(l.source).toBe('brc')
      expect(l.unsettled).toBe(true)
      expect(l.dates).toMatchObject({ computedDue: '2027-04-10', alternateDue: '2026-10-10' })
      expect(l.state.status).toBe('confirm_with_ad')
      expect(l.badge).toEqual({ text: 'Confirm with your AD bank', tone: 'warning' })
    }
  })

  it('after 4 Jun 2026 it gets its single due date', () => {
    const l = line({ row: shipment({ date: '2026-07-01' }), brc: [autoBrc()] })
    expect(l.unsettled).toBe(false)
    expect(l.dates).toMatchObject({ computedDue: '2027-04-01', alternateDue: null, dueDate: '2027-04-01' })
  })
})

describe('an auto BRC row beside an issued invoice (home buyer payment must not shrink)', () => {
  it('invoiced comes from the invoice, the same as with no BRC row', () => {
    const inv = [invoice({ currency: 'USD', amounts: [4000, 6000] })]
    const withRow = line({ invoices: inv, brc: [autoBrc({ invoice_currency: null })] })
    const withoutRow = line({ invoices: inv })
    expect(withRow.invoiced).toEqual({ amount: 10000, currency: 'USD' })
    expect(withRow.invoiced).toEqual(withoutRow.invoiced)
    expect(withRow.source).toBe('brc')
  })

  it('a BRC row with its own amount keeps using it, with its own currency', () => {
    const inv = [invoice({ currency: 'USD', amounts: [4000, 6000] })]
    const l = line({ invoices: inv, brc: [brc({ invoice_amount: 5000, invoice_currency: 'EUR' })] })
    expect(l.invoiced).toEqual({ amount: 5000, currency: 'EUR' })
  })

  it('no amount and no invoice is no amount, never 0', () => {
    expect(line({ brc: [autoBrc()] }).invoiced.amount).toBeNull()
  })

  it('an amount-less row never takes an amount from a cancelled invoice', () => {
    const l = line({ invoices: [invoice({ status: 'cancelled', amounts: [999] })], brc: [autoBrc()] })
    expect(l.invoiced.amount).toBeNull()
  })
})

