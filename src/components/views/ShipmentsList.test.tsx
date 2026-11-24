import { describe, it, expect } from 'vitest'
import {
  RISK_TITLE,
  shipmentStatusLabel,
  shipmentStatusTone,
  gateBadge,
  sanctionsBadge,
  riskBand,
} from './ShipmentsList.helpers'

// Pure helpers behind the Shipments list (02.4-04). The component itself is tested
// through Shipments.test.tsx, where it renders with the real panels.

describe('riskBand', () => {
  it('a missing, zero or negative score has no band', () => {
    expect(riskBand(undefined)).toBeNull()
    expect(riskBand(0)).toBeNull()
    expect(riskBand(-3)).toBeNull()
  })

  it('1 to 29 is Low (success)', () => {
    expect(riskBand(1)).toEqual({ label: 'Low', tone: 'success' })
    expect(riskBand(29)).toEqual({ label: 'Low', tone: 'success' })
  })

  it('30 to 59 is Medium (warning)', () => {
    expect(riskBand(30)).toEqual({ label: 'Medium', tone: 'warning' })
    expect(riskBand(59)).toEqual({ label: 'Medium', tone: 'warning' })
  })

  it('60 and over is High (danger)', () => {
    expect(riskBand(60)).toEqual({ label: 'High', tone: 'danger' })
    expect(riskBand(100)).toEqual({ label: 'High', tone: 'danger' })
  })
})

describe('shipmentStatusLabel', () => {
  it('turns underscores into spaces and capitalises the first letter only', () => {
    expect(shipmentStatusLabel('in_progress')).toBe('In progress')
    expect(shipmentStatusLabel('in_transit')).toBe('In transit')
    expect(shipmentStatusLabel('delivered')).toBe('Delivered')
    expect(shipmentStatusLabel('preparing')).toBe('Preparing')
    expect(shipmentStatusLabel('pending')).toBe('Pending')
  })

  it('an unknown value is sentence-cased', () => {
    expect(shipmentStatusLabel('on_hold')).toBe('On hold')
  })
})

describe('shipmentStatusTone', () => {
  it('delivered is success, preparing is warning', () => {
    expect(shipmentStatusTone('delivered')).toBe('success')
    expect(shipmentStatusTone('preparing')).toBe('warning')
  })

  it('in transit, in progress, pending and unknown are neutral', () => {
    expect(shipmentStatusTone('in_transit')).toBe('neutral')
    expect(shipmentStatusTone('in_progress')).toBe('neutral')
    expect(shipmentStatusTone('pending')).toBe('neutral')
    expect(shipmentStatusTone('something_else')).toBe('neutral')
  })
})

describe('gateBadge', () => {
  it('names the gate and carries its tone', () => {
    expect(gateBadge('approved')).toEqual({ label: 'Gate approved', tone: 'success' })
    expect(gateBadge('blocked')).toEqual({ label: 'Gate blocked', tone: 'danger' })
    expect(gateBadge('pending')).toEqual({ label: 'Gate pending', tone: 'warning' })
  })

  it('an unset gate shows nothing', () => {
    expect(gateBadge(undefined)).toBeNull()
    expect(gateBadge('')).toBeNull()
  })
})

describe('sanctionsBadge', () => {
  it('flag is a warning and block is danger', () => {
    expect(sanctionsBadge('flag')).toEqual({ label: 'Sanctions flag', tone: 'warning' })
    expect(sanctionsBadge('block')).toEqual({ label: 'Sanctions block', tone: 'danger' })
  })

  it('clear and unset show nothing', () => {
    expect(sanctionsBadge('clear')).toBeNull()
    expect(sanctionsBadge(undefined)).toBeNull()
  })
})

describe('RISK_TITLE', () => {
  it('says the number rates the destination, not the exporter', () => {
    expect(RISK_TITLE).toBe('Risk of this product and destination market, not a rating of your own compliance')
  })
})
