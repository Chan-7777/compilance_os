import { describe, it, expect } from 'vitest'
import { euGspStatusForIndia, EU_GSP_INDIA_SUSPENDED, US_GSP_NOTE, UK_TRADE_NOTE } from './gsp'

// Primary sources, read 6 Oct 2026:
// - Reg (EU) 2025/1909, Annex (OJ L 2025/1909, 25.9.2025): India S-5, S-6a, S-7a,
//   S-7b, S-11a, S-13, S-14, S-15a, S-15b, S-16, S-17a, S-17b; applies 1.1.2026
//   to 31.12.2028 or the expiry of Reg 978/2012 if earlier.
// - Reg 978/2012 Annex V (consolidated 28.11.2023): chapters of each section.
const day = '2026-10-06'

describe('EU GSP for India (Reg (EU) 2025/1909)', () => {
  it('lists exactly the 12 suspended sections', () => {
    expect(EU_GSP_INDIA_SUSPENDED.sections.map(s => s.code)).toEqual(
      ['S-5', 'S-6a', 'S-7a', 'S-7b', 'S-11a', 'S-13', 'S-14', 'S-15a', 'S-15b', 'S-16', 'S-17a', 'S-17b'])
    expect(EU_GSP_INDIA_SUSPENDED.regulation).toContain('2025/1909')
  })

  it("Meridian's seamless pipes (7304) are suspended under S-15a", () => {
    expect(euGspStatusForIndia('73043111', day)).toMatchObject({ status: 'suspended', section: 'S-15a' })
    expect(euGspStatusForIndia('7304.41.10', day)).toMatchObject({ status: 'suspended', section: 'S-15a' })
  })

  it('ferro-alloys (7202) are S-15a; other Ch 72 goods are not GSP products at all', () => {
    expect(euGspStatusForIndia('72021100', day)).toMatchObject({ status: 'suspended', section: 'S-15a' })
    expect(euGspStatusForIndia('72081000', day).status).toBe('not-covered')
  })

  it('one code per suspended section resolves to that section', () => {
    const cases: [string, string][] = [
      ['27101990', 'S-5'], ['29051100', 'S-6a'], ['39231000', 'S-7a'], ['40111000', 'S-7b'],
      ['52081100', 'S-11a'], ['69072100', 'S-13'], ['71131910', 'S-14'], ['74111000', 'S-15b'],
      ['84137010', 'S-16'], ['86079100', 'S-17a'], ['87089900', 'S-17b'],
    ]
    for (const [hs, sec] of cases) expect(euGspStatusForIndia(hs, day), hs).toMatchObject({ status: 'suspended', section: sec })
  })

  it('apparel (Ch 61, S-11b) is not suspended for India', () => {
    expect(euGspStatusForIndia('61091000', day).status).toBe('available')
  })

  it('from 1 Jan 2027 (new GSP regulation) and before 2026 the status is unconfirmed', () => {
    expect(euGspStatusForIndia('73043111', '2027-01-01').status).toBe('unconfirmed')
    expect(euGspStatusForIndia('73043111', '2025-12-31').status).toBe('unconfirmed')
    expect(euGspStatusForIndia('73043111', '2026-12-31').status).toBe('suspended')
  })

  it('needs at least a chapter', () => {
    expect(euGspStatusForIndia('', day).status).toBe('unknown-hs')
    expect(euGspStatusForIndia('7', day).status).toBe('unknown-hs')
  })

  it('the note cites the regulation and says what is unconfirmed', () => {
    const r = euGspStatusForIndia('73043111', day)
    expect(r.note).toContain('2025/1909')
    expect(euGspStatusForIndia('73043111', '2027-02-01').note).toMatch(/unconfirmed/i)
  })
})

describe('US and UK notes', () => {
  it('US: designation terminated 5 June 2019, programme lapsed 31 Dec 2020', () => {
    expect(US_GSP_NOTE).toContain('Proclamation 9902')
    expect(US_GSP_NOTE).toContain('5 June 2019')
    expect(US_GSP_NOTE).toContain('31 Dec 2020')
    expect(US_GSP_NOTE).not.toMatch(/restored/i)
  })
  it('UK: CETA in force 15 July 2026, DCTS usable until 15 July 2028', () => {
    expect(UK_TRADE_NOTE).toContain('15 July 2026')
    expect(UK_TRADE_NOTE).toContain('15 July 2028')
  })
})
