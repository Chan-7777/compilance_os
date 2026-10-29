import { describe, it, expect, vi, beforeEach } from 'vitest'

// The loader asks for the shipment's issued commercial invoices, newest first, and
// reads the first row. The chain below records what was asked and returns `result`.
const { state } = vi.hoisted(() => ({
  state: {
    result: { data: [] as unknown[], error: null as null | { message: string } },
    table: '' as string,
    select: '' as string,
    eqs: [] as Array<[string, unknown]>,
  },
}))
vi.mock('./supabase', () => {
  const chain: Record<string, unknown> = {}
  chain.select = (cols: string) => { state.select = cols; return chain }
  chain.eq = (col: string, val: unknown) => { state.eqs.push([col, val]); return chain }
  chain.order = () => chain
  chain.limit = async () => state.result
  return { supabase: { from: (t: string) => { state.table = t; return chain } } }
})

import { loadShipmentFacts, productDescriptionFor, sameHsCode, invoiceHsCodes, hsLineWeights } from './shipment-facts'
import type { ShipmentFacts } from './shipment-facts'

const baseFacts = (over: Partial<ShipmentFacts> = {}): ShipmentFacts => ({
  invoiceNumber: 'INV-1', currency: 'EUR', fxRateInr: null, fxRateDate: null, buyerName: null,
  portOfLoading: null, portOfDischarge: null, destinationCountry: null, paymentTerms: null,
  incoterm: null, freightAmount: null, insuranceAmount: null, lines: [], ...over,
})
const line = (lineNo: number, hsCode: string, description: string) => ({
  lineNo, hsCode, description, amount: 10, netWeightKg: null, grossWeightKg: null, packageCount: null, packageKind: null,
})

describe('loadShipmentFacts', () => {
  beforeEach(() => {
    state.result = { data: [], error: null }
    state.eqs = []
    state.select = ''
    state.table = ''
  })

  it('maps an issued commercial invoice with two lines: numbers as numbers, missing as null', async () => {
    state.result = {
      error: null,
      data: [{
        invoice_number: 'EXP/26/001', currency: 'EUR', fx_rate_inr: '96.250000', fx_rate_date: '2026-10-01',
        buyer_name: 'Acme GmbH', port_of_loading: 'INNSA', port_of_discharge: null, destination_country: 'Germany',
        payment_terms: null, incoterm: 'FOB', freight_amount: '120.50', insurance_amount: null,
        invoice_line_items: [
          { line_no: 1, description: 'Seamless steel tubes', hs_code: '73041900', amount: '1500.00', net_weight_kg: '980.500', gross_weight_kg: '1010.000', package_count: 4, package_kind: 'pallet' },
          { line_no: 2, description: 'Steel flanges', hs_code: '73072100', amount: '300.00', net_weight_kg: null, gross_weight_kg: null, package_count: null, package_kind: null },
        ],
      }],
    }
    const facts = await loadShipmentFacts('ship-9')
    expect(state.table).toBe('invoices')
    expect(state.eqs).toEqual(expect.arrayContaining([['shipment_id', 'ship-9'], ['kind', 'commercial'], ['status', 'issued']]))
    expect(facts).toEqual({
      invoiceNumber: 'EXP/26/001', currency: 'EUR', fxRateInr: 96.25, fxRateDate: '2026-10-01', buyerName: 'Acme GmbH',
      portOfLoading: 'INNSA', portOfDischarge: null, destinationCountry: 'Germany', paymentTerms: null, incoterm: 'FOB',
      freightAmount: 120.5, insuranceAmount: null,
      lines: [
        { lineNo: 1, description: 'Seamless steel tubes', hsCode: '73041900', amount: 1500, netWeightKg: 980.5, grossWeightKg: 1010, packageCount: 4, packageKind: 'pallet' },
        { lineNo: 2, description: 'Steel flanges', hsCode: '73072100', amount: 300, netWeightKg: null, grossWeightKg: null, packageCount: null, packageKind: null },
      ],
    })
  })

  it('returns null when the shipment has no issued commercial invoice', async () => {
    expect(await loadShipmentFacts('ship-9')).toBeNull()
  })

  it('throws when the read fails, so a caller can show a failure rather than "no invoice"', async () => {
    state.result = { data: [], error: { message: 'boom' } }
    await expect(loadShipmentFacts('ship-9')).rejects.toThrow()
  })
})

describe('productDescriptionFor', () => {
  const facts = baseFacts({ lines: [line(1, '73072100', 'Steel flanges'), line(2, '73041900', 'Seamless steel tubes')] })

  it('picks the line whose HS code matches the shipment HS code', () => {
    expect(productDescriptionFor({ hsCode: '7304.19.00' }, facts)).toBe('Seamless steel tubes')
  })

  it('falls back to the first line when no line matches', () => {
    expect(productDescriptionFor({ hsCode: '090421' }, facts)).toBe('Steel flanges')
  })

  it('falls back to the HS product name when there are no invoice lines', () => {
    const name = productDescriptionFor({ hsCode: '0904.21' }, baseFacts())
    expect(name).toBeTruthy()
    expect(name).not.toBe('steel')
    expect(productDescriptionFor({ hsCode: '0904.21' }, null)).toBe(name)
  })

  it('is null when there is nothing to describe the product with', () => {
    expect(productDescriptionFor({ hsCode: '999999' }, null)).toBeNull()
    expect(productDescriptionFor({ hsCode: undefined }, baseFacts())).toBeNull()
  })
})

// -- One per-HS weight rule for the Gate and the CBAM estimator (FIX-17) ----------
const wline = (lineNo: number, hsCode: string, netWeightKg: number | null) => ({
  ...line(lineNo, hsCode, 'Goods'), netWeightKg,
})

describe('sameHsCode', () => {
  it('matches the same digits at any precision, ignoring punctuation', () => {
    expect(sameHsCode('7208.10', '72081000')).toBe(true)
    expect(sameHsCode('7208', '72081000')).toBe(true)
    expect(sameHsCode('7208.10.00', '72081000')).toBe(true)
  })

  it('does not match short codes, different codes or blanks', () => {
    expect(sameHsCode('72', '7208')).toBe(false)
    expect(sameHsCode('720810', '720851')).toBe(false)
    expect(sameHsCode('', '')).toBe(false)
  })
})

describe('invoiceHsCodes', () => {
  it('returns distinct codes in line order, as written, skipping blanks', () => {
    const facts = baseFacts({ lines: [
      wline(1, '7208.10', 1), wline(2, '61091000', 1), wline(3, '720810', 1), wline(4, '', 1), wline(5, '7608.10', 1),
    ] })
    expect(invoiceHsCodes(facts)).toEqual(['7208.10', '61091000', '7608.10'])
  })

  it('returns nothing for no facts', () => {
    expect(invoiceHsCodes(null)).toEqual([])
  })
})

describe('hsLineWeights', () => {
  it('sums two lines for the same code', () => {
    const [e] = hsLineWeights(baseFacts({ lines: [wline(1, '72081000', 12000), wline(2, '72081000', 8000)] }), ['72081000'])
    expect(e.kg).toBe(20000)
    expect(e.lines).toHaveLength(2)
  })

  it('ignores punctuation in the code', () => {
    const [e] = hsLineWeights(baseFacts({ lines: [wline(1, '72081000', 5000)] }), ['7208.10.00'])
    expect(e.kg).toBe(5000)
  })

  it('takes a line at another precision, both ways', () => {
    expect(hsLineWeights(baseFacts({ lines: [wline(1, '72081000', 5000)] }), ['720810'])[0].kg).toBe(5000)
    expect(hsLineWeights(baseFacts({ lines: [wline(1, '720810', 5000)] }), ['72081000'])[0].kg).toBe(5000)
  })

  it('counts a line once: the exact code takes it, the other precision gets none', () => {
    const [a, b] = hsLineWeights(baseFacts({ lines: [wline(1, '72081000', 5000)] }), ['72081000', '720810'])
    expect(a.kg).toBe(5000)
    expect(b.lines).toHaveLength(0)
    expect(b.kg).toBeNull()
  })

  it('gives a line at another precision to the first matching code in order', () => {
    const [a, b] = hsLineWeights(baseFacts({ lines: [wline(1, '72081000', 5000)] }), ['720810', '7208'])
    expect(a.kg).toBe(5000)
    expect(b.kg).toBeNull()
  })

  it('is not on file when a taken line has no positive net weight (no partial sum)', () => {
    expect(hsLineWeights(baseFacts({ lines: [wline(1, '72081000', 12000), wline(2, '72081000', null)] }), ['72081000'])[0].kg).toBeNull()
    expect(hsLineWeights(baseFacts({ lines: [wline(1, '72081000', 12000), wline(2, '72081000', 0)] }), ['72081000'])[0].kg).toBeNull()
  })

  it('does not let a gap on another code hide a complete code', () => {
    const [steel, textile] = hsLineWeights(baseFacts({ lines: [wline(1, '72081000', 12000), wline(2, '61091000', null)] }), ['72081000', '61091000'])
    expect(steel.kg).toBe(12000)
    expect(textile.kg).toBeNull()
  })

  it('gives every code no lines and no weight when there are no facts', () => {
    const out = hsLineWeights(null, ['72081000', '76011000'])
    expect(out.map(e => [e.lines.length, e.kg])).toEqual([[0, null], [0, null]])
  })

  it('gives a code with no digits no lines', () => {
    const [e] = hsLineWeights(baseFacts({ lines: [wline(1, '72081000', 5000)] }), [''])
    expect(e.lines).toHaveLength(0)
    expect(e.kg).toBeNull()
  })

  it('attributes a sole line with a blank HS to no code (it loses its figure)', () => {
    const [e] = hsLineWeights(baseFacts({ lines: [wline(1, '', 5000)] }), ['72081000'])
    expect(e.lines).toHaveLength(0)
    expect(e.kg).toBeNull()
  })
})
