import { describe, it, expect, afterEach } from 'vitest'
import { FTA_DATABASE, applyFTARows } from './fta'
import type { CountryCode } from '@/types'

// FIX-18 / HR-9: each destination's FTA status is backed by a primary-source
// citation (an official government or EU page, the date it was read, the line
// that was read). Secondary sources (news, consultancies, blogs) are not accepted.

const countries: CountryCode[] = ['EU', 'US', 'UK', 'UAE', 'Japan', 'Australia']
const OFFICIAL_HOST = /(^|\.)(europa\.eu|gov(\.[a-z]{2})?|go\.jp)$/

describe('FTA_DATABASE cites a primary source for every status', () => {
  it.each(countries)('%s has a source with an https URL, a retrieval date and a quoted line', c => {
    const { source } = FTA_DATABASE[c]
    expect(source).toBeDefined()
    expect(source!.title.trim().length).toBeGreaterThan(0)
    const url = new URL(source!.url)
    expect(url.protocol).toBe('https:')
    expect(url.hostname).toMatch(OFFICIAL_HOST)
    expect(source!.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(source!.quote.trim().length).toBeGreaterThan(20)
  })

  it('India is not an RCEP party, so Japan is not described as an RCEP route', () => {
    const japan = FTA_DATABASE.Japan
    expect(japan.name).not.toMatch(/RCEP/i)
    expect(japan.notes).not.toMatch(/RCEP/i)
  })
})

describe('a database row that changes the status drops the built-in citation', () => {
  const snapshot = structuredClone(FTA_DATABASE)
  afterEach(() => {
    for (const c of countries) FTA_DATABASE[c] = structuredClone(snapshot[c])
  })

  it('keeps the citation when the row repeats the cited status', () => {
    applyFTARows([{ country_code: 'UAE', status: 'Active', updated_at: '2026-10-01T00:00:00Z' }])
    expect(FTA_DATABASE.UAE.source).toBeDefined()
  })

  it('removes the citation when the row says something else (it would no longer back the status)', () => {
    applyFTARows([{ country_code: 'UAE', status: 'No FTA', updated_at: '2026-10-01T00:00:00Z' }])
    expect(FTA_DATABASE.UAE.status).toBe('No FTA')
    expect(FTA_DATABASE.UAE.source).toBeUndefined()
  })
})
