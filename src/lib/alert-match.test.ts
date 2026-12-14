import { describe, it, expect } from 'vitest'
import { classifyAlerts } from './alert-match'
import type { Alert, Shipment } from '@/types'

const ship = (over: Partial<Shipment> = {}): Shipment => ({
  id: 's1', name: 'Cotton to Dallas', product: 'textiles', country: 'US', date: '2026-12-01', status: 'preparing', ...over,
})
const alert = (over: Partial<Alert> = {}): Alert => ({
  id: 1, type: 'regulation_change', severity: 'warning', country: 'US', countryName: 'United States', flag: '', date: '2026-11-01', message: 'm', productTags: [], ...over,
})

describe('classifyAlerts', () => {
  it('marks an alert for an open shipment market "Review soon" and names the shipment', () => {
    const [a] = classifyAlerts([alert({ severity: 'info' })], [ship()])
    expect(a.severity).toBe('warning')
    expect(a.fyi).toBe(false)
    expect(a.matchedShipments).toEqual(['Cotton to Dallas'])
  })
  it('keeps a matching urgent alert urgent', () => {
    expect(classifyAlerts([alert({ severity: 'critical' })], [ship()])[0].severity).toBe('critical')
  })
  it('matches by HS chapter category even when the country differs (OR)', () => {
    const [a] = classifyAlerts([alert({ country: 'EU', productTags: ['Steel'] })], [ship({ hsCode: '72081000' })])
    expect(a.severity).toBe('warning')
    expect(a.fyi).toBe(false)
  })
  it('reads a category label tag', () => {
    const [a] = classifyAlerts([alert({ country: 'EU', productTags: ['Food & Agriculture'] })], [ship({ product: 'food' })])
    expect(a.fyi).toBe(false)
  })
  it('makes a non-match FYI, even a critical one', () => {
    const [a] = classifyAlerts([alert({ country: 'EU', severity: 'critical', productTags: ['steel'] })], [ship()])
    expect(a.severity).toBe('info')
    expect(a.fyi).toBe(true)
    expect(a.matchedShipments).toEqual([])
  })
  it('ignores closed shipments', () => {
    expect(classifyAlerts([alert()], [ship({ edpmsClosedOn: '2026-12-01' })])[0].fyi).toBe(true)
  })
  it('treats an India-wide alert like any other: FYI without a tag match, "Review soon" with one', () => {
    expect(classifyAlerts([alert({ country: 'IN' })], [ship()])[0].fyi).toBe(true)
    expect(classifyAlerts([alert({ country: 'IN', productTags: ['textiles'] })], [ship()])[0].severity).toBe('warning')
  })
  it('makes everything FYI with no shipments', () => {
    expect(classifyAlerts([alert(), alert({ id: 2, severity: 'critical' })], []).every(a => a.fyi && a.severity === 'info')).toBe(true)
  })
})
