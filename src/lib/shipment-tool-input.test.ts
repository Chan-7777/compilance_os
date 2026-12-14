// What a tool is given from a picked shipment (Phase 8, D-05 to D-08). Pure: no database, no
// currency conversion. A value is ready when there is exactly one option, a choice when there are
// several, and none (with a reason) when there is none: nothing is ever picked silently.
import { describe, it, expect } from 'vitest'
import { isOpenShipment } from './shipment-tool-input'
import { invoiceDocumentFromRows, type InvoiceDocument } from './invoice-documents'
import { deriveToolInput, withChoices, type ToolShipmentFacts } from './shipment-tool-input'

const SHIPMENT: ToolShipmentFacts = {
  id: 's-1', name: 'Steel coils to Hamburg', product: 'Steel coils', country: 'Germany',
  buyer_name: 'Muller Stahl GmbH', hs_code: '72081000',
}

function inv(over: {
  id: string; number: string | null; currency?: string; status?: string; kind?: string
  buyerCountry?: string | null; lines: { hs: string; qty: number; price: number }[]
}): InvoiceDocument {
  return invoiceDocumentFromRows(
    {
      id: over.id, kind: over.kind ?? 'commercial', status: over.status ?? 'issued',
      invoice_number: over.number, currency: over.currency ?? 'USD', buyer_country: over.buyerCountry ?? null,
    },
    over.lines.map((l, i) => ({
      invoice_id: over.id, line_no: i + 1, hs_code: l.hs, quantity: l.qty, unit_price: l.price, amount: l.qty * l.price,
    })),
  )
}

const INV_12 = inv({ id: 'i-12', number: 'INV-12', buyerCountry: 'Germany', lines: [{ hs: '72081000', qty: 90, price: 500 }] })
const INV_13 = inv({ id: 'i-13', number: 'INV-13', currency: 'EUR', buyerCountry: 'France', lines: [{ hs: '72081000', qty: 10, price: 100 }] })

describe('deriveToolInput: one issued invoice', () => {
  it('is ready with product, destination, buyer, HS and the invoice amount in its own currency with its number as the source', () => {
    const r = deriveToolInput(SHIPMENT, [INV_12], ['amount', 'hs', 'buyerCountry'])
    expect(r.state).toBe('ready')
    expect(r.product).toBe('Steel coils')
    expect(r.destination).toBe('Germany')
    expect(r.buyerName).toBe('Muller Stahl GmbH')
    expect(r.hs).toEqual({ state: 'ready', value: '72081000' })
    expect(r.amount).toEqual({
      state: 'ready',
      value: { invoiceId: 'i-12', invoiceNumber: 'INV-12', amount: 45000, currency: 'USD', source: 'Invoice INV-12' },
    })
    expect(r.buyerCountry).toEqual({ state: 'ready', value: 'Germany' })
  })

  it('leaves a value out of the result when the tool did not ask for it', () => {
    const r = deriveToolInput(SHIPMENT, [INV_12], [])
    expect(r.state).toBe('ready')
    expect(r.amount).toBeUndefined()
    expect(r.hs).toBeUndefined()
    expect(r.choices.amount).toHaveLength(1)
  })
})

describe('deriveToolInput: nothing is picked silently (D-08)', () => {
  it('two invoices need a choice for the amount, with both options and no default', () => {
    const r = deriveToolInput(SHIPMENT, [INV_12, INV_13], ['amount'])
    expect(r.state).toBe('choose')
    expect(r.amount?.state).toBe('choose')
    if (r.amount?.state !== 'choose') throw new Error('expected a choice')
    expect(r.amount.options.map(o => [o.invoiceNumber, o.amount, o.currency])).toEqual([
      ['INV-12', 45000, 'USD'], ['INV-13', 1000, 'EUR'],
    ])
  })

  it('two HS lines need a choice for the HS code', () => {
    const two = inv({ id: 'i-2', number: 'INV-2', lines: [{ hs: '72081000', qty: 1, price: 10 }, { hs: '61091000', qty: 1, price: 10 }] })
    const r = deriveToolInput(SHIPMENT, [two], ['hs'])
    expect(r.hs).toEqual({ state: 'choose', options: ['72081000', '61091000'] })
    expect(r.state).toBe('choose')
  })

  it('two buyer countries need a choice for the buyer country', () => {
    const r = deriveToolInput(SHIPMENT, [INV_12, INV_13], ['buyerCountry'])
    expect(r.buyerCountry).toEqual({ state: 'choose', options: ['Germany', 'France'] })
  })

  it('a cancelled, draft or proforma invoice is not an option', () => {
    const cancelled = inv({ id: 'c', number: 'INV-C', status: 'cancelled', lines: [{ hs: '72081000', qty: 1, price: 1 }] })
    const draft = inv({ id: 'd', number: null, status: 'draft', lines: [{ hs: '72081000', qty: 1, price: 1 }] })
    const proforma = inv({ id: 'p', number: 'PF-1', kind: 'proforma', lines: [{ hs: '72081000', qty: 1, price: 1 }] })
    const r = deriveToolInput(SHIPMENT, [INV_12, cancelled, draft, proforma], ['amount'])
    expect(r.amount).toMatchObject({ state: 'ready', value: { invoiceNumber: 'INV-12' } })
  })

  it('amounts keep their own currency and are never added or converted', () => {
    const r = deriveToolInput(SHIPMENT, [INV_12, INV_13], [])
    expect(r.choices.amount.map(o => o.currency)).toEqual(['USD', 'EUR'])
    expect(r.choices.amount.map(o => o.amount)).toEqual([45000, 1000])
  })
})

describe('deriveToolInput: no invoice', () => {
  it('has no amount, with the reason No invoice yet, and the state is none', () => {
    const r = deriveToolInput(SHIPMENT, [], ['amount'])
    expect(r.amount).toEqual({ state: 'none', reason: 'No invoice yet' })
    expect(r.state).toBe('none')
    expect(r.choices.amount).toEqual([])
  })

  it('falls back to the shipment HS code when there is no invoice, and says none when it has none either', () => {
    expect(deriveToolInput(SHIPMENT, [], ['hs']).hs).toEqual({ state: 'ready', value: '72081000' })
    const bare = deriveToolInput({ ...SHIPMENT, hs_code: null }, [], ['hs'])
    expect(bare.hs?.state).toBe('none')
  })

  it('falls back to the shipment country for the buyer country when no invoice names one', () => {
    const noCountry = inv({ id: 'i-x', number: 'INV-X', buyerCountry: null, lines: [{ hs: '72081000', qty: 1, price: 1 }] })
    expect(deriveToolInput(SHIPMENT, [noCountry], ['buyerCountry']).buyerCountry).toEqual({ state: 'ready', value: 'Germany' })
  })
})

describe('withChoices', () => {
  it('turns a choice into a ready value only for an option that exists, and the state follows', () => {
    const r = deriveToolInput(SHIPMENT, [INV_12, INV_13], ['amount'])
    const picked = withChoices(r, { amount: 'i-13' })
    expect(picked.state).toBe('ready')
    expect(picked.amount).toMatchObject({ state: 'ready', value: { invoiceNumber: 'INV-13', currency: 'EUR' } })
    expect(withChoices(r, { amount: 'i-nope' }).state).toBe('choose')
    expect(withChoices(r, {}).state).toBe('choose')
  })
})

describe('isOpenShipment (Phase 9, D-13)', () => {
  it('is open until an EDPMS closure is recorded, delivered or not', () => {
    expect(isOpenShipment({ edpms_closed_on: null })).toBe(true)
    expect(isOpenShipment({ edpms_closed_on: '2026-12-01' })).toBe(false)
  })
})
