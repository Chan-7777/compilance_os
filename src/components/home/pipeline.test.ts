import { describe, expect, it } from 'vitest'
import { FAILED, LOADING, ready } from '@/components/shipment/loadable'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import type { InvoiceDocument } from '@/lib/invoice-documents'
import type { HomeShipmentRow } from './home-data'
import { homeBuyerLines } from './home-money'
import { pipelineRows } from './pipeline'

const ship = (over: Partial<HomeShipmentRow> = {}): HomeShipmentRow => ({
  id: 's1', name: 'Ship one', date: '2026-10-01', date_source: null, shipping_bill_no: null,
  hs_code: null, shipment_value: null, value_currency: null, rodtep_rate: null, rodtep_match_type: null,
  rodtep_claimed: false, rodtep_claim_status: null, gate_status: 'approved', status: 'pending',
  sanctions_risk: null, ...over,
} as HomeShipmentRow)

const invoice = (shipmentId: string, status = 'issued'): InvoiceDocument => ({
  invoice: { invoiceNumber: 'INV-1', shipmentId, status, currency: 'INR', invoiceDate: '2026-10-01', total: 100 },
  lines: [],
}) as unknown as InvoiceDocument

const run = (
  rows: HomeShipmentRow[], invoices: InvoiceDocument[] = [], brc: BRCRecord[] = [], today = '2026-12-07',
) => pipelineRows(rows, ready(invoices), ready(brc), homeBuyerLines(rows, invoices, brc, today))

describe('pipelineRows (HOME-03)', () => {
  it('names a blocked gate', () => {
    expect(run([ship({ gate_status: 'blocked' })])[0]).toMatchObject({
      stage: 'Checks', blocker: 'Gate blocked', action: { label: 'Open shipment', shipmentId: 's1' },
    })
  })

  it('asks for an invoice once checks pass', () => {
    expect(run([ship()])[0]).toMatchObject({
      stage: 'Docs', blocker: 'No invoice', action: { label: 'Create invoice', view: 'invoices' },
    })
  })

  it('asks for the shipping bill once an invoice exists', () => {
    expect(run([ship()], [invoice('s1')])[0]).toMatchObject({
      stage: 'Customs', blocker: 'No shipping bill', action: { label: 'Open shipment', shipmentId: 's1' },
    })
  })

  it('names the missing LEO date, then the missing EGM date (Phase 9)', () => {
    const billed = { shipping_bill_no: 'SB-1' }
    expect(run([ship(billed)], [invoice('s1')])[0]).toMatchObject({ stage: 'Customs', blocker: 'No LEO date' })
    expect(run([ship({ ...billed, leo_date: '2026-10-02' })], [invoice('s1')])[0])
      .toMatchObject({ stage: 'Shipped', blocker: 'No EGM date' })
  })

  it('sends the unsettled window to the AD bank and prints an overdue badge', () => {
    const unsettled = ship({ shipping_bill_no: 'SB-1', date: '2026-01-10', leo_date: '2026-01-12', egm_date: '2026-01-14' })
    expect(run([unsettled], [invoice('s1')])[0]).toMatchObject({
      stage: 'Realisation', blocker: 'AD bank confirms due date',
    })
    const record = {
      id: 'b1', shipment_id: 's1', invoice_amount: 100, invoice_currency: 'INR', status: 'pending',
      invoice_date: '2025-12-01', ad_confirmed_due_date: '2026-12-01',
    } as unknown as BRCRecord
    expect(run([unsettled], [invoice('s1')], [record])[0].blocker).toBe('Overdue · 6 days')
  })

  it('has no blocker for a pending gate', () => {
    expect(run([ship({ gate_status: 'pending' })])[0]).toMatchObject({ stage: 'Checks', blocker: '—' })
  })

  it('never claims "No invoice" when invoices did not load', () => {
    const [row] = pipelineRows([ship()], FAILED, ready([]), [])
    expect(row.blocker).not.toBe('No invoice')
    expect(row.stage).not.toBe('Docs')
  })

  it('has no stage and no blocker while a source loads', () => {
    expect(pipelineRows([ship({ gate_status: 'blocked' })], LOADING, ready([]), [])[0])
      .toMatchObject({ stage: null, blocker: '—' })
  })

  it('orders as the Shipments list does', () => {
    const rows = [
      ship({ id: 'old', date: '2026-01-01' }),
      ship({ id: 'new', date: '2026-11-01' }),
      ship({ id: 'blocked', gate_status: 'blocked', date: '2025-01-01' }),
    ]
    expect(run(rows).map((r) => r.id)).toEqual(['blocked', 'new', 'old'])
  })
})

describe('closure in Shipments by stage (Phase 9, D-14)', () => {
  const rows = [ship({ id: 'open' }), ship({ id: 'done', edpms_closed_on: '2026-12-01' })]

  it('hides closed shipments unless asked, and then shows only them', () => {
    expect(run(rows).map((r) => r.id)).toEqual(['open'])
    const closed = pipelineRows(rows, ready([]), ready([]), [], true)
    expect(closed).toHaveLength(1)
    expect(closed[0]).toMatchObject({ id: 'done', stage: 'Closed' })
  })

  it('says Ready to close when closure is the current stage', () => {
    const billed = ship({ shipping_bill_no: 'SB-1', leo_date: '2026-10-02', egm_date: '2026-10-03' })
    const realised = { shipment_id: 's1', status: 'realized' } as BRCRecord
    expect(pipelineRows([billed], ready([invoice('s1')]), ready([realised]), [])[0]).toMatchObject({
      stage: 'Closure', blocker: 'Ready to close',
    })
  })
})
