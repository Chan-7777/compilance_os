import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// The model is pure: if any module in its tree imports the database client or
// the API module, these factories throw and the test file fails to load (D-13).
vi.mock('@/lib/supabase', () => {
  throw new Error('the BRC view model must not import the database client')
})
vi.mock('@/lib/api', () => {
  throw new Error('the BRC view model must not import the API module')
})

import { realisationDue, realisationStatus } from '@/lib/brc'
import { NBSP, NO_VALUE } from '@/lib/glyphs'
import { MERIDIAN } from './demo-data'
import {
  BLANK_FORM,
  REALISATION_NOTE,
  RESTRICTED_NOTE,
  brcStats,
  deadlineFor,
  deadlineBadge,
  formFromRecord,
  localToday,
  normaliseStatus,
  pickInvoice,
  pickShipment,
  recordLabel,
  shipmentOptionLabel,
  invoiceOptionLabel,
  invoicedFigure,
  linkedInvoiceFromJoin,
  toInvoiceOption,
  usableInvoiceOptions,
  toRecordInput,
  validateForm,
  type BRCForm,
  type BRCRecord,
  type BRCShipment,
} from './brc-view-model'

const ASOF = '2026-10-30'

function rec(over: Partial<BRCRecord> = {}): BRCRecord {
  return {
    id: 'r1',
    shipment_id: null,
    document_type: 'brc',
    document_no: null,
    invoice_no: 'INV-1',
    invoice_date: '2026-07-01',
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
    created_at: '2026-07-01',
    ...over,
  }
}

function ship(over: Partial<BRCShipment> = {}): BRCShipment {
  return {
    id: 's1',
    name: 'Shipment one',
    date: '2026-06-20',
    shipping_bill_no: '7203451',
    shipment_value: 5000,
    value_currency: 'USD',
    date_source: 'shipping_bill',
    ...over,
  }
}

const merRecords = MERIDIAN.brc.records as unknown as BRCRecord[]
const merShipments = MERIDIAN.brc.shipments as unknown as BRCShipment[]

describe('normaliseStatus', () => {
  it('shows a row saved as overdue as pending and leaves the others alone', () => {
    expect(normaliseStatus('overdue')).toBe('pending')
    expect(normaliseStatus('pending')).toBe('pending')
    expect(normaliseStatus('partial')).toBe('partial')
    expect(normaliseStatus('realized')).toBe('realized')
  })
})

describe('deadlineFor', () => {
  it('matches the live computation for a row linked to a shipping-bill shipment', () => {
    const s = ship({ id: 's1', date: '2026-06-20', date_source: 'shipping_bill' })
    const r = rec({ shipment_id: 's1', invoice_date: '2026-07-01' })
    const got = deadlineFor(r, [s], ASOF)
    const due = realisationDue({
      invoiceDate: '2026-07-01', invoiceCurrency: 'USD', settlementCurrency: 'INR',
      shipmentDate: '2026-06-20', shipmentDateSource: 'shipping_bill',
      adExtendedDueDate: null, adConfirmedDueDate: null,
    })
    expect(got.due).toEqual(due)
    expect(got.state).toEqual(realisationStatus(due, false, ASOF))
    expect(got.due?.basisSource).toBe('shipping_bill')
    expect(got.due?.basisDate).toBe('2026-06-20')
  })

  it('matches the live computation for an entered-date shipment', () => {
    const s = ship({ id: 's2', date: '2026-08-02', shipping_bill_no: null, date_source: 'entered' })
    const got = deadlineFor(rec({ shipment_id: 's2' }), [s], ASOF)
    expect(got.due?.basisSource).toBe('entered')
    expect(got.due?.basisDate).toBe('2026-08-02')
  })

  it('estimates from the invoice date with no shipment, and when the linked shipment is not in the list', () => {
    const none = deadlineFor(rec(), [], ASOF)
    expect(none.due?.basisSource).toBe('invoice')
    expect(none.due?.basisDate).toBe('2026-07-01')
    const missing = deadlineFor(rec({ shipment_id: 'gone' }), [ship()], ASOF)
    expect(missing.due?.basisSource).toBe('invoice')
  })

  it('treats a realised row as realised whatever the dates say', () => {
    const got = deadlineFor(rec({ status: 'realized', invoice_date: '2024-01-01' }), [], ASOF)
    expect(got.state.status).toBe('realised')
  })

  it('uses the AD bank dates', () => {
    const got = deadlineFor(rec({ ad_extended_due_date: '2026-11-14' }), [], ASOF)
    expect(got.due?.dueSource).toBe('ad_extended')
    expect(got.state.daysToDue).toBe(15)
  })
})

describe('deadlineBadge', () => {
  const badge = (status: Parameters<typeof deadlineBadge>[0]['status'], daysToDue: number | null) =>
    deadlineBadge({ status, daysToDue, restrictedFrom: null })

  it('is amber for confirm and for 30 days or fewer, with singular and plural', () => {
    expect(badge('confirm_with_ad', 60)).toEqual({ text: 'Confirm with your AD bank', tone: 'warning' })
    expect(badge('on_track', 0)).toEqual({ text: 'Due today', tone: 'warning' })
    expect(badge('on_track', 1)).toEqual({ text: '1 day left', tone: 'warning' })
    expect(badge('on_track', 30)).toEqual({ text: '30 days left', tone: 'warning' })
  })

  it('has no badge for realised rows, rows more than 30 days out and unknown rows', () => {
    expect(badge('realised', null)).toBeNull()
    expect(badge('on_track', 31)).toBeNull()
    expect(badge('unknown', null)).toBeNull()
  })

  it('is red for overdue and for over one year, with singular and plural', () => {
    expect(badge('overdue', -1)).toEqual({ text: 'Overdue · 1 day', tone: 'danger' })
    expect(badge('overdue', -107)).toEqual({ text: 'Overdue · 107 days', tone: 'danger' })
    expect(badge('advance_or_lc_only', -375)).toEqual({
      text: 'Overdue over 1 year: further exports only against full advance or irrevocable LC',
      tone: 'danger',
    })
  })
})

describe('brcStats', () => {
  const four = (loading: boolean, shipmentsLoading: boolean, records: BRCRecord[] = [], shipments: BRCShipment[] = []) =>
    brcStats(records, shipments, { loading, shipmentsLoading }, ASOF)

  it('returns the four stats in order', () => {
    expect(four(false, false).map(s => s.label)).toEqual([
      'Total invoiced', 'Fully realised', 'Pending / partial', 'Past realisation deadline',
    ])
  })

  it('waits on all four while records load, with no sub-line', () => {
    const stats = four(true, false)
    expect(stats.every(s => s.waiting)).toBe(true)
    expect(stats.every(s => s.sub === undefined)).toBe(true)
  })

  it('waits only on the deadline stat while shipments load', () => {
    const stats = four(false, true, [rec()])
    expect(stats.map(s => s.waiting)).toEqual([false, false, false, true])
  })

  it('gives one value per currency in alphabetical order, never summed', () => {
    const stats = four(false, false, [
      rec({ id: 'a', invoice_amount: 27650, invoice_currency: 'EUR' }),
      rec({ id: 'b', invoice_amount: 12000, invoice_currency: 'USD' }),
    ])
    expect(stats[0].values).toEqual(['EUR 27,650', 'USD 12,000'])
  })

  it('does not convert or add across currencies even when the amounts look alike', () => {
    const stats = four(false, false, [
      rec({ id: 'a', invoice_amount: 100, invoice_currency: 'USD' }),
      rec({ id: 'b', invoice_amount: 100, invoice_currency: 'EUR' }),
      rec({ id: 'c', invoice_amount: 50, invoice_currency: 'USD' }),
    ])
    expect(stats[0].values).toEqual(['EUR 100', 'USD 150'])
  })

  it('prints an INR total in lakh and crore form with a no-break space', () => {
    const stats = four(false, false, [rec({ invoice_amount: 10340000, invoice_currency: 'INR' })])
    expect(stats[0].values).toEqual([`₹1.03${NBSP}Cr`])
  })

  it('uses 1 invoice and N invoices', () => {
    expect(four(false, false, [rec()])[0].sub?.text).toBe('1 invoice')
    expect(four(false, false, [rec(), rec({ id: 'r2' })])[0].sub?.text).toBe('2 invoices')
    expect(four(false, false, [])[0].sub?.text).toBe('0 invoices')
  })

  it('shows the no-value dash, never zero, when nothing has an amount', () => {
    const stats = four(false, false, [])
    expect(stats[0].values).toEqual([NO_VALUE])
    expect(stats[1].values).toEqual([NO_VALUE])
    expect(stats[1].sub?.text).toBe('0 realised')
  })

  it('counts a realised row with no amount instead of filling it in', () => {
    const stats = four(false, false, [
      rec({ id: 'a', status: 'realized', realized_amount: 400000, realized_currency: 'INR' }),
      rec({ id: 'b', status: 'realized', realized_amount: null, invoice_amount: 9999 }),
    ])
    expect(stats[1].values).toEqual([`₹4${NBSP}L`])
    expect(stats[1].sub?.text).toBe('2 realised · 1 with no amount recorded')
  })

  it('totals a realised amount in its own currency, INR when none is recorded', () => {
    const stats = four(false, false, [
      rec({ id: 'a', status: 'realized', realized_amount: 1000, realized_currency: null }),
      rec({ id: 'b', status: 'realized', realized_amount: 500, realized_currency: 'USD' }),
    ])
    expect(stats[1].values).toEqual(['₹1,000', 'USD 500'])
  })

  it('counts pending and partial rows only', () => {
    const stats = four(false, false, [
      rec({ id: 'a', status: 'pending' }),
      rec({ id: 'b', status: 'partial' }),
      rec({ id: 'c', status: 'realized', realized_amount: 1 }),
    ])
    expect(stats[2].values).toEqual(['2'])
    expect(stats[2].sub?.text).toBe('awaiting realisation')
  })

  it('reports none overdue in success tone when nothing is past due', () => {
    const stats = four(false, false, [rec({ invoice_date: '2026-10-01' })])
    expect(stats[3].values).toEqual(['0'])
    expect(stats[3].sub).toEqual({ text: 'none overdue', tone: 'success' })
  })

  it('reports action required in danger tone, with the AD bank count when there is one', () => {
    const stats = four(false, false, [
      rec({ id: 'a', invoice_date: '2025-10-20' }),
      rec({ id: 'b', invoice_date: '2025-01-24' }),
      rec({ id: 'c', invoice_date: '2026-02-12' }),
    ])
    expect(stats[3].values).toEqual(['2'])
    expect(stats[3].sub).toEqual({ text: 'action required · 1 to confirm with your AD bank', tone: 'danger' })
  })

  it('adds the AD bank count after none overdue', () => {
    const stats = four(false, false, [rec({ invoice_date: '2026-02-12' })])
    expect(stats[3].sub).toEqual({ text: 'none overdue · 1 to confirm with your AD bank', tone: 'success' })
  })
})

describe('shipmentOptionLabel', () => {
  it('joins name, date and shipping bill with a middle dot', () => {
    expect(shipmentOptionLabel(ship({ name: 'Antwerp bars', date: '2026-10-06T00:00:00Z', shipping_bill_no: '7311290' })))
      .toBe('Antwerp bars · 6 Oct 2026 · SB 7311290')
    expect(shipmentOptionLabel(ship({ name: 'Antwerp bars', date: '2026-10-06', shipping_bill_no: null })))
      .toBe('Antwerp bars · 6 Oct 2026')
  })
})

// HR-9, HR-10. These two literals are the wording the live tracker carried at
// 95fd274, before the tracker became a container around this view (plan 02.1-10).
// The tracker file no longer holds the text, so the check that compared the two
// files now pins the words here, and the live container's own test shows them on
// screen. Changing a character below is a decision for the lawyer, not a refactor.
const PINNED_REALISATION_NOTE =
  'For exports from 1 Oct 2026, proceeds must be realised within 9 months of shipment (12 months where invoiced or settled in rupees), under FEMA 23(R)/2026-RB as amended on 22 Sep 2026. Earlier exports keep the period in force when they were shipped. For exports between 14 Nov 2025 and 4 Jun 2026 the period is not settled, so both dates are shown until your AD bank confirms the due date. Your AD bank can extend the period; enter its new date on the record.'
const PINNED_RESTRICTED_NOTE =
  'If proceeds stay unrealised more than one year past the due date, further exports may be made only against full advance payment or an irrevocable letter of credit.'

describe('regulatory wording (HR-9, HR-10)', () => {
  it('REALISATION_NOTE is the wording the tracker carried, character for character, without the Note: prefix', () => {
    expect(REALISATION_NOTE).toBe(PINNED_REALISATION_NOTE)
    expect(REALISATION_NOTE.startsWith('For exports from 1 Oct 2026')).toBe(true)
    expect(REALISATION_NOTE).not.toMatch(/^Note:/)
  })

  it('RESTRICTED_NOTE is the over-one-year sentence the tracker carried, character for character', () => {
    expect(RESTRICTED_NOTE).toBe(PINNED_RESTRICTED_NOTE)
  })
})

describe('Meridian BRC demo data', () => {
  const states = merRecords.map(r => deadlineFor(r, merShipments, MERIDIAN.brc.asOf))

  it('is evaluated at the fixed date 2026-10-30', () => {
    expect(MERIDIAN.brc.asOf).toBe('2026-10-30')
  })

  it('has a row in every realisation state', () => {
    const statuses = states.map(s => s.state.status)
    expect(statuses).toContain('realised')
    expect(statuses).toContain('confirm_with_ad')
    expect(statuses).toContain('overdue')
    expect(statuses).toContain('advance_or_lc_only')
    expect(states.some(s => s.state.status === 'on_track' && (s.state.daysToDue ?? 0) <= 30)).toBe(true)
    expect(states.some(s => s.state.status === 'on_track' && (s.state.daysToDue ?? 0) > 30)).toBe(true)
  })

  it('has a FIRC, a EUR row, a realised INR row of 1,03,40,000, a row with no bank or AD code and a 28-character invoice no', () => {
    expect(merRecords.some(r => r.document_type === 'firc')).toBe(true)
    expect(merRecords.some(r => r.invoice_currency === 'EUR')).toBe(true)
    expect(merRecords.some(r => r.status === 'realized' && r.realized_currency === 'INR' && r.realized_amount === 10340000)).toBe(true)
    expect(merRecords.some(r => !r.bank_name && !r.ad_code)).toBe(true)
    expect(merRecords.some(r => r.invoice_no?.length === 28)).toBe(true)
  })

  it('has unique ids and every linked shipment exists', () => {
    expect(new Set(merRecords.map(r => r.id)).size).toBe(merRecords.length)
    const ids = new Set(merShipments.map(s => s.id))
    for (const r of merRecords) if (r.shipment_id) expect(ids.has(r.shipment_id)).toBe(true)
  })

  it('gives the stat strip honest Meridian figures', () => {
    const stats = brcStats(merRecords, merShipments, { loading: false, shipmentsLoading: false }, MERIDIAN.brc.asOf)
    const eur = stats[0].values.findIndex(v => v.startsWith('EUR '))
    const usd = stats[0].values.findIndex(v => v.startsWith('USD '))
    expect(eur).toBeGreaterThanOrEqual(0)
    expect(usd).toBeGreaterThan(eur)
    expect(stats[1].values).toEqual([`₹1.03${NBSP}Cr`])
    expect(stats[3].sub?.tone).toBe('danger')
  })
})

// ---- Write path (Task 2) ----------------------------------------------------

function form(over: Partial<BRCForm> = {}): BRCForm {
  return { ...BLANK_FORM, ...over }
}

describe('BLANK_FORM', () => {
  it('has the live tracker defaults', () => {
    expect(BLANK_FORM).toEqual({
      shipment_id: '',
      invoice_id: '',
      document_type: 'brc',
      document_no: '',
      legacy_invoice_no: '',
      invoice_date: '',
      invoice_amount: '',
      invoice_currency: 'USD',
      realized_amount: '',
      realized_currency: 'INR',
      realization_date: '',
      bank_name: '',
      ad_code: '',
      status: 'pending',
      notes: '',
      ad_extended_due_date: '',
      ad_confirmed_due_date: '',
    })
  })
})

describe('toRecordInput (the live tracker payload, field for field)', () => {
  it('trims text, turns empty text into null, and uses parseFloat for the amount', () => {
    const input = toRecordInput(form({
      legacy_invoice_no: '  INV-9  ',
      document_no: '',
      invoice_amount: '1500.50',
      realized_amount: '',
      realized_currency: '',
      shipment_id: '',
    }))
    // The typed invoice no left the form: an older value is never written back.
    expect(Object.keys(input)).not.toContain('invoice_no')
    expect(input.document_no).toBeNull()
    expect(input.invoice_amount).toBe(1500.5)
    expect(input.realized_amount).toBeNull()
    expect(input.realized_currency).toBe('INR')
    expect(input.shipment_id).toBeNull()
  })

  it('covers every field of a full form', () => {
    const input = toRecordInput({
      shipment_id: 'shp-02',
      invoice_id: 'inv-7',
      document_type: 'firc',
      document_no: '  FIRC/1 ',
      legacy_invoice_no: ' MTA/1 ',
      invoice_date: '2026-08-01',
      invoice_amount: '12000',
      invoice_currency: 'EUR',
      realized_amount: '340000.25',
      realized_currency: 'USD',
      realization_date: '2026-09-25',
      bank_name: ' ICICI Bank ',
      ad_code: ' 0230045 ',
      status: 'partial',
      notes: '  call the bank  ',
      ad_extended_due_date: '2027-06-30',
      ad_confirmed_due_date: '2027-07-31',
    })
    expect(input).toEqual({
      shipment_id: 'shp-02',
      invoice_id: 'inv-7',
      document_type: 'firc',
      document_no: 'FIRC/1',
      invoice_date: '2026-08-01',
      invoice_amount: 12000,
      invoice_currency: 'EUR',
      realized_amount: 340000.25,
      realized_currency: 'USD',
      realization_date: '2026-09-25',
      bank_name: 'ICICI Bank',
      ad_code: '0230045',
      status: 'partial',
      notes: 'call the bank',
      ad_extended_due_date: '2027-06-30',
      ad_confirmed_due_date: '2027-07-31',
    })
  })

  it('turns every optional empty field into null and sends no company id', () => {
    const input = toRecordInput(form({ invoice_date: '2026-08-01', invoice_amount: '1' }))
    expect(input).toEqual({
      shipment_id: null,
      invoice_id: null,
      document_type: 'brc',
      document_no: null,
      invoice_date: '2026-08-01',
      invoice_amount: 1,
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
    })
    expect(Object.keys(input)).not.toContain('company_id')
  })
})

describe('formFromRecord', () => {
  it('slices timestamps to the day, turns numbers into strings and nulls into empty text', () => {
    const f = formFromRecord(rec({
      invoice_date: '2026-08-01T00:00:00Z',
      realization_date: '2026-09-25T10:00:00Z',
      ad_extended_due_date: '2027-06-30T00:00:00Z',
      ad_confirmed_due_date: null,
      invoice_amount: 5000.5,
      realized_amount: 400,
      realized_currency: null,
      invoice_no: 'INV-1',
      document_no: null,
      bank_name: null,
      ad_code: null,
      notes: null,
      shipment_id: null,
    }))
    expect(f).toEqual({
      shipment_id: '',
      invoice_id: '',
      document_type: 'brc',
      document_no: '',
      legacy_invoice_no: 'INV-1',
      invoice_date: '2026-08-01',
      invoice_amount: '5000.5',
      invoice_currency: 'USD',
      realized_amount: '400',
      realized_currency: 'INR',
      realization_date: '2026-09-25',
      bank_name: '',
      ad_code: '',
      status: 'pending',
      notes: '',
      ad_extended_due_date: '2027-06-30',
      ad_confirmed_due_date: '',
    })
  })
})

describe('pickShipment', () => {
  const s = ship({ id: 's9', shipment_value: 18000, value_currency: 'GBP' })

  it('fills the amount and moves the currency with it when the amount is empty', () => {
    const f = pickShipment(form(), s)
    expect(f.shipment_id).toBe('s9')
    expect(f.invoice_amount).toBe('18000')
    expect(f.invoice_currency).toBe('GBP')
  })

  it('keeps a typed amount and its currency, changing only the link', () => {
    const f = pickShipment(form({ invoice_amount: '500', invoice_currency: 'EUR' }), s)
    expect(f.shipment_id).toBe('s9')
    expect(f.invoice_amount).toBe('500')
    expect(f.invoice_currency).toBe('EUR')
  })

  it('does not fill from a shipment with no value, and keeps the current currency when it has none', () => {
    expect(pickShipment(form(), ship({ id: 's8', shipment_value: null })).invoice_amount).toBe('')
    const noCurrency = pickShipment(form({ invoice_currency: 'AED' }), ship({ shipment_value: 70, value_currency: null }))
    expect(noCurrency.invoice_amount).toBe('70')
    expect(noCurrency.invoice_currency).toBe('AED')
  })

  it('clears the link for null and leaves the rest alone', () => {
    const f = pickShipment(form({ shipment_id: 's9', invoice_amount: '5' }), null)
    expect(f.shipment_id).toBe('')
    expect(f.invoice_amount).toBe('5')
  })
})

describe('invoice link (08-04, D-04)', () => {
  const doc = (id: string, status: string, number: string | null, lines: number[] = [100]) => ({
    invoice: { id, status, invoiceNumber: number, invoiceDate: '2026-08-01', currency: 'EUR' },
    lines: lines.map((amount, i) => ({ lineNo: i + 1, amount })),
  }) as unknown as Parameters<typeof toInvoiceOption>[0]

  it('turns an invoice document into a picker option with its total', () => {
    expect(toInvoiceOption(doc('i1', 'issued', 'INV-12', [100.1, 50.2]))).toEqual({
      id: 'i1', number: 'INV-12', date: '2026-08-01', currency: 'EUR', total: 150.3,
    })
  })

  it('an invoice with no lines has no total (null, never 0)', () => {
    expect(toInvoiceOption(doc('i1', 'draft', null, [])).total).toBeNull()
  })

  it('leaves cancelled invoices out of the picker', () => {
    const got = usableInvoiceOptions([doc('i1', 'issued', 'A'), doc('i2', 'cancelled', 'B'), doc('i3', 'draft', 'C')])
    expect(got.map(o => o.id)).toEqual(['i1', 'i3'])
  })

  it('labels an option by number, date and currency, and a numberless draft as a draft', () => {
    expect(invoiceOptionLabel({ id: 'i1', number: 'INV-12', date: '2026-08-08', currency: 'EUR', total: 1 }))
      .toBe('INV-12 · 8 Aug 2026 · EUR')
    expect(invoiceOptionLabel({ id: 'i2', number: null, date: null, currency: 'USD', total: null }))
      .toBe('Draft invoice · USD')
  })

  it('reads the joined invoice off a list row; no join gives null', () => {
    expect(linkedInvoiceFromJoin({
      invoice_number: 'INV-12', invoice_date: '2026-08-01', currency: 'EUR',
      invoice_line_items: [{ amount: 10.1 }, { amount: 20.2 }],
    })).toEqual({ number: 'INV-12', date: '2026-08-01', currency: 'EUR', total: 30.3 })
    expect(linkedInvoiceFromJoin({ invoice_number: 'X', invoice_date: null, currency: 'USD', invoice_line_items: [] })?.total)
      .toBeNull()
    expect(linkedInvoiceFromJoin(null)).toBeNull()
    expect(linkedInvoiceFromJoin(undefined)).toBeNull()
  })

  it('recordLabel prefers the linked invoice number, then the typed number, then the document number', () => {
    const linked = { number: 'INV-12', date: null, currency: null, total: null }
    expect(recordLabel(rec({ invoice_id: 'i1', invoice: linked, invoice_no: 'TYPED', document_no: 'D' }))).toBe('INV-12')
    expect(recordLabel(rec({ invoice: null, invoice_no: 'TYPED', document_no: 'D' }))).toBe('TYPED')
    expect(recordLabel(rec({ invoice_no: null, document_no: 'D' }))).toBe('D')
  })

  const opt = { id: 'i1', number: 'INV-12', date: '2026-08-01T00:00:00Z', currency: 'EUR', total: 900 }

  it('pickInvoice sets the link and clears it for null', () => {
    const f = pickInvoice(form({ shipment_id: 's1' }), opt)
    expect(f.invoice_id).toBe('i1')
    expect(pickInvoice(f, null).invoice_id).toBe('')
  })

  it('pickInvoice fills an empty invoice date and the currency, and NEVER the amount (D-03, M15)', () => {
    const f = pickInvoice(form({ shipment_id: 's1' }), opt)
    expect(f.invoice_date).toBe('2026-08-01')
    expect(f.invoice_currency).toBe('EUR')
    expect(f.invoice_amount).toBe('')
  })

  it('pickInvoice keeps a typed date, and a typed amount with its own currency', () => {
    const f = pickInvoice(form({ invoice_date: '2026-07-01', invoice_amount: '500', invoice_currency: 'GBP' }), opt)
    expect(f.invoice_date).toBe('2026-07-01')
    expect(f.invoice_amount).toBe('500')
    expect(f.invoice_currency).toBe('GBP')
  })

  it('pickInvoice leaves date and currency alone for an invoice that has none', () => {
    const f = pickInvoice(form({ invoice_currency: 'AED' }), { id: 'i2', number: null, date: null, currency: '', total: null })
    expect(f.invoice_date).toBe('')
    expect(f.invoice_currency).toBe('AED')
  })

  it('choosing another shipment clears the chosen invoice; re-choosing the same one keeps it', () => {
    const f = form({ shipment_id: 's1', invoice_id: 'i1' })
    expect(pickShipment(f, ship({ id: 's2' })).invoice_id).toBe('')
    expect(pickShipment(f, null).invoice_id).toBe('')
    expect(pickShipment(f, ship({ id: 's1' })).invoice_id).toBe('i1')
  })
})

describe('validateForm (D-03, OQ4: only what the system cannot know is asked for)', () => {
  it('accepts a record with only the realisation date and the BRC/FIRC number', () => {
    expect(validateForm(form({ realization_date: '2026-09-25', document_no: 'BRC/1' }))).toEqual({})
  })

  it('accepts an empty form: a pending record has nothing to type yet', () => {
    expect(validateForm(form())).toEqual({})
  })

  it('needs no invoice date and no amount, with or without a linked invoice', () => {
    expect(validateForm(form({ invoice_id: 'inv-1', realization_date: '2026-09-25' }))).toEqual({})
  })

  it('refuses a typed amount that is not a number', () => {
    expect(validateForm(form({ invoice_amount: 'abc' }))).toEqual({
      invoice_amount: 'Enter an amount above zero, or leave it empty.',
    })
  })

  it('refuses a typed amount of zero or less (IN-12)', () => {
    for (const amount of ['0', '0.00', '-5', '-0.01']) {
      expect(validateForm(form({ invoice_amount: amount })), amount).toEqual({
        invoice_amount: 'Enter an amount above zero, or leave it empty.',
      })
    }
  })

  it('accepts the smallest positive amount', () => {
    expect(validateForm(form({ invoice_amount: '0.01' }))).toEqual({})
    expect(validateForm(form({ invoice_amount: '1500.50' }))).toEqual({})
  })
})

describe('invoicedFigure (the amount shown on a row)', () => {
  const linked = { number: 'INV-12', date: null, currency: 'EUR', total: 900 }

  it('shows the record own amount when it has one, with no source label', () => {
    expect(invoicedFigure(rec({ invoice_amount: 5000, invoice_currency: 'USD', invoice: linked })))
      .toEqual({ amount: 5000, currency: 'USD', source: null })
  })

  it('shows the linked invoice total, labelled as the invoice\'s, when the record has no amount', () => {
    expect(invoicedFigure(rec({ invoice_amount: null, invoice_currency: null, invoice_id: 'i1', invoice: linked })))
      .toEqual({ amount: 900, currency: 'EUR', source: 'from invoice INV-12' })
  })

  it('names a numberless draft invoice plainly', () => {
    expect(invoicedFigure(rec({ invoice_amount: null, invoice: { ...linked, number: null } })).source)
      .toBe('from the linked invoice')
  })

  it('has no figure when there is neither: null, never 0', () => {
    expect(invoicedFigure(rec({ invoice_amount: null, invoice: null })).amount).toBeNull()
    expect(invoicedFigure(rec({ invoice_amount: null, invoice: { ...linked, total: null } })).amount).toBeNull()
  })
})

describe('brcStats with rows that have no stored amount', () => {
  it('counts only stored amounts and says how many rows have none', () => {
    const rows = [
      rec({ id: 'a', invoice_amount: 5000 }),
      rec({ id: 'b', invoice_amount: null, invoice: { number: 'X', date: null, currency: 'USD', total: 900 } }),
      rec({ id: 'c', invoice_amount: null }),
    ]
    const stats = brcStats(rows, [], { loading: false, shipmentsLoading: false }, ASOF)
    expect(stats[0].values).toEqual(['USD 5,000'])
    expect(stats[0].sub?.text).toBe('3 invoices · 2 with no amount recorded')
  })

  it('keeps the plain invoice count when every row has an amount', () => {
    const stats = brcStats([rec()], [], { loading: false, shipmentsLoading: false }, ASOF)
    expect(stats[0].sub?.text).toBe('1 invoice')
  })
})

// ---- WR-02: one local calendar day for "today" (plan 02.1-09) ------------------
// Windows node honours process.env.TZ set inside the process (see date.test.ts),
// so the zone is set here and the result does not depend on the host.
describe('localToday (WR-02)', () => {
  const original = process.env.TZ

  beforeAll(() => {
    process.env.TZ = 'Asia/Kolkata'
  })

  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })

  it('really runs in the Kolkata zone, 5 h 30 min ahead of UTC', () => {
    expect(new Date(2026, 9, 31).getTimezoneOffset()).toBe(-330)
  })

  it('is the local calendar day at 02:00 IST on 31 Oct, where the UTC day is still 30 Oct', () => {
    const now = new Date(2026, 9, 31, 2, 0)
    expect(now.toISOString().slice(0, 10)).toBe('2026-10-30')
    expect(localToday(now)).toBe('2026-10-31')
  })

  it('pads month and day to two digits', () => {
    expect(localToday(new Date(2026, 0, 5, 12, 0))).toBe('2026-01-05')
    expect(localToday(new Date(2026, 10, 9, 23, 59))).toBe('2026-11-09')
  })
})

describe('deadlineFor and brcStats default to the local day (WR-02)', () => {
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

  // 01:30 IST on 31 Oct 2026 is 20:00 UTC on 30 Oct.
  const at0130Ist = () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 9, 31, 1, 30))
  }

  it('says a deadline due today is due today (0 days), not 1 day left', () => {
    at0130Ist()
    const got = deadlineFor(rec({ ad_confirmed_due_date: '2026-10-31' }), [])
    expect(got.state.status).toBe('on_track')
    expect(got.state.daysToDue).toBe(0)
  })

  it('counts a deadline that was due yesterday as overdue in the stat strip', () => {
    at0130Ist()
    const stats = brcStats(
      [rec({ ad_confirmed_due_date: '2026-10-30' })],
      [],
      { loading: false, shipmentsLoading: false },
    )
    expect(stats[3].values).toEqual(['1'])
    expect(stats[3].sub?.text).toBe('action required')
  })

  it('still honours an explicit asOf', () => {
    at0130Ist()
    expect(deadlineFor(rec({ ad_confirmed_due_date: '2026-10-31' }), [], '2026-10-30').state.daysToDue).toBe(1)
  })
})

// ---- CR-01 / IN-05 / IN-06 / IN-12 (plan 02.1-09, owner decision 2026-11-05) ----
// Owner reply: CR-01 = "cr01-a: 9 months (Recommended)"; IN-05 = "in05-a: relabel (Recommended)".
describe('CR-01: the invoice currency decides the realisation period (owner decision cr01-a)', () => {
  const dueOf = (over: Partial<BRCRecord>) => deadlineFor(rec({ shipment_id: null, realized_currency: 'INR', ...over }), [], ASOF).due

  it('gives a USD invoice dated 8 Oct 2026 nine months, although realized_currency is INR', () => {
    const due = dueOf({ invoice_currency: 'USD', invoice_date: '2026-10-08' })
    expect(due?.months).toBe(9)
    expect(due?.rupeeTerms).toBe(false)
    expect(due?.computedDue).toBe('2027-07-08')
  })

  it('gives a EUR invoice dated 8 Oct 2026 nine months too', () => {
    expect(dueOf({ invoice_currency: 'EUR', invoice_date: '2026-10-08' })?.computedDue).toBe('2027-07-08')
  })

  it('still gives an INR invoice dated 8 Oct 2026 twelve months', () => {
    const due = dueOf({ invoice_currency: 'INR', invoice_date: '2026-10-08' })
    expect(due?.months).toBe(12)
    expect(due?.rupeeTerms).toBe(true)
    expect(due?.computedDue).toBe('2027-10-08')
  })

  it('does not treat a recorded USD realised currency as a rupee settlement either', () => {
    expect(dueOf({ invoice_currency: 'USD', invoice_date: '2026-10-08', realized_currency: 'USD' })?.computedDue)
      .toBe('2027-07-08')
  })

  it('leaves invoices before 1 Oct 2026 as they were (nine months whatever the currency)', () => {
    expect(dueOf({ invoice_currency: 'USD', invoice_date: '2026-09-30' })?.computedDue).toBe('2027-06-30')
    expect(dueOf({ invoice_currency: 'INR', invoice_date: '2026-09-30' })?.computedDue).toBe('2027-06-30')
  })

  it('makes the Meridian EUR row (brc-01) due 8 Jul 2027, and its comment says so', () => {
    const brc01 = merRecords.find(r => r.id === 'brc-01') as BRCRecord
    expect(deadlineFor(brc01, merShipments, MERIDIAN.brc.asOf).due?.computedDue).toBe('2027-07-08')
    const demo = readFileSync(resolve(__dirname, 'demo-data.ts'), 'utf8')
    expect(demo).toMatch(/shipped 8 Oct 2026, 9 months, due 8 Jul 2027, EUR/)
  })
})

describe('IN-05: the second stat is labelled Fully realised (owner decision in05-a)', () => {
  const stats = (records: BRCRecord[]) => brcStats(records, [], { loading: false, shipmentsLoading: false }, ASOF)

  it('is labelled Fully realised, not Realised', () => {
    const labels = stats([]).map(s => s.label)
    expect(labels[1]).toBe('Fully realised')
    expect(labels).not.toContain('Realised')
  })

  it('leaves the figure alone: a part-realised amount is still not added', () => {
    const got = stats([
      rec({ id: 'a', status: 'realized', realized_amount: 400000, realized_currency: 'INR' }),
      rec({ id: 'b', status: 'partial', realized_amount: 340000, realized_currency: 'INR' }),
    ])
    expect(got[1].values).toEqual([`₹4${NBSP}L`])
    expect(got[1].sub?.text).toBe('1 realised')
  })
})

describe('IN-06: shipment option labels print the house date format', () => {
  it('prints 8 Oct 2026, never the ISO date', () => {
    const label = shipmentOptionLabel(ship({ name: 'Antwerp alloy bars', date: '2026-10-08', shipping_bill_no: '7311290' }))
    expect(label).toBe('Antwerp alloy bars · 8 Oct 2026 · SB 7311290')
    expect(label).not.toMatch(/\d{4}-\d{2}-\d{2}/)
  })

  it('reads the calendar day of a timestamp value, not a shifted day', () => {
    expect(shipmentOptionLabel(ship({ name: 'X', date: '2026-10-06T00:00:00Z', shipping_bill_no: null }))).toBe('X · 6 Oct 2026')
  })

  it('formats through formatDate in the source (no slice of the ISO string in the label)', () => {
    const src = readFileSync(resolve(__dirname, 'brc-view-model.ts'), 'utf8')
    const body = src.slice(src.indexOf('export function shipmentOptionLabel'), src.indexOf('// ---- Form and save payload'))
    expect(body).toContain('formatDate')
    expect(body).not.toContain('slice(0, 10)')
  })
})

describe('IN-12: a row saved as overdue is counted as pending by brcStats itself', () => {
  it('counts a status overdue record as pending without the caller normalising it', () => {
    const got = brcStats(
      [rec({ id: 'a', status: 'overdue' }), rec({ id: 'b', status: 'pending' }), rec({ id: 'c', status: 'partial' })],
      [],
      { loading: false, shipmentsLoading: false },
      ASOF,
    )
    expect(got[2].values).toEqual(['3'])
  })

  it('does not count it as fully realised', () => {
    const got = brcStats([rec({ status: 'overdue' })], [], { loading: false, shipmentsLoading: false }, ASOF)
    expect(got[1].sub?.text).toBe('0 realised')
  })
})
