// What a licence has exported is what the user LINKED to it, by id, counted per
// currency (D-16). Nothing is converted, nothing is matched on a typed licence
// number, and a linked shipment with no value is counted as missing, not zero.
import { describe, expect, it } from 'vitest'
import { linkedExportTotals, linkedInrPct, shipmentsLinkedTo, type LicenceLink } from './licence-exports'

const ship = (id: string, shipment_value: number | null, value_currency: string | null, extra: object = {}) => ({
  id, shipment_value, value_currency, ...extra,
})

describe('linkedExportTotals', () => {
  it('sums each currency on its own and counts a shipment with no value as missing', () => {
    const r = linkedExportTotals([
      ship('s1', 40000, 'USD'), ship('s2', 5000, 'USD'), ship('s3', 12000, 'EUR'), ship('s4', null, 'USD'),
    ])
    expect(r.totals).toEqual([
      { currency: 'EUR', total: 12000, count: 1 },
      { currency: 'USD', total: 45000, count: 2 },
    ])
    expect(r.missingAmount).toBe(1)
    expect(r.shipmentCount).toBe(4)
  })

  it('never makes one number out of two currencies', () => {
    const r = linkedExportTotals([ship('a', 100, 'USD'), ship('b', 100, 'EUR')])
    expect(r.totals).toHaveLength(2)
    expect(r.totals.map((t) => t.total)).toEqual([100, 100])
  })

  it('a licence with nothing linked has no totals and nothing missing', () => {
    expect(linkedExportTotals([])).toEqual({ totals: [], missingAmount: 0, shipmentCount: 0 })
  })
})

describe('shipmentsLinkedTo', () => {
  const link = (shipment_id: string, aa: string | null, epcg: string | null): LicenceLink =>
    ({ id: `l-${shipment_id}`, shipment_id, aa_license_id: aa, epcg_license_id: epcg })

  it('returns the shipments linked to that licence by id, and only those', () => {
    const shipments = [ship('s1', 1, 'USD'), ship('s2', 2, 'USD'), ship('s3', 3, 'USD')]
    const links = [link('s1', 'aa-1', null), link('s2', null, 'ep-1'), link('s3', 'aa-2', null)]
    expect(shipmentsLinkedTo(links, shipments, 'aa', 'aa-1').map((s) => s.id)).toEqual(['s1'])
    expect(shipmentsLinkedTo(links, shipments, 'epcg', 'ep-1').map((s) => s.id)).toEqual(['s2'])
  })

  it('an AA id and an EPCG id are different things even when they look alike', () => {
    const links = [link('s1', null, 'same-id')]
    expect(shipmentsLinkedTo(links, [ship('s1', 1, 'USD')], 'aa', 'same-id')).toEqual([])
  })

  it('a shipment that only mentions the licence number in its text is not counted', () => {
    const shipments = [
      ship('s1', 9000, 'USD', { name: 'AA-333 steel', notes: 'against AA-333', buyer_name: 'AA-333' }),
    ]
    expect(shipmentsLinkedTo([], shipments, 'aa', 'AA-333')).toEqual([])
  })

  it('a link whose shipment is no longer loaded is skipped, not counted as zero', () => {
    expect(shipmentsLinkedTo([link('gone', 'a1', null)], [], 'aa', 'a1')).toEqual([])
  })
})

describe('linkedInrPct', () => {
  it('reads a percent only when every linked shipment is in rupees', () => {
    expect(linkedInrPct([ship('a', 2000, 'INR'), ship('b', 3000, 'inr')], 10000)).toBe(50)
  })

  it('shows none when any linked shipment is in another currency', () => {
    expect(linkedInrPct([ship('a', 2000, 'INR'), ship('b', 3000, 'USD')], 10000)).toBeNull()
  })

  it('shows none when a currency is not recorded', () => {
    expect(linkedInrPct([ship('a', 2000, null)], 10000)).toBeNull()
  })

  it('shows none when a linked shipment has no value, rather than understating it', () => {
    expect(linkedInrPct([ship('a', 2000, 'INR'), ship('b', null, 'INR')], 10000)).toBeNull()
  })

  it('shows none with nothing linked or no obligation entered', () => {
    expect(linkedInrPct([], 10000)).toBeNull()
    expect(linkedInrPct([ship('a', 2000, 'INR')], null)).toBeNull()
    expect(linkedInrPct([ship('a', 2000, 'INR')], 0)).toBeNull()
  })

  it('is 100 once the obligation is met', () => {
    expect(linkedInrPct([ship('a', 12000, 'INR')], 10000)).toBe(100)
  })
})
