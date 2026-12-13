import { describe, it, expect } from 'vitest'
import { openShipments, shipmentCategories } from './shipment-groups'
import type { Shipment } from '@/types'

const ship = (over: Partial<Shipment>): Shipment => ({
  id: 's1', name: 'Cotton to Dallas', product: 'textiles', country: 'US', date: '2026-12-01', status: 'preparing', ...over,
})

describe('openShipments', () => {
  it('leaves out delivered shipments only', () => {
    const list = [ship({ id: 'a' }), ship({ id: 'b', status: 'delivered' }), ship({ id: 'c', status: 'in_transit' })]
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
