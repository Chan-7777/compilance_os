import { afterEach, describe, expect, it, vi } from 'vitest'
import { licenceDaysLeft, licenceValidityLabel, obligationPct } from './licences'

describe('licenceValidityLabel', () => {
  it('follows a closed status whatever the day count', () => {
    expect(licenceValidityLabel('aa', 'fulfilled', -5)).toEqual({ text: 'Discharged', tone: 'success' })
    expect(licenceValidityLabel('aa', 'surrendered', 30)).toEqual({ text: 'Surrendered', tone: 'muted' })
    expect(licenceValidityLabel('epcg', 'defaulted', 30)).toEqual({ text: 'Defaulted', tone: 'danger' })
    expect(licenceValidityLabel('aa', 'expired', 30)).toEqual({ text: 'Expired', tone: 'danger' })
  })

  it('reads Expired only for an open licence past its date', () => {
    expect(licenceValidityLabel('aa', 'active', -1)).toEqual({ text: 'Expired', tone: 'danger' })
    expect(licenceValidityLabel('epcg', 'extended', -1)).toEqual({ text: 'Expired', tone: 'danger' })
    expect(licenceValidityLabel('aa', 'extended', -1)).toEqual({ text: '—', tone: 'muted' })
  })

  it('warns within 90 days for AA and 180 for EPCG', () => {
    expect(licenceValidityLabel('aa', 'active', 90)).toEqual({ text: '90d', tone: 'warning' })
    expect(licenceValidityLabel('aa', 'active', 91)).toEqual({ text: '91d', tone: 'success' })
    expect(licenceValidityLabel('epcg', 'active', 180)).toEqual({ text: '180d', tone: 'warning' })
    expect(licenceValidityLabel('epcg', 'active', 181)).toEqual({ text: '181d', tone: 'success' })
    expect(licenceValidityLabel('epcg', 'active', 400)).toEqual({ text: '1y 1m', tone: 'success' })
  })
})

describe('licenceDaysLeft', () => {
  const tz = process.env.TZ
  afterEach(() => {
    vi.useRealTimers()
    process.env.TZ = tz
  })

  it('is 0 on the date itself and -1 the day after', () => {
    expect(licenceDaysLeft('2027-03-10', '2027-03-10')).toBe(0)
    expect(licenceDaysLeft('2027-03-10', '2027-03-11')).toBe(-1)
  })

  it("counts from the user's calendar day at the IST boundary", () => {
    process.env.TZ = 'Asia/Kolkata'
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-03-09T19:00:00Z')) // 10 Mar, 00:30 in India
    expect(licenceDaysLeft('2027-03-10')).toBe(0)
  })
})

describe('obligationPct', () => {
  it('reads 100 only when met to the paisa, and rounds down below', () => {
    expect(obligationPct(1000, 1000)).toBe(100)
    expect(obligationPct(999.99, 1000)).toBe(99)
    expect(obligationPct(409.9, 1000)).toBe(40)
    expect(obligationPct(10, null)).toBe(0)
    expect(obligationPct(10, 0)).toBe(0)
  })
})
