import { describe, it, expect } from 'vitest'
import {
  DECLARATION_LIMIT_INR, closureBlock, declarationEligibility, fyQuarter, isRealised, readyToClose, sbRupeeValue,
} from './edpms-closure'

const inr = (value: number) => ({ shippingBillNo: '7203451', valueCurrency: 'INR', shipmentValue: value })

describe('the rupee value on the shipping bill (D-09)', () => {
  it('an INR shipment uses its own value', () => {
    expect(sbRupeeValue({ valueCurrency: 'INR', shipmentValue: 500, sbValueInr: 9 })).toBe(500)
  })

  it('a foreign currency uses only the typed rupee value, never a rate', () => {
    expect(sbRupeeValue({ valueCurrency: 'USD', shipmentValue: 5000 })).toBeNull()
    expect(sbRupeeValue({ valueCurrency: 'USD', shipmentValue: 5000, sbValueInr: 999999 })).toBe(999999)
    expect(sbRupeeValue({ shipmentValue: 5000 })).toBeNull()
  })

  it('a missing or zero value is no value', () => {
    expect(sbRupeeValue({ valueCurrency: 'INR' })).toBeNull()
    expect(sbRupeeValue({ valueCurrency: 'INR', shipmentValue: 0 })).toBeNull()
  })
})

describe('the Rs 10 lakh limit', () => {
  it('is 10,00,000 and inclusive', () => {
    expect(DECLARATION_LIMIT_INR).toBe(1000000)
    expect(declarationEligibility(inr(1000000), true)).toBe('eligible')
    expect(declarationEligibility(inr(1000000.01), true)).toBe('over_limit')
  })

  it('a foreign bill without a rupee value is not eligible', () => {
    const usd = { shippingBillNo: '1', valueCurrency: 'USD', shipmentValue: 5000 }
    expect(declarationEligibility(usd, true)).toBe('no_rupee_value')
    expect(declarationEligibility({ ...usd, sbValueInr: 999999 }, true)).toBe('eligible')
  })
})

describe('closureBlock', () => {
  it('asks for the shipping bill first, then realisation, then says already closed', () => {
    expect(closureBlock({ shippingBillNo: ' ', edpmsClosedOn: '2026-01-01' }, false)).toBe('no_shipping_bill')
    expect(closureBlock({ shippingBillNo: '1', edpmsClosedOn: '2026-01-01' }, false)).toBe('not_realised')
    expect(closureBlock({ shippingBillNo: '1', edpmsClosedOn: '2026-01-01' }, true)).toBe('already_closed')
    expect(closureBlock({ shippingBillNo: '1' }, true)).toBeNull()
  })

  it('declaration eligibility needs the closure rules first', () => {
    expect(declarationEligibility(inr(10), false)).toBe('not_realised')
  })

  it('realised means any BRC record is realised', () => {
    expect(isRealised([{ status: 'pending' }, { status: 'realized' }])).toBe(true)
    expect(isRealised([{ status: 'pending' }])).toBe(false)
    expect(isRealised([])).toBe(false)
  })

  it('ready to close is a billed, realised, unclosed shipment', () => {
    expect(readyToClose({ shippingBillNo: '1' }, true)).toBe(true)
    expect(readyToClose({ shippingBillNo: '1' }, false)).toBe(false)
    expect(readyToClose({ shippingBillNo: '1', edpmsClosedOn: '2026-01-01' }, true)).toBe(false)
  })
})

describe('fyQuarter (D-12)', () => {
  it('splits the year at the calendar quarters and keeps a stable key', () => {
    expect(fyQuarter('2026-03-31')).toEqual({ key: '2026-01', label: 'Jan to Mar 2026' })
    expect(fyQuarter('2026-04-01')).toEqual({ key: '2026-04', label: 'Apr to Jun 2026' })
    expect(fyQuarter('2026-12-31')).toEqual({ key: '2026-10', label: 'Oct to Dec 2026' })
  })
})
