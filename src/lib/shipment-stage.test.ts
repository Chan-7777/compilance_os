import { describe, it, expect } from 'vitest'
import { isBeforeCustoms, needsActionRank, sortShipmentsForList } from './shipment-stage'
import type { Shipment } from '@/types'

const ship = (over: Partial<Shipment> & { id: string }): Shipment => ({
  name: over.id,
  product: 'steel',
  country: 'EU',
  date: '2026-10-01',
  status: 'pending',
  ...over,
})

describe('isBeforeCustoms', () => {
  it.each(['pending', 'preparing', 'in_progress'] as const)('%s with no shipping bill is before Customs', status => {
    expect(isBeforeCustoms({ status })).toBe(true)
  })
  it.each(['in_transit', 'delivered'] as const)('%s is past Customs', status => {
    expect(isBeforeCustoms({ status })).toBe(false)
  })
  it('a shipping bill makes any status past Customs', () => {
    expect(isBeforeCustoms({ status: 'pending', shippingBillNo: 'SB-1' })).toBe(false)
  })
  it('an empty or blank shipping bill number does not count', () => {
    expect(isBeforeCustoms({ status: 'pending', shippingBillNo: '' })).toBe(true)
    expect(isBeforeCustoms({ status: 'pending', shippingBillNo: '  ' })).toBe(true)
  })
})

describe('needsActionRank', () => {
  it('gate blocked is rank 0', () => {
    expect(needsActionRank(ship({ id: 'a', gateStatus: 'blocked' }))).toBe(0)
  })
  it('a delivered shipment with a blocked gate is still rank 0', () => {
    expect(needsActionRank(ship({ id: 'a', gateStatus: 'blocked', status: 'delivered' }))).toBe(0)
  })
  it.each(['flag', 'block'] as const)('sanctions %s is rank 0', sanctionsRisk => {
    expect(needsActionRank(ship({ id: 'a', gateStatus: 'approved', sanctionsRisk }))).toBe(0)
  })
  it('sanctions clear does not raise the rank', () => {
    expect(needsActionRank(ship({ id: 'a', gateStatus: 'approved', sanctionsRisk: 'clear' }))).toBe(2)
  })
  it('gate pending and not delivered is rank 1', () => {
    expect(needsActionRank(ship({ id: 'a', gateStatus: 'pending', status: 'in_transit' }))).toBe(1)
  })
  it('gate pending and delivered is rank 2', () => {
    expect(needsActionRank(ship({ id: 'a', gateStatus: 'pending', status: 'delivered' }))).toBe(2)
  })
  it('gate approved is rank 2', () => {
    expect(needsActionRank(ship({ id: 'a', gateStatus: 'approved' }))).toBe(2)
  })
})

describe('sortShipmentsForList', () => {
  const ids = (l: Shipment[]) => l.map(s => s.id)

  it('ranks ascending: blocked or flagged, then pending gate, then the rest', () => {
    const list = [
      ship({ id: 'ok', gateStatus: 'approved' }),
      ship({ id: 'pend', gateStatus: 'pending' }),
      ship({ id: 'blk', gateStatus: 'blocked' }),
      ship({ id: 'sanc', gateStatus: 'approved', sanctionsRisk: 'flag' }),
    ]
    expect(ids(sortShipmentsForList(list))).toEqual(['blk', 'sanc', 'pend', 'ok'])
  })

  it('newest date first inside a rank', () => {
    const list = [
      ship({ id: 'old', gateStatus: 'approved', date: '2026-01-01' }),
      ship({ id: 'new', gateStatus: 'approved', date: '2026-09-01' }),
      ship({ id: 'mid', gateStatus: 'approved', date: '2026-05-01' }),
    ]
    expect(ids(sortShipmentsForList(list))).toEqual(['new', 'mid', 'old'])
  })

  it('a missing date sorts after dated shipments of the same rank', () => {
    const list = [
      ship({ id: 'none', gateStatus: 'approved', date: '' }),
      ship({ id: 'dated', gateStatus: 'approved', date: '2026-01-01' }),
      ship({ id: 'undef', gateStatus: 'approved', date: undefined as unknown as string }),
    ]
    expect(ids(sortShipmentsForList(list))).toEqual(['dated', 'none', 'undef'])
  })

  it('a rank outranks a newer date', () => {
    const list = [
      ship({ id: 'new-ok', gateStatus: 'approved', date: '2026-12-01' }),
      ship({ id: 'old-blk', gateStatus: 'blocked', date: '2025-01-01' }),
    ]
    expect(ids(sortShipmentsForList(list))).toEqual(['old-blk', 'new-ok'])
  })

  it('is stable: equal rank and date keep the incoming order', () => {
    const list = ['a', 'b', 'c', 'd', 'e'].map(id => ship({ id, gateStatus: 'approved', date: '2026-03-03' }))
    expect(ids(sortShipmentsForList(list))).toEqual(['a', 'b', 'c', 'd', 'e'])
    const rev = [...list].reverse()
    expect(ids(sortShipmentsForList(rev))).toEqual(['e', 'd', 'c', 'b', 'a'])
  })

  it('an empty list returns an empty list', () => {
    expect(sortShipmentsForList([])).toEqual([])
  })

  it('one shipment is returned unchanged', () => {
    const one = ship({ id: 'solo', gateStatus: 'blocked' })
    expect(sortShipmentsForList([one])).toEqual([one])
  })

  it('does not mutate the input array', () => {
    const list = [
      ship({ id: 'ok', gateStatus: 'approved' }),
      ship({ id: 'blk', gateStatus: 'blocked' }),
    ]
    const before = ids(list)
    const out = sortShipmentsForList(list)
    expect(ids(list)).toEqual(before)
    expect(out).not.toBe(list)
  })
})
