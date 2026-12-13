// The invoice-line RoDTEP figures are dated by the LEO date (Phase 9, D-04).
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/supabase', () => {
  const b: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown) =>
      Promise.resolve({ data: [{ hs_code: '73041100', rate: 1.2, valid_from: null, valid_until: null }], error: null }).then(ok),
  }
  for (const m of ['select', 'like']) b[m] = () => b
  return { supabase: { from: () => b } }
})
vi.mock('./invoices', () => ({
  fetchLinkedInvoices: async () => new Map([['s1', [{
    id: 'i', invoiceNumber: 'INV-1', kind: 'commercial', status: 'issued', incoterm: 'FOB', currency: 'INR',
    fxRateInr: 1, freightAmount: null, insuranceAmount: null, lines: [{ lineNo: 1, hsCode: '73041100', amount: 100000 }],
  }]]]),
}))

import { fetchShipmentLineFigures } from './api'

describe('fetchShipmentLineFigures', () => {
  const figures = async (leo_date?: string) =>
    (await fetchShipmentLineFigures([{ id: 's1', date: '2026-02-20', leo_date }])).get('s1')!.rodtep

  it('rates the lines on the LEO date when one is given', async () => {
    expect((await figures('2026-02-24')).amountInr).toBe(600)
    expect((await figures()).amountInr).toBe(1200)
  })
})
