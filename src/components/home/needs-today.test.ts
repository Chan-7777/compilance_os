import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FAILED, LOADING, ready } from '@/components/shipment/loadable'
import { formatDate } from '@/lib/date'
import type { AALicense, EPCGLicense } from '@/lib/licences'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import type { IgstClaimRow } from '@/components/shipment/records'
import type { InvoiceDocument } from '@/lib/invoice-documents'
import type { HomeShipmentRow } from './home-data'
import { needsToday, type NeedsSources } from './needs-today'
import type { ReviewData, ReviewItem, SignOff } from '@/lib/ca-review'

const ship = (over: Partial<HomeShipmentRow>): HomeShipmentRow => ({
  id: 's1', name: 'Ship one', date: '2026-10-01', date_source: null, shipping_bill_no: null,
  hs_code: null, shipment_value: null, value_currency: null, rodtep_rate: null, rodtep_match_type: null,
  rodtep_claimed: false, rodtep_claim_status: null, gate_status: 'approved', status: null,
  sanctions_risk: null, ...over,
} as HomeShipmentRow)

const brc = (over: Partial<BRCRecord>): BRCRecord => ({
  id: 'b1', shipment_id: null, invoice_no: 'INV-1', invoice_amount: 100, invoice_currency: 'INR',
  invoice_date: '2026-09-01', status: 'pending', ...over,
} as unknown as BRCRecord)

const aa = (over: Partial<AALicense>): AALicense => ({
  id: 'a1', license_no: 'AA-1', validity_date: '2027-01-31', export_obligation: 1000,
  export_fulfilled: 400, status: 'active', ...over,
} as AALicense)

const claim = (over: Partial<IgstClaimRow>): IgstClaimRow => ({
  id: 'c1', shipping_bill_no: 'SB-9', refund_status: 'deficiency_memo', igst_paid: 500, ...over,
} as unknown as IgstClaimRow)

const invoice = (number: string, shipmentId: string | null, status = 'issued'): InvoiceDocument =>
  ({ invoice: { invoiceNumber: number, shipmentId, status, currency: 'INR' }, lines: [] }) as unknown as InvoiceDocument

function sources(over: {
  rows?: HomeShipmentRow[]; invoices?: InvoiceDocument[]; igst?: IgstClaimRow[]
  brc?: BRCRecord[]; aa?: AALicense[]; epcg?: EPCGLicense[]; review?: ReviewData
} = {}): NeedsSources {
  return {
    shipments: ready({ rows: over.rows ?? [], figures: new Map() }),
    invoices: ready(over.invoices ?? []),
    igst: ready(over.igst ?? []),
    brc: ready(over.brc ?? []),
    aa: ready(over.aa ?? []),
    epcg: ready(over.epcg ?? []),
    review: ready(over.review ?? { items: [], review: { signoffs: [], comments: [] } }),
  }
}

const TODAY = '2027-01-01'
const NOW = new Date('2027-01-01T06:00:00Z')
const run = (s: NeedsSources, today = TODAY, now = NOW) => needsToday(s, today, now)

// A bill RoDTEP can still file: exported 13 Jan 2026, so due ~13 Jan 2027.
const filingBill = (over: Partial<HomeShipmentRow>) => ship({
  shipping_bill_no: 'SB-1', hs_code: '090111', shipment_value: 100000, value_currency: 'INR',
  rodtep_rate: 1, rodtep_match_type: 'exact', date: '2026-01-13', ...over,
} as Partial<HomeShipmentRow>)

describe('order (D-01)', () => {
  it('puts overdue, then blocked, then dated by days left, then undated', () => {
    const { rows } = run(sources({
      rows: [filingBill({ id: 'f' }), ship({ id: 'g', name: 'Gate', gate_status: 'blocked' })],
      brc: [brc({ shipment_id: null, ad_confirmed_due_date: '2026-12-22' } as Partial<BRCRecord>), brc({ id: 'b2', shipment_id: 'f', status: 'realized' })],
      aa: [aa({ validity_date: '2027-01-06' })],
      invoices: [invoice('INV-7', null)],
    }))
    expect(rows.map((r) => r.kind)).toEqual(['realisation', 'gate', 'licence', 'rodtep', 'invoice', 'closure'])
    expect(rows.map((r) => r.tier)).toEqual([0, 0, 1, 1, 2, 2])
  })

  it('breaks a tie on days by the larger rupee amount and never uses a foreign amount', () => {
    const { rows } = run(sources({
      igst: [],
      aa: [
        aa({ id: 'x', license_no: 'SMALL', export_obligation: 10, export_fulfilled: 0 }),
        aa({ id: 'y', license_no: 'BIG', export_obligation: 20, export_fulfilled: 0 }),
      ],
    }))
    expect(rows.map((r) => r.key)).toEqual(['aa:y', 'aa:x'])

    const gates = run(sources({
      rows: [
        ship({ id: 'usd', gate_status: 'blocked', shipment_value: 1000000, value_currency: 'USD' }),
        ship({ id: 'inr', gate_status: 'blocked', shipment_value: 10, value_currency: 'INR' }),
        ship({ id: 'none', gate_status: 'blocked' }),
      ],
    })).rows
    expect(gates.map((r) => r.key)).toEqual(['gate:inr', 'gate:usd', 'gate:none'])
  })

  it('puts fewer days left first even when the later row is worth more', () => {
    const { rows } = run(sources({
      aa: [
        aa({ id: 'late', validity_date: '2027-01-20', export_obligation: 9999999 }),
        aa({ id: 'soon', validity_date: '2027-01-05', export_obligation: 1000 }),
      ],
    }))
    expect(rows.map((r) => r.key)).toEqual(['aa:soon', 'aa:late'])
  })
})

describe('the unsettled realisation window (D-02)', () => {
  const windowRows = [
    ship({ id: 'w1', shipping_bill_no: 'SB-1', date: '2025-12-01' }),
    ship({ id: 'w2', shipping_bill_no: 'SB-2', date: '2026-03-01' }),
  ]

  it('is one undated row that never says Overdue, even long after both dates', () => {
    const { rows } = run(sources({ rows: windowRows }), '2028-01-01', new Date('2028-01-01T06:00:00Z'))
    const asked = rows.filter((r) => r.kind === 'realisation')
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({
      tier: 2, daysLeft: null, inrAmount: null,
      sentence: 'Confirm the due date with your AD bank for 2 buyer payments.',
    })
    expect(rows.some((r) => /overdue/i.test(r.sentence))).toBe(false)
  })

  it('ranks a passed AD-confirmed date as overdue', () => {
    const { rows } = run(sources({
      brc: [brc({ invoice_date: '2025-12-01', ad_confirmed_due_date: '2026-12-01' } as Partial<BRCRecord>)],
    }))
    expect(rows[0]).toMatchObject({ kind: 'realisation', tier: 0, daysLeft: -31 })
  })
})

describe('realisation outside the window', () => {
  const due = (date: string, over: Partial<BRCRecord> = {}) =>
    run(sources({ brc: [brc({ ad_confirmed_due_date: date, ...over } as Partial<BRCRecord>)] })).rows

  it('shows on-track records only within 30 days', () => {
    expect(due('2027-01-31')[0]).toMatchObject({ tier: 1, daysLeft: 30, sentence: 'Buyer payment for INV-1: 30 days left.' })
    expect(due('2027-02-01')).toEqual([])
  })

  it('leaves out realised records and unexported shipments', () => {
    expect(due('2026-12-01', { status: 'realized' })).toEqual([])
    expect(run(sources({ rows: [ship({})] })).rows).toEqual([])
  })

  it('opens BRC / FIRC for an unlinked overdue record', () => {
    expect(due('2026-12-31')[0].action).toEqual({ label: 'Open BRC / FIRC', view: 'brc-firc' })
  })
})

describe('RoDTEP filing', () => {
  it('is one row for all filing-ready bills, dated by the earliest', () => {
    const { rows } = run(sources({
      rows: [
        filingBill({ id: 'a', date: '2026-03-01' }),
        filingBill({ id: 'b', date: '2026-01-13' }),
        filingBill({ id: 'c', date: '2026-05-01' }),
      ],
      brc: ['a', 'b', 'c'].map((id) => brc({ id: `r-${id}`, shipment_id: id, status: 'realized' })),
    }))
    // The same bills are also ready to close (Phase 9).
    expect(rows.filter((r) => r.kind === 'rodtep')).toHaveLength(1)
    expect(rows[0].sentence.split(String.fromCharCode(160)).join(' ')).toBe(
      `RoDTEP filing for 3 shipping bills: file by ~${formatDate('2027-01-13')} (est. from shipment date).`,
    )
    expect(rows[0]).toMatchObject({ tier: 1, inrAmount: 3000 })
  })

  it('keeps a passed estimate dated and never calls it Overdue', () => {
    const { rows } = run(sources({
      rows: [filingBill({ id: 'a', date: '2025-06-10' })],
      brc: [brc({ shipment_id: 'a', status: 'realized' })],
    }))
    expect(rows[0].tier).toBe(1)
    expect(rows[0].sentence).toContain('est. date passed')
    expect(rows[0].sentence).not.toMatch(/overdue/i)
  })

  it('gives no row for exports after the notified window', () => {
    const { rows } = run(sources({
      rows: [filingBill({ id: 'a', date: '2027-01-02' })],
      brc: [brc({ shipment_id: 'a', status: 'realized' })],
    }), '2027-01-05', new Date('2027-01-05T06:00:00Z'))
    expect(rows.filter((r) => r.kind === 'rodtep')).toEqual([])
  })
})

describe('licences', () => {
  it('shows an open licence near validity with the percent met', () => {
    const { rows } = run(sources({ aa: [aa({ validity_date: '2027-01-31' })] }))
    expect(rows[0]).toMatchObject({ tier: 1, daysLeft: 30, action: { label: 'Open AA & EPCG', view: 'license-tracker' } })
    expect(rows[0].sentence).toContain('export obligation 40% met')
  })

  it('says the percent is the typed rupee figure, not a sum of linked shipments (D-16)', () => {
    const { rows } = run(sources({ aa: [aa({ validity_date: '2027-01-31' })] }))
    expect(rows[0].sentence).toContain('export obligation 40% met as entered')
  })

  it('puts a passed validity in the first tier', () => {
    expect(run(sources({ aa: [aa({ validity_date: '2026-12-31' })] })).rows[0]).toMatchObject({ tier: 0, daysLeft: -1 })
  })

  it('leaves out closed and fully met licences', () => {
    for (const status of ['fulfilled', 'surrendered', 'expired'] as const) {
      // Past validity too: an open licence would show, a closed one must not.
      expect(run(sources({ aa: [aa({ status, validity_date: '2026-12-31' })] })).rows).toEqual([])
    }
    expect(run(sources({ epcg: [aa({ status: 'defaulted' as never }) as unknown as EPCGLicense] })).rows).toEqual([])
    expect(run(sources({ aa: [aa({ export_fulfilled: 1000 })] })).rows).toEqual([])
  })

  it('prints no percent when no export obligation is recorded', () => {
    expect(run(sources({ aa: [aa({ export_obligation: null })] })).rows[0].sentence).not.toContain('%')
  })

  it('counts the validity day itself as 0 days left in India', () => {
    const tz = process.env.TZ
    process.env.TZ = 'Asia/Kolkata'
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-30T19:00:00Z'))
    const { rows } = needsToday(sources({ aa: [aa({ validity_date: '2027-01-31' })] }))
    vi.useRealTimers()
    process.env.TZ = tz
    expect(rows[0]).toMatchObject({ tier: 1, daysLeft: 0 })
  })
})

describe('IGST, gate and invoices', () => {
  beforeEach(() => vi.useRealTimers())
  afterEach(() => vi.useRealTimers())

  it('blocks on a deficiency memo only', () => {
    const { rows } = run(sources({ igst: [claim({}), claim({ id: 'c2', refund_status: 'filed' })] }))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ tier: 0, kind: 'igst', inrAmount: 500 })
    expect(rows[0].sentence).toContain('SB-9')
  })

  it('names a blocked shipment', () => {
    expect(run(sources({ rows: [ship({ gate_status: 'blocked' })] })).rows[0]).toMatchObject({
      sentence: 'Compliance check blocked on Ship one.',
      action: { label: 'Open shipment', shipmentId: 's1' },
    })
  })

  it('names one unlinked invoice, groups several and ignores cancelled ones', () => {
    expect(run(sources({ invoices: [invoice('INV-7', null), invoice('X', null, 'cancelled')] })).rows[0].sentence)
      .toBe('Invoice INV-7 is not linked to a shipment.')
    expect(run(sources({ invoices: ['1', '2', '3'].map((n) => invoice(n, null)) })).rows.map((r) => r.sentence))
      .toEqual(['3 invoices are not linked to a shipment.'])
  })
})

describe('sources', () => {
  it('reports pending and failed sources and keeps rows from the rest', () => {
    const base = sources({ igst: [claim({})] })
    const out = run({ ...base, aa: FAILED, epcg: LOADING })
    expect(out.pending).toBe(true)
    expect(out.failed).toEqual(['aa'])
    expect(out.rows.map((r) => r.kind)).toEqual(['igst'])
  })
})

describe('accountant asked for a fix (06-08, D-10)', () => {
  const items: ReviewItem[] = [
    { type: 'invoice', id: 'i1', label: 'invoice INV-1', shipmentId: 's1' },
    { type: 'brc', id: 'b1', label: 'FIRC F-1', shipmentId: null },
  ]
  const fix = (over: Partial<SignOff> = {}): SignOff => ({
    id: 'x', ca_company_id: 'f1', ca_display_name: 'Rao & Co', item_type: 'invoice', item_id: 'i1',
    status: 'needs_fix', comment: 'Wrong HS code', signed_at: '2026-12-01T00:00:00Z',
    changed_at: null, changed_by_name: null, ...over,
  })
  const rows = (...signoffs: SignOff[]) =>
    run(sources({ review: { items, review: { signoffs, comments: [] } } })).rows

  it('is one sentence with one button that opens the item', () => {
    expect(rows(fix())).toEqual([{
      key: 'review:f1:invoice:i1', kind: 'review', tier: 0, daysLeft: null, inrAmount: null,
      sentence: 'Rao & Co asked for a fix on invoice INV-1: Wrong HS code',
      action: { label: 'Open', shipmentId: 's1' },
    }])
    expect(rows(fix({ item_type: 'brc', item_id: 'b1' }))[0].action).toEqual({ label: 'Open', view: 'brc-firc' })
  })

  it('cuts a long comment to 80 characters', () => {
    expect(rows(fix({ comment: 'a'.repeat(81) }))[0].sentence.endsWith(`: ${'a'.repeat(80)}\u2026`)).toBe(true)
  })

  it('goes once the item changed or the firm signed it off', () => {
    expect(rows(fix({ changed_at: '2026-12-02T00:00:00Z' }))).toEqual([])
    expect(rows(fix(), fix({ id: 'y', status: 'signed', signed_at: '2026-12-03T00:00:00Z' }))).toEqual([])
  })

  it('keeps one row per firm, whether or not the firm is still linked', () => {
    expect(rows(fix(), fix({ ca_company_id: 'gone', ca_display_name: 'Old Firm' })).map(r => r.key))
      .toEqual(['review:f1:invoice:i1', 'review:gone:invoice:i1'])
  })

  it('ranks with the blocked rows, above dated ones', () => {
    const s = sources({
      rows: [filingBill({})],
      review: { items, review: { signoffs: [fix()], comments: [] } },
    })
    expect(run(s).rows.slice(0, 2).map(r => r.kind)).toEqual(['review', 'rodtep'])
  })

  it('names a failed review read and keeps the other rows', () => {
    const out = run({ ...sources({ igst: [claim({})] }), review: FAILED })
    expect(out.rows.map(r => r.kind)).toEqual(['igst'])
    expect(out.failed).toEqual(['review'])
  })
})

describe('ready to close (Phase 9, D-15)', () => {
  const realised = (id: string) => brc({ id: `r-${id}`, shipment_id: id, status: 'realized' })
  const closure = (s: NeedsSources) => needsToday(s, '2026-12-14').rows.filter((r) => r.kind === 'closure')

  it('one ready shipment opens that shipment, undated and with no amount', () => {
    expect(closure(sources({ rows: [ship({ shipping_bill_no: '7203451' })], brc: [realised('s1')] }))).toEqual([{
      key: 'closure', kind: 'closure', tier: 2, daysLeft: null, inrAmount: null,
      sentence: 'Buyer payment realised for shipping bill 7203451: once your bank closes the EDPMS entry, mark it closed.',
      action: { label: 'Open shipment', shipmentId: 's1' },
    }])
  })

  it('several give one row with the count', () => {
    const rows = [ship({ shipping_bill_no: '1' }), ship({ id: 's2', shipping_bill_no: '2' })]
    const [row] = closure(sources({ rows, brc: [realised('s1'), realised('s2')] }))
    expect(row.sentence).toContain('for 2 shipping bills')
    expect(row.action).toEqual({ label: 'Open Shipments', view: 'shipments' })
  })

  it('no row when closed, unbilled, unrealised or a source is not ready', () => {
    const rows = [ship({ shipping_bill_no: '1', edpms_closed_on: '2026-12-01' }), ship({ id: 's2' }), ship({ id: 's3', shipping_bill_no: '3' })]
    expect(closure(sources({ rows, brc: [realised('s1'), realised('s2')] }))).toEqual([])
    const ok = sources({ rows: [ship({ shipping_bill_no: '1' })], brc: [realised('s1')] })
    expect(closure({ ...ok, brc: LOADING })).toEqual([])
    expect(closure({ ...ok, shipments: FAILED })).toEqual([])
  })
})
