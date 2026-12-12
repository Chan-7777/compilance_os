import { describe, it, expect } from 'vitest'
import { moneyWaiting, type MoneySources } from './home-money'
import { FAILED, LOADING, ready } from '@/components/shipment/loadable'
import { unclaimedRodtepInr } from '@/lib/rodtep-claims'
import type { HomeShipmentRow } from './home-data'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import type { IgstClaimRow } from '@/components/shipment/records'
import type { InvoiceDocument } from '@/lib/invoice-documents'

const TODAY = '2026-12-07'

const ship = (id: string, over: Partial<HomeShipmentRow> = {}): HomeShipmentRow => ({
  id, name: `Order ${id}`, date: '2026-09-01', date_source: 'entered', shipping_bill_no: `SB-${id}`,
  hs_code: '72081000', shipment_value: 1_000_000, value_currency: 'INR', rodtep_rate: 2,
  rodtep_match_type: 'exact', rodtep_claimed: false, rodtep_claim_status: 'unclaimed',
  gate_status: 'pending', status: 'pending', sanctions_risk: null, ...over,
})

const claim = (id: string, refund_status: IgstClaimRow['refund_status'], igst_paid: number | null, over: Partial<IgstClaimRow> = {}) =>
  ({ id, shipment_id: null, refund_status, igst_paid, refund_amount: null, ...over }) as IgstClaimRow
const autoClaim = (id: string) => claim(id, 'filed', null, { auto_created: true, arn_no: null })

const record = (id: string, over: Partial<BRCRecord> = {}): BRCRecord => ({
  id, shipment_id: null, document_type: 'brc', document_no: null, invoice_no: id, invoice_date: '2026-09-01',
  invoice_amount: 1000, invoice_currency: 'USD', realized_amount: null, realized_currency: null,
  realization_date: null, bank_name: null, ad_code: null, status: 'pending', notes: null,
  ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-09-02', ...over,
})

const invoice = (shipmentId: string, currency: string, amount: number, status = 'issued') =>
  ({
    shipmentId,
    invoice: { id: `inv-${shipmentId}`, shipmentId, status, currency, invoiceNumber: 'INV-1', kind: 'commercial' },
    lines: [{ lineNo: 1, amount, quantity: 1, unitPrice: amount }],
  }) as unknown as InvoiceDocument

const sources = (over: Partial<MoneySources> = {}): MoneySources => ({
  shipments: ready({ rows: [], figures: new Map() }),
  invoices: ready([]), igst: ready([]), brc: ready([]), ...over,
})
const shipmentsOf = (...rows: HomeShipmentRow[]) => ready({ rows, figures: new Map() })

function data<T>(l: { state: string; data?: T }): T {
  expect(l.state).toBe('ready')
  return l.data as T
}

describe('RoDTEP unclaimed', () => {
  it('equals unclaimedRodtepInr and counts the open bill after the notified window (R2)', () => {
    const rows = [ship('a'), ship('late', { date: '2027-01-15', shipment_value: 100_000 }), ship('none', { shipping_bill_no: null })]
    const m = data(moneyWaiting(sources({ shipments: shipmentsOf(...rows) }), TODAY).rodtep)
    expect(m).toEqual({ kind: 'bills', totalInr: 22_000, count: 2, notCoveredCount: 1 })
    expect(unclaimedRodtepInr(rows, new Map()).totalInr).toBe(22_000)
  })

  it('shipments with no shipping bill are not a zero', () => {
    const m = data(moneyWaiting(sources({ shipments: shipmentsOf(ship('x', { shipping_bill_no: null })) }), TODAY).rodtep)
    expect(m).toEqual({ kind: 'no_bills' })
  })
})

describe('IGST refund pending', () => {
  it('leaves credited claims out', () => {
    const claims = [
      claim('1', 'filed', 100), claim('2', 'under_processing', 200), claim('3', 'sanctioned', 300),
      claim('4', 'deficiency_memo', 400), claim('5', 'credited', 5000),
    ]
    expect(data(moneyWaiting(sources({ igst: ready(claims) }), TODAY).igst)).toEqual({ pendingInr: 1000, count: 4 })
  })

  it('no claims is no amount, not 0', () => {
    expect(data(moneyWaiting(sources(), TODAY).igst)).toEqual({ pendingInr: null, count: 0 })
  })

  it('claims that are only auto placeholders: no data yet, not Rs 0, and none counted as money pending', () => {
    const m = data(moneyWaiting(sources({ igst: ready([autoClaim('a1'), autoClaim('a2')]) }), TODAY).igst)
    expect(m).toEqual({ pendingInr: null, count: 0 })
  })

  it('a placeholder beside a real claim adds nothing to the amount or the count', () => {
    const m = data(moneyWaiting(sources({ igst: ready([autoClaim('a1'), claim('2', 'filed', 700)]) }), TODAY).igst)
    expect(m).toEqual({ pendingInr: 700, count: 1 })
  })

  it('a placeholder with its ARN typed counts again', () => {
    const typed = claim('a1', 'filed', null, { auto_created: true, arn_no: 'AA1' })
    expect(data(moneyWaiting(sources({ igst: ready([typed]) }), TODAY).igst).count).toBe(1)
  })
})

describe('Buyer payments invoiced', () => {
  const totals = (s: MoneySources) => data(moneyWaiting(s, TODAY).buyer).totals

  it('a bill with no BRC record takes the newest non-cancelled invoice', () => {
    const s = sources({
      shipments: shipmentsOf(ship('a')),
      invoices: ready([invoice('a', 'GBP', 9, 'cancelled'), invoice('a', 'EUR', 500)]),
    })
    expect(totals(s)).toEqual([{ currency: 'EUR', total: 500, count: 1 }])
  })

  it('one total per currency; realised left out; unlinked records counted', () => {
    const s = sources({
      shipments: shipmentsOf(ship('a')),
      brc: ready([
        record('r1', { shipment_id: 'a', invoice_amount: 100 }),
        record('r2', { invoice_amount: 250 }),
        record('r3', { invoice_currency: 'EUR', invoice_amount: 40 }),
        record('r4', { status: 'realized', invoice_amount: 999, realized_amount: 999 }),
      ]),
    })
    expect(totals(s)).toEqual([
      { currency: 'EUR', total: 40, count: 1 },
      { currency: 'USD', total: 350, count: 2 },
    ])
  })

  it('a shipment with no shipping bill and no BRC record is left out', () => {
    const s = sources({
      shipments: shipmentsOf(ship('a', { shipping_bill_no: null })),
      invoices: ready([invoice('a', 'EUR', 500)]),
    })
    expect(totals(s)).toEqual([])
  })

  it('a billed shipment whose auto BRC row has no amount keeps its invoice total (no shrink after the backfill)', () => {
    const autoBrc = record('auto', { shipment_id: 'a', invoice_amount: null, invoice_currency: null, invoice_no: null, invoice_date: null })
    const withRow = totals(sources({
      shipments: shipmentsOf(ship('a')), invoices: ready([invoice('a', 'EUR', 500)]), brc: ready([autoBrc]),
    }))
    const withoutRow = totals(sources({ shipments: shipmentsOf(ship('a')), invoices: ready([invoice('a', 'EUR', 500)]) }))
    expect(withRow).toEqual([{ currency: 'EUR', total: 500, count: 1 }])
    expect(withRow).toEqual(withoutRow)
  })

  it('a line with no invoiced amount never makes a zero', () => {
    expect(totals(sources({ shipments: shipmentsOf(ship('a')) }))).toEqual([])
  })
})

describe('failed and loading sources', () => {
  const states = (s: MoneySources) => {
    const m = moneyWaiting(s, TODAY)
    return [m.rodtep.state, m.igst.state, m.buyer.state]
  }

  it('a failed source fails only the figures that read it', () => {
    expect(states(sources({ invoices: FAILED }))).toEqual(['ready', 'ready', 'failed'])
    expect(states(sources({ brc: FAILED }))).toEqual(['ready', 'ready', 'failed'])
    expect(states(sources({ igst: FAILED }))).toEqual(['ready', 'failed', 'ready'])
    expect(states(sources({ shipments: FAILED }))).toEqual(['failed', 'ready', 'failed'])
  })

  it('a loading source is loading', () => {
    expect(states(sources({ shipments: LOADING }))).toEqual(['loading', 'ready', 'loading'])
  })
})
