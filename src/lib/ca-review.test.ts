import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

import { itemSignoffs, reviewItems, reviewState, toSignOff, type SignOff } from './ca-review'

const sign = (over: Partial<SignOff>): SignOff => ({
  id: 's', ca_company_id: 'f1', ca_display_name: 'Rao & Co', item_type: 'igst', item_id: 'g1',
  status: 'signed', comment: null, signed_at: '2026-12-01T10:00:00Z', changed_at: null, changed_by_name: null,
  ...over,
})

const items = reviewItems({
  shipments: [{ id: 'sh1', shippingBillNo: 'SB-1' }, { id: 'sh2' }],
  invoices: [
    { id: 'i1', status: 'issued', invoiceNumber: 'INV-0012', shipmentId: 'sh1' },
    { id: 'i2', status: 'draft', invoiceNumber: null },
    { id: 'i3', status: 'cancelled', invoiceNumber: 'INV-0001' },
  ],
  igst: [{ id: 'g1', shipment_id: 'sh1', shipping_bill_no: 'SB-1' }],
  brc: [{ id: 'b1', shipment_id: null, document_type: 'FIRC', document_no: 'F-9' }],
  checklist: [{ id: 'c1', country_code: 'EU' }],
})

describe('reviewItems', () => {
  it('lists issued invoices, claims, bank records, billed shipments and checklists only', () => {
    expect(items.map(i => `${i.type}:${i.id}:${i.shipmentId}`)).toEqual([
      'invoice:i1:sh1', 'igst:g1:sh1', 'brc:b1:null', 'rodtep:sh1:sh1', 'checklist:c1:null',
    ])
    expect(items.map(i => i.label)).toEqual([
      'invoice INV-0012', 'IGST claim SB-1', 'FIRC F-9', 'RoDTEP claim SB-1', 'checklist for EU',
    ])
  })
})

describe('reviewState', () => {
  const igst = items[1]
  it.each([
    ['to_sign_off', []],
    ['signed', [sign({})]],
    ['changed', [sign({ changed_at: '2026-12-02T00:00:00Z' })]],
    ['needs_fix', [sign({ status: 'needs_fix' })]],
    ['changed', [sign({ status: 'needs_fix', changed_at: '2026-12-02T00:00:00Z' })]],
  ])('is %s', (want, signoffs) => {
    expect(reviewState(igst, signoffs as SignOff[], 'f1')).toBe(want)
  })

  it('takes the latest row of one firm and keeps firms apart', () => {
    const rows = [
      sign({ id: 'new', signed_at: '2026-12-03T00:00:00Z' }),
      sign({ id: 'old', status: 'needs_fix', signed_at: '2026-12-01T00:00:00Z' }),
      sign({ id: 'other', ca_company_id: 'f2', status: 'needs_fix', signed_at: '2026-12-09T00:00:00Z' }),
    ]
    expect(reviewState(igst, rows, 'f1')).toBe('signed')
    expect(reviewState(igst, rows, 'f2')).toBe('needs_fix')
    expect(itemSignoffs(igst, rows, 'f1').map(r => r.id)).toEqual(['new', 'old'])
  })
})

describe('toSignOff', () => {
  it('is every item without a current signature from this firm; rows of deleted items add nothing', () => {
    const rows = [
      sign({}),
      sign({ item_type: 'brc', item_id: 'b1', status: 'needs_fix' }),
      sign({ item_type: 'invoice', item_id: 'i1', changed_at: '2026-12-02T00:00:00Z' }),
      sign({ item_type: 'checklist', item_id: 'c1', ca_company_id: 'f2' }),
      sign({ item_type: 'igst', item_id: 'gone', status: 'needs_fix' }),
    ]
    expect(toSignOff(items, rows, 'f1').map(i => i.id)).toEqual(['i1', 'b1', 'sh1', 'c1'])
  })
})
