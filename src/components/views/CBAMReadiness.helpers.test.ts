import { describe, it, expect } from 'vitest'
import { weightCell, type ShipmentWeight } from './CBAMReadiness.helpers'

const ok = (...parts: Array<[string, number]>): ShipmentWeight => ({ state: 'ok', parts: parts.map(([hsCode, kg]) => ({ hsCode, kg })) })
const ships = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}` }))

describe('weightCell', () => {
  it('waits while an invoice has not resolved', () => {
    expect(weightCell(ships(1), '7208.10', {})).toBe('Checking invoices…')
  })
  it('reports an unreadable invoice', () => {
    expect(weightCell(ships(1), '7208.10', { s0: { state: 'unreadable' } })).toBe('Invoice could not be read. Reload to try again.')
  })
  it('reports a missing line with an (n of m) suffix for several', () => {
    expect(weightCell(ships(1), '7208.10', { s0: { state: 'no-line' } })).toBe('The issued invoice has no line with HS 7208.10')
    expect(weightCell(ships(2), '7208.10', { s0: { state: 'no-line' }, s1: ok(['7208.10', 5]) })).toBe('The issued invoice has no line with HS 7208.10 (1 of 2)')
  })
  it('reports a missing weight with the straight-apostrophe sentence', () => {
    expect(weightCell(ships(1), '7208.10', { s0: { state: 'missing' } })).toBe("Weight needed: enter net weights on the shipment's invoice")
    expect(weightCell(ships(2), '7208.10', { s0: { state: 'missing' }, s1: ok(['7208.10', 5]) })).toBe("Weight needed: enter net weights on the shipment's invoice (1 of 2)")
  })
  it('lists each code when the invoice carries other CBAM codes', () => {
    expect(weightCell(ships(1), '7208.10', { s0: ok(['72081000', 12000], ['76011000', 8000]) })).toBe('12,000 kg net (HS 72081000), 8,000 kg net (HS 76011000)')
  })
  it('sums one code across shipments by digits', () => {
    expect(weightCell(ships(2), '7208.10', { s0: ok(['72081000', 12000]), s1: ok(['7208.10', 8000]) })).toBe('20,000 kg net')
  })
  it('prints a fractional weight through formatKg', () => {
    expect(weightCell(ships(1), '7208.10', { s0: ok(['72081000', 12345.6789]) })).toBe('12,345.679 kg net')
  })
})
