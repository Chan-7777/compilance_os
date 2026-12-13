import { describe, it, expect } from 'vitest'
import {
  deriveFobValue,
  rodtepEntitlement,
  isRodtepNotified,
  applicableRodtepRate,
  resolveScheduledRate,
  datedRodtepRate,
  noRodtepRateReason,
  NOTIF60_NOTE,
  RODTEP_NOTIFIED_UNTIL,
  type RodtepRateRow, rodtepRateDate } from './rodtep'

describe('deriveFobValue', () => {
  it('passes an FOB value through exactly', () => {
    expect(deriveFobValue({ value: 100000, basis: 'fob' })).toEqual({ fob: 100000, assumed: false })
  })

  it('subtracts freight and insurance from a CIF value', () => {
    // This is the over-claim bug: 100000 CIF is NOT 100000 of claimable FOB.
    expect(deriveFobValue({ value: 100000, basis: 'cif', freight: 8000, insurance: 1200 }))
      .toEqual({ fob: 90800, assumed: false })
  })

  it('subtracts freight only from a CFR value', () => {
    expect(deriveFobValue({ value: 100000, basis: 'cfr', freight: 8000 }))
      .toEqual({ fob: 92000, assumed: false })
  })

  it('refuses to guess when a CIF value has no freight or insurance', () => {
    const r = deriveFobValue({ value: 100000, basis: 'cif' })
    expect(r.fob).toBeNull()
    expect(r.note).toMatch(/freight and insurance/i)
  })

  it('refuses to guess when a CFR value has no freight', () => {
    expect(deriveFobValue({ value: 100000, basis: 'cfr' }).fob).toBeNull()
  })

  it('treats an unrecorded Incoterm as FOB but flags the assumption', () => {
    const r = deriveFobValue({ value: 100000, basis: 'unknown' })
    expect(r.fob).toBe(100000)
    expect(r.assumed).toBe(true)
    expect(r.note).toMatch(/overstated/i)
  })

  it('never returns a negative FOB when charges exceed the value', () => {
    expect(deriveFobValue({ value: 1000, basis: 'cif', freight: 900, insurance: 500 }).fob).toBe(0)
  })

  it('rejects a missing or non-numeric value', () => {
    expect(deriveFobValue({ value: NaN, basis: 'fob' }).fob).toBeNull()
    expect(deriveFobValue({ value: -5, basis: 'fob' }).fob).toBeNull()
  })
})

describe('isRodtepNotified', () => {
  it('is notified on the last notified day', () => {
    expect(isRodtepNotified(RODTEP_NOTIFIED_UNTIL)).toBe(true)
  })

  it('is not notified the day after', () => {
    expect(isRodtepNotified('2027-01-01')).toBe(false)
  })

  // Notification 41/2026-27 (30.09.2026) continues the scheme to 31.12.2026,
  // rates and value caps as on 30.09.2026.
  it('is notified to 31 Dec 2026 under Notification 41/2026-27', () => {
    expect(RODTEP_NOTIFIED_UNTIL).toBe('2026-12-31')
    expect(isRodtepNotified('2026-10-01')).toBe(true)
    expect(isRodtepNotified('2026-12-31')).toBe(true)
  })

  it('the Notification 60 note cites the continuation to 31 Dec 2026', () => {
    expect(NOTIF60_NOTE).toContain('continued to 31 Dec 2026 (Notification 41/2026-27)')
  })

  it('is notified for earlier exports', () => {
    expect(isRodtepNotified('2026-05-18')).toBe(true)
  })
})

describe('rodtepEntitlement', () => {
  it('computes FOB x rate and rounds to whole rupees', () => {
    // 84,000 INR FOB at 1.2% = 1,008
    expect(rodtepEntitlement({ fobInr: 84000, ratePct: 1.2, letExportDate: '2026-03-15' }))
      .toEqual({ amountInr: 1008, claimable: true })
  })

  it('refuses to produce a figure after the notified window closes', () => {
    const r = rodtepEntitlement({ fobInr: 84000, ratePct: 1.2, letExportDate: '2027-01-05' })
    expect(r.claimable).toBe(false)
    expect(r.amountInr).toBeNull()
    expect(r.note).toContain(RODTEP_NOTIFIED_UNTIL)
  })

  it('returns nothing claimable when FOB could not be established', () => {
    expect(rodtepEntitlement({ fobInr: null, ratePct: 1.2, letExportDate: '2026-03-15' }).claimable).toBe(false)
  })

  it('returns nothing claimable when there is no rate', () => {
    expect(rodtepEntitlement({ fobInr: 84000, ratePct: 0, letExportDate: '2026-03-15' }).claimable).toBe(false)
  })

  it('does not claim on a CIF value that was never reduced to FOB', () => {
    // End-to-end guard on the actual bug: the CIF figure must not reach entitlement.
    const cif = deriveFobValue({ value: 100000, basis: 'cif', freight: 8000, insurance: 1200 })
    const claimed = rodtepEntitlement({ fobInr: cif.fob, ratePct: 1.2, letExportDate: '2026-03-15' })
    const naive = rodtepEntitlement({ fobInr: 100000, ratePct: 1.2, letExportDate: '2026-03-15' })
    expect(claimed.amountInr).toBe(1090)
    expect(naive.amountInr).toBe(1200)
    expect(claimed.amountInr!).toBeLessThan(naive.amountInr!)
  })
})

// Notification 60/2025-26 (23 Feb 2026) cut every Appendix 4R rate to 50%;
// its corrigendum (24 Feb) excluded Ch 01-24. Notification 66/2025-26 as
// corrected the same day restored full rates from 23 Mar 2026. So only a
// Ch 25+ export with a let-export date 23 Feb - 22 Mar 2026 gets half.
describe('applicableRodtepRate (Notification 60 window)', () => {
  it('keeps the scheduled rate outside the window', () => {
    expect(applicableRodtepRate(0.9, '73043111', '2026-06-15')).toBe(0.9)
    expect(applicableRodtepRate(0.9, '73043111', '2025-12-01')).toBe(0.9)
  })

  it('halves a Ch 25+ rate inside the window', () => {
    expect(applicableRodtepRate(0.9, '73043111', '2026-03-01')).toBe(0.45)
  })

  it('treats 23 Feb and 22 Mar as inside, 22 Feb and 23 Mar as outside', () => {
    expect(applicableRodtepRate(0.9, '73043111', '2026-02-22')).toBe(0.9)
    expect(applicableRodtepRate(0.9, '73043111', '2026-02-23')).toBe(0.45)
    expect(applicableRodtepRate(0.9, '73043111', '2026-03-22')).toBe(0.45)
    expect(applicableRodtepRate(0.9, '73043111', '2026-03-23')).toBe(0.9)
  })

  it('never halves Ch 01-24, 23 Feb included (judgement call on the corrigendum)', () => {
    expect(applicableRodtepRate(0.5, '03011100', '2026-02-23')).toBe(0.5)
    expect(applicableRodtepRate(2.4, '2404.11', '2026-03-01')).toBe(2.4)
    expect(applicableRodtepRate(1.3, '25010010', '2026-03-01')).toBe(0.65)
  })

  it('keeps precision for the smallest rates', () => {
    expect(applicableRodtepRate(0.01, '28011000', '2026-03-01')).toBe(0.005)
  })

  it('reads a dotted HS code and a Date', () => {
    expect(applicableRodtepRate(0.9, '7304.31.11', new Date('2026-03-01T00:00:00Z'))).toBe(0.45)
  })

  it('does not halve when the date is missing or unreadable', () => {
    expect(applicableRodtepRate(0.9, '73043111', null)).toBe(0.9)
    expect(applicableRodtepRate(0.9, '73043111', undefined)).toBe(0.9)
    expect(applicableRodtepRate(0.9, '73043111', '')).toBe(0.9)
    expect(applicableRodtepRate(0.9, '73043111', 'not a date')).toBe(0.9)
  })

  it('does not halve when the HS code has no chapter', () => {
    expect(applicableRodtepRate(0.9, '', '2026-03-01')).toBe(0.9)
  })
})

const row = (hs_code: string, rate: number | string, valid_from: string | null = null, valid_until: string | null = null): RodtepRateRow =>
  ({ hs_code, rate, valid_from, valid_until })

describe('resolveScheduledRate (rows sharing the 6-digit sub-heading)', () => {
  // 21069020 is printed NIL in Appendix 4R; its siblings are 0.9%.
  const sub2106 = [row('21069011', 0.9), row('21069020', 0), row('21069099', '0.9000')]

  it('resolves a NIL line to NIL, not to a sibling by prefix', () => {
    expect(resolveScheduledRate(sub2106, '21069020')).toEqual({
      rate: 0, matchType: 'exact', matchedHs: '21069020', validFrom: null, validUntil: null,
    })
  })

  it('never uses a NIL line as a prefix match', () => {
    expect(resolveScheduledRate([row('21069020', 0), row('21069099', 0.9)], '21069000'))
      .toMatchObject({ rate: 0.9, matchType: 'prefix', matchedHs: '21069099' })
  })

  it('only NIL siblings: no rate by prefix, the default placeholder', () => {
    expect(resolveScheduledRate([row('41012010', 0), row('41012020', 0)], '41012099'))
      .toEqual({ rate: 0.5, matchType: 'default', matchedHs: null })
  })

  it('prefix is deterministic: the lowest tariff item still in the schedule', () => {
    const rows = [row('21069099', 0.9), row('21069011', 0.7, null, '2026-04-30'), row('21069030', 1.1)]
    expect(resolveScheduledRate(rows, '21069000')).toMatchObject({ matchedHs: '21069030', rate: 1.1 })
    // An omitted line is used only when nothing current shares the prefix.
    expect(resolveScheduledRate([row('21069050', 0.9, null, '2026-04-30')], '21069000'))
      .toMatchObject({ matchedHs: '21069050', matchType: 'prefix', validUntil: '2026-04-30' })
  })

  it("carries the exact row's validity window, and reads numeric strings", () => {
    expect(resolveScheduledRate([row('21069051', '0.9000', '2026-05-01')], '21069051')).toEqual({
      rate: 0.9, matchType: 'exact', matchedHs: '21069051', validFrom: '2026-05-01', validUntil: null,
    })
  })

  it('pads a short code to 8 digits, as the lookup always has', () => {
    expect(resolveScheduledRate([row('73043100', 0.9)], '730431')).toMatchObject({ matchType: 'exact', rate: 0.9 })
  })

  it('nothing in the sub-heading: the default placeholder', () => {
    expect(resolveScheduledRate([], '99999999')).toEqual({ rate: 0.5, matchType: 'default', matchedHs: null })
  })
})

describe('datedRodtepRate (tariff-line validity, then Notification 60)', () => {
  const exact = (rate: number, validFrom: string | null = null, validUntil: string | null = null) =>
    ({ rate, matchType: 'exact' as const, matchedHs: 'x', validFrom, validUntil })

  it('a line omitted w.e.f. 1 May 2026 (15/2026-27) has its rate to 30 Apr and none after', () => {
    expect(datedRodtepRate(exact(0.9, null, '2026-04-30'), '21069050', '2026-04-30')).toBe(0.9)
    expect(datedRodtepRate(exact(0.9, null, '2026-04-30'), '21069050', '2026-05-01')).toBe(0)
  })

  it('a line added w.e.f. 1 May 2026 has no rate before it', () => {
    expect(datedRodtepRate(exact(0.9, '2026-05-01'), '21069051', '2026-04-30')).toBe(0)
    expect(datedRodtepRate(exact(0.9, '2026-05-01'), '21069051', '2026-05-01')).toBe(0.9)
  })

  it('still halves Ch 25+ in the Notification 60 window', () => {
    expect(datedRodtepRate(exact(0.9), '73043111', '2026-03-01')).toBe(0.45)
    expect(datedRodtepRate(exact(0.9), '21069011', '2026-03-01')).toBe(0.9)
  })

  it('NIL stays NIL on any date', () => {
    expect(datedRodtepRate(exact(0), '21069020', '2026-06-01')).toBe(0)
  })

  it('the default placeholder is never dated', () => {
    expect(datedRodtepRate({ rate: 0.5, matchType: 'default' }, '73043111', '2026-03-01')).toBe(0.5)
  })

  it('no date (or an unreadable one): validity as of today, never the half rate', () => {
    expect(datedRodtepRate(exact(0.9, null, '2026-04-30'), '21069050', null, '2026-09-30')).toBe(0)
    expect(datedRodtepRate(exact(0.9), '73043111', null, '2026-03-01')).toBe(0.9)
    expect(datedRodtepRate(exact(0.9), '73043111', 'not a date', '2026-03-01')).toBe(0.9)
    expect(datedRodtepRate(exact(0.9, '2026-05-01'), '21069051', undefined, '2026-04-01')).toBe(0)
  })

  it("a prefix match is dated by the matched row's window too", () => {
    const r = { rate: 0.9, matchType: 'prefix' as const, matchedHs: '21069050', validFrom: null, validUntil: '2026-04-30' }
    expect(datedRodtepRate(r, '21069000', '2026-06-01')).toBe(0)
  })
})

describe('noRodtepRateReason (why a scheduled line has no rate)', () => {
  const r = (rate: number, validFrom: string | null = null, validUntil: string | null = null) =>
    ({ rate, matchType: 'exact' as const, matchedHs: '21069050', validFrom, validUntil })

  it('says NIL for a line printed NIL', () => {
    expect(noRodtepRateReason({ ...r(0), matchedHs: '21069020' }, '2026-09-30'))
      .toBe('Tariff item 21069020 is printed NIL in Appendix 4R: listed, not eligible for RoDTEP.')
  })

  it('names the last valid day of an omitted line', () => {
    expect(noRodtepRateReason(r(0.9, null, '2026-04-30'), '2026-05-01'))
      .toBe('Tariff item 21069050 left Appendix 4R after 2026-04-30 (omitted by a later notification). Check the current tariff item.')
  })

  it('names the first day of a line added later', () => {
    expect(noRodtepRateReason({ ...r(0.9, '2026-05-01'), matchedHs: '21069051' }, '2026-04-30'))
      .toBe('Tariff item 21069051 is in Appendix 4R only from 2026-05-01.')
  })

  it('is undefined when the line has a rate on that day, or for the placeholder', () => {
    expect(noRodtepRateReason(r(0.9, null, '2026-04-30'), '2026-04-30')).toBeUndefined()
    expect(noRodtepRateReason({ rate: 0.5, matchType: 'default', matchedHs: null }, '2026-09-30')).toBeUndefined()
  })
})

describe('rodtepRateDate (Phase 9, D-04)', () => {
  it('is the LEO date when one is recorded, otherwise the shipment date', () => {
    expect(rodtepRateDate({ date: '2026-02-20', leo_date: '2026-02-24' })).toBe('2026-02-24')
    expect(rodtepRateDate({ date: '2026-02-20' })).toBe('2026-02-20')
    expect(rodtepRateDate({ date: '2026-02-20', leo_date: null })).toBe('2026-02-20')
    expect(rodtepRateDate({ date: '2026-02-20', leo_date: '24/02/2026' })).toBe('2026-02-20')
  })
})
