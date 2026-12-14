// 06-09 CA-04. Every expected value is worked out by hand from the canonical rules.
import { describe, it, expect } from 'vitest'
import { clientAttention, filterCounts, type ClientInput } from './ca-home'
import { unclaimedRodtepInr } from '@/lib/rodtep-claims'
import { NO_REVIEW, type ReviewItem, type SignOff } from '@/lib/ca-review'
import type { HomeShipmentRow } from '@/components/home/home-data'
import type { BRCRecord } from '@/components/ds/brc-view-model'

const TODAY = '2026-12-08'
const FIRM = 'firm'

const ship = (id: string, over: Partial<HomeShipmentRow> = {}): HomeShipmentRow => ({
  id, name: `Order ${id}`, date: '2026-09-01', date_source: 'entered', shipping_bill_no: null,
  hs_code: '72081000', shipment_value: 1_000_000, value_currency: 'INR', rodtep_rate: 2,
  rodtep_match_type: 'exact', rodtep_claimed: false, rodtep_claim_status: 'unclaimed',
  gate_status: 'pending', status: 'pending', sanctions_risk: null, ...over,
})

// An AD-confirmed due date fixes the due date, so each state is exact.
const record = (id: string, due: string | null, over: Partial<BRCRecord> = {}): BRCRecord => ({
  id, shipment_id: null, document_type: 'brc', document_no: null, invoice_no: id, invoice_date: '2026-09-01',
  invoice_amount: 1000, invoice_currency: 'USD', realized_amount: null, realized_currency: null,
  realization_date: null, bank_name: null, ad_code: null, status: 'pending', notes: null,
  ad_extended_due_date: null, ad_confirmed_due_date: due, created_at: '2026-09-02', ...over,
})

const input = (over: Partial<ClientInput> = {}): ClientInput => ({
  scope: 2, shipments: { rows: [], figures: new Map() }, invoices: [], brc: [],
  review: { review: NO_REVIEW, items: [] }, ...over,
})
const attention = (over: Partial<ClientInput> = {}) => clientAttention(input(over), FIRM, TODAY)
const labels = (list: { label: string }[] | 'not_shared') => (list === 'not_shared' ? list : list.map(i => i.label))

const lines = [
  record('due-today', '2026-12-08'),
  record('due-30', '2027-01-07'),
  record('due-31', '2027-01-08'),
  record('late', '2026-12-01'),
  record('very-late', '2025-11-01'),
  // Inside the unsettled window with no AD date: confirm_with_ad.
  record('ask-ad', null, { invoice_date: '2026-01-10' }),
  record('no-date', null, { invoice_date: null }),
  record('paid', '2026-12-10', { status: 'realized', realized_amount: 1000, realized_currency: 'USD' }),
]

describe('buyer deadlines', () => {
  it('within 30 days takes on-track lines from 0 to 30 days only, soonest first', () => {
    expect(labels(attention({ brc: lines }).deadlines)).toEqual(['due-today', 'due-30'])
  })

  it('overdue takes overdue and advance-or-LC-only, never confirm-with-AD or realised', () => {
    expect(labels(attention({ brc: lines }).overdue)).toEqual(['late', 'very-late'])
  })

  it('next deadline is the nearest on-track line, however far, else null', () => {
    expect(attention({ brc: lines }).nextDeadline).toMatchObject({ label: 'due-today', days: 0 })
    expect(attention({ brc: [record('far', '2027-03-01')] }).nextDeadline).toMatchObject({ label: 'far', days: 83 })
    expect(attention({ brc: [record('late', '2026-12-01')] }).nextDeadline).toBeNull()
  })

  it('a line opens its shipment, or BRC/FIRC when it has none', () => {
    const a = attention({
      shipments: { rows: [ship('s1', { shipping_bill_no: 'SB-1' })], figures: new Map() },
      brc: [record('r1', '2026-12-18', { shipment_id: 's1' }), record('r2', '2026-12-20')],
    })
    expect(a.deadlines).toMatchObject([
      { label: 'Order s1', screen: 'shipments', shipmentId: 's1' },
      { label: 'r2', screen: 'brc-firc', shipmentId: null },
    ])
  })
})

describe('checks, sign-off and money', () => {
  const rows = [ship('a', { gate_status: 'blocked' }), ship('b', { gate_status: 'approved', shipping_bill_no: 'SB-b' })]

  it('failed checks are the blocked shipments', () => {
    const a = attention({ shipments: { rows, figures: new Map() } })
    expect(a.shipmentCount).toBe(2)
    expect(a.failedChecks).toEqual([{ key: 'gate:a', label: 'Order a', screen: 'shipments', shipmentId: 'a' }])
  })

  it('to sign off includes unsigned, needs-fix and changed items, not signed ones', () => {
    const item = (id: string, over: Partial<ReviewItem> = {}): ReviewItem =>
      ({ type: 'igst', id, label: id, shipmentId: null, ...over })
    const signed = (id: string, over: Partial<SignOff> = {}) => ({
      id: `so-${id}`, ca_company_id: FIRM, item_type: 'igst', item_id: id, status: 'signed',
      signed_at: '2026-12-01', changed_at: null, ...over,
    }) as SignOff
    const a = attention({
      review: {
        items: [item('new'), item('fix'), item('changed'), item('ok'), item('inv', { type: 'invoice', shipmentId: 'a' })],
        review: {
          comments: [],
          signoffs: [signed('fix', { status: 'needs_fix' }), signed('changed', { changed_at: '2026-12-02' }), signed('ok'),
            signed('inv', { item_type: 'invoice', ca_company_id: 'other-firm' })],
        },
      },
    })
    expect(labels(a.toSignOff)).toEqual(['new', 'fix', 'changed', 'inv'])
    expect(a.toSignOff).toMatchObject([
      { screen: 'igst-tracker', shipmentId: null }, {}, {}, { screen: 'shipments', shipmentId: 'a' },
    ])
  })

  it('unclaimed RoDTEP is unclaimedRodtepInr for the same rows', () => {
    const a = attention({ shipments: { rows, figures: new Map() } })
    expect(a.unclaimedRodtepInr).toBe(20_000)
    expect(unclaimedRodtepInr(rows, new Map()).totalInr).toBe(20_000)
  })
})

describe('old scope and EDPMS', () => {
  it('scope 1 is not shared, never zero; shipments and checks still count', () => {
    const a = attention({ scope: 1, shipments: { rows: [ship('a', { gate_status: 'blocked' })], figures: new Map() }, brc: lines })
    expect([a.toSignOff, a.deadlines, a.overdue, a.nextDeadline]).toEqual(Array(4).fill('not_shared'))
    expect(a.shipmentCount).toBe(1)
    expect(a.failedChecks).toHaveLength(1)
  })

  it('Open EDPMS lists billed, unclosed shipments, under scope 1 too (D-16)', () => {
    const shipments = { rows: [
      ship('a', { shipping_bill_no: '1' }),
      ship('b', { shipping_bill_no: '2', edpms_closed_on: '2026-12-01' }),
      ship('c'),
    ], figures: new Map() }
    for (const scope of [1, 2]) {
      const a = attention({ scope, shipments })
      expect(a.edpms).toEqual([{ key: 'edpms:a', label: 'Order a', screen: 'shipments', shipmentId: 'a' }])
      expect(filterCounts([a, null]).edpms).toBe(1)
    }
  })

  it('counts clients, not items; not-shared and failed clients match no filter', () => {
    const busy = attention({ brc: lines, shipments: { rows: [ship('a', { gate_status: 'blocked' })], figures: new Map() } })
    const old = attention({ scope: 1, brc: lines })
    expect(filterCounts([busy, old, null])).toEqual({
      all: 3, sign_off: 0, failed: 1, deadlines: 1, overdue: 1, edpms: 0,
    })
  })
})
