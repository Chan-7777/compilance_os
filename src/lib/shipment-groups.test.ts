import { describe, it, expect } from 'vitest'
import { deriveGroups, openShipments, shipmentCategories } from './shipment-groups'
import type { Shipment } from '@/types'

const ship = (over: Partial<Shipment>): Shipment => ({
  id: 's1', name: 'Cotton to Dallas', product: 'textiles', country: 'US', date: '2026-12-01', status: 'preparing', ...over,
})

describe('openShipments', () => {
  it('open means not closed: a delivered shipment stays until its EDPMS closure (D-13)', () => {
    const list = [ship({ id: 'a' }), ship({ id: 'b', edpmsClosedOn: '2026-12-01' }), ship({ id: 'c', status: 'delivered' })]
    expect(openShipments(list).map(s => s.id)).toEqual(['a', 'c'])
  })
})

describe('shipmentCategories', () => {
  it('adds the category of the HS chapter to the product', () => {
    expect(shipmentCategories(ship({ hsCode: '72081000' })).sort()).toEqual(['steel', 'textiles'])
  })
  it('includes every category of a shared chapter', () => {
    expect(shipmentCategories(ship({ product: 'general', hsCode: '84139100' })).sort()).toEqual(['electronics', 'general', 'machinery'])
  })
  it('reads the chapters of every invoice line', () => {
    expect(shipmentCategories(ship({ hsCode: '61091000', lineHsCodes: ['61091000', '30049099'] })).sort()).toEqual(['chemicals', 'pharma', 'textiles'])
  })
  it('is just the product without an HS code', () => {
    expect(shipmentCategories(ship({}))).toEqual(['textiles'])
  })
})

describe('deriveGroups', () => {
  const ship = (id: string, country: string, hsCode?: string) =>
    ({ id, name: id, product: 'textiles', country, hsCode, date: '', status: 'planned' }) as unknown as Shipment

  it('groups by product, destination and HS, naming the shipments', () => {
    expect(deriveGroups([])).toEqual([])
    const groups = deriveGroups([ship('a', 'US', '6109'), ship('b', 'US', '6109'), ship('c', 'EU', '6109'), ship('d', 'US')])
    expect(groups.map(g => [g.destination, g.hsCode, g.shipmentNames])).toEqual([
      ['US', '6109', ['a', 'b']],
      ['EU', '6109', ['c']],
      ['US', null, ['d']],
    ])
  })
})
