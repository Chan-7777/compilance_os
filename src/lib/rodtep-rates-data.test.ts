import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildClaimRows, summariseClaims, type RawClaimShipment } from './rodtep-claims'

// scripts/data/rodtep_rates_extracted.json is what scripts/seed_rodtep.mjs
// loads into rodtep_rates. It must be the unhalved DGFT Appendix 4R
// (w.e.f. 10.10.2024), parsed by scripts/extract_rodtep_4r.py from the PDF in
// docs/. Notification 60/2025-26's 50% cut is applied by date in code
// (applicableRodtepRate), never baked into the table.

const read = (p: string) => readFileSync(resolve(process.cwd(), p))
const json = <T>(p: string): T => JSON.parse(read(p).toString('utf8')) as T

const RATES = json<Record<string, number>>('scripts/data/rodtep_rates_extracted.json')
// The table as seeded on 18 Mar 2026: Ch 25+ halved. Kept only for this check.
const HALVED = json<Record<string, number>>('scripts/data/rodtep_rates_halved_20260318.json')

// Rows the 18 Mar extraction got wrong (a decimal slip, x10), read against the
// PDF by hand on 29 Sept 2026. Doubling them would not have fixed them.
const EXTRACTION_ERRORS: Record<string, number> = {
  '73051919': 0.9, '73142090': 0.5, '74071090': 0.3, '74151000': 0.3,
}

describe('rodtep_rates source', () => {
  it('was generated from the DGFT PDF committed in docs/', () => {
    const src = json<{ file: string; sha256: string; rows: number }>('scripts/data/rodtep_rates_source.json')
    expect(createHash('sha256').update(read(src.file)).digest('hex')).toBe(src.sha256)
    expect(src.rows).toBe(Object.keys(RATES).length)
  })

  it('has every tariff line of the appendix, including the 16 the old table dropped', () => {
    expect(Object.keys(RATES)).toHaveLength(10517)
    for (const hs of Object.keys(HALVED)) expect(RATES).toHaveProperty(hs)
    expect(RATES['23012011']).toBe(2.2)
    expect(RATES['87021019']).toBe(0.6)
    expect(RATES['73061929']).toBe(0.9)
  })

  it('carries the unhalved rate for the Meridian demo HS code', () => {
    expect(RATES['73043111']).toBe(0.9)
  })

  it('fixes the four rows the old extraction got wrong', () => {
    for (const [hs, rate] of Object.entries(EXTRACTION_ERRORS)) expect(RATES[hs]).toBe(rate)
  })

  it('cross-check: equals the old table x2 for Ch 25+ and unchanged for Ch 01-24', () => {
    const off: string[] = []
    for (const [hs, old] of Object.entries(HALVED)) {
      if (hs in EXTRACTION_ERRORS) continue
      const expected = Number(hs.slice(0, 2)) >= 25 ? Math.round(old * 2 * 10000) / 10000 : old
      if (RATES[hs] !== expected) off.push(`${hs}: ${RATES[hs]} vs ${expected}`)
    }
    expect(off).toEqual([])
  })

  it('fits rodtep_rates.rate numeric(6,4)', () => {
    for (const r of Object.values(RATES)) {
      expect(r).toBeGreaterThan(0)
      expect(r).toBeLessThan(100)
      expect(Math.round(r * 10000) / 10000).toBe(r)
    }
  })
})

// The Meridian demo rows (rodtep-claims.test.ts), all dated after 22 Mar 2026,
// at the rate the table now gives. Was open 81,396 / filing-ready 67,514 at 0.45%.
describe('Meridian demo at the restored rate', () => {
  const rate = RATES['73043111']
  const row = (id: string, date: string, v: number, c: string,
    status: RawClaimShipment['rodtep_claim_status'] = 'unclaimed'): RawClaimShipment & { name: string } => ({
    id, name: id, date, shipping_bill_no: `SB-${id}`, hs_code: '73043111', shipment_value: v, value_currency: c,
    rodtep_rate: rate, rodtep_match_type: 'exact', rodtep_claimed: status === 'filed' || status === 'credited',
    rodtep_claim_status: status,
  })
  const s = summariseClaims(buildClaimRows([
    row('s1', '2026-07-28', 48500, 'USD'),
    row('s2', '2026-08-11', 61200, 'EUR'),
    row('s3', '2026-06-25', 39800, 'GBP', 'filed'),
    row('s4', '2026-05-11', 72400, 'USD', 'credited'),
    row('s5', '2026-05-31', 33900, 'EUR', 'rejected'),
    row('s6', '2026-09-22', 58900, 'EUR'),
  ], new Map()))

  it('open = 36,666 + 50,123 + 27,764 + 48,239', () => {
    expect(s.totalOpenInr).toBe(162792)
  })

  it('filing-ready = 36,666 + 50,123 + 48,239 across 3', () => {
    expect(s.filingReady).toHaveLength(3)
    expect(s.totalFilingReadyInr).toBe(135028)
  })
})

// scripts/data/rodtep_rates_rows.json is what seed_rodtep.mjs upserts: the
// appendix above, its NIL lines at 0, and the lines Notifications 39/2024-25,
// 10/2025-26 and 15/2026-27 add (valid_from) or omit (valid_until), parsed by
// scripts/extract_rodtep_amendments.py from the DGFT annexures in docs/.
interface SeedRow { rate: number; valid_from: string | null; valid_until: string | null }
interface Amendment { notification: string; file: string; sha256: string; notice: string; noticeSha256: string; added: Record<string, number | 'NIL'>; omitted: string[] }

const ROWS = json<Record<string, SeedRow>>('scripts/data/rodtep_rates_rows.json')
const AMENDMENTS = json<{ notifications: Amendment[] }>('scripts/data/rodtep_amendments.json').notifications

describe('rodtep_rates seed rows (appendix + NIL + amendments)', () => {
  it('were generated from the DGFT annexures and notices committed in docs/', () => {
    expect(AMENDMENTS.map(a => a.notification)).toEqual(['39/2024-25', '10/2025-26', '15/2026-27'])
    for (const a of AMENDMENTS) {
      expect(createHash('sha256').update(read(a.file)).digest('hex')).toBe(a.sha256)
      expect(createHash('sha256').update(read(a.notice)).digest('hex')).toBe(a.noticeSha256)
    }
  })

  it('15/2026-27 matches the counts its notice states: 142 added, 50 omitted', () => {
    const n15 = AMENDMENTS[2]
    expect(Object.keys(n15.added)).toHaveLength(142)
    expect(n15.omitted).toHaveLength(50)
  })

  it('has 10,517 appendix rows + 27 NIL + 38 + 175 + 142 new lines', () => {
    expect(Object.keys(ROWS)).toHaveLength(10517 + 27 + 38 + 175 + 142)
  })

  it('changes no appendix rate', () => {
    for (const [hs, rate] of Object.entries(RATES)) expect(ROWS[hs].rate).toBe(rate)
  })

  it('carries NIL lines as 0, so they never borrow a sibling\'s rate by prefix', () => {
    expect(ROWS['21069020']).toEqual({ rate: 0, valid_from: null, valid_until: null })
    expect(ROWS['21069011'].rate).toBe(0.9)
    expect(Object.values(ROWS).filter(r => r.rate === 0)).toHaveLength(27)
  })

  it('dates omissions to the day before the notification takes effect', () => {
    expect(ROWS['29061100']).toMatchObject({ rate: 1.6, valid_until: '2024-10-09' })   // 39/2024-25
    expect(ROWS['10063010'].valid_until).toBe('2025-04-30')                            // 10/2025-26
    expect(ROWS['21069050']).toEqual({ rate: 0.9, valid_from: null, valid_until: '2026-04-30' }) // 15/2026-27
    expect(Object.values(ROWS).filter(r => r.valid_until)).toHaveLength(13 + 62 + 50)
  })

  it('dates additions from the day the notification takes effect', () => {
    expect(ROWS['29061110']).toEqual({ rate: 1.6, valid_from: '2024-10-10', valid_until: null })
    expect(ROWS['10063011']).toEqual({ rate: 0.9, valid_from: '2025-05-01', valid_until: null })
    expect(ROWS['21069051']).toEqual({ rate: 0.9, valid_from: '2026-05-01', valid_until: null })
    expect(ROWS['03061910']).toEqual({ rate: 3, valid_from: '2026-05-01', valid_until: null })
  })

  it('keeps the gold and platinum lines on 10/2025-26 page 8, above its Annexure-B label', () => {
    expect(ROWS['71081310']).toEqual({ rate: 0.01, valid_from: '2025-05-01', valid_until: null })
    expect(ROWS['71101990']).toEqual({ rate: 0.01, valid_from: '2025-05-01', valid_until: null })
    expect(ROWS['71101900'].valid_until).toBe('2025-04-30')
  })

  it('a line added by 10/2025-26 and omitted by 15/2026-27 has both ends', () => {
    expect(ROWS['29333210']).toEqual({ rate: 0.7, valid_from: '2025-05-01', valid_until: '2026-04-30' })
  })

  it('still leaves out the rupees-per-unit lines', () => {
    const src = json<{ specificRate: Record<string, string> }>('scripts/data/rodtep_rates_source.json')
    for (const hs of Object.keys(src.specificRate)) expect(ROWS).not.toHaveProperty(hs)
  })
})
