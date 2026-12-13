import { describe, it, expect, beforeAll } from 'vitest'
import {
  buildClaimRows, summariseClaims, unclaimedRodtepInr, isFilingReady, isNotCovered, deadlineLabel, NOT_COVERED_NOTE,
  type RawClaimShipment, type ClaimRow,
} from './rodtep-claims'
import type { LinesRodtep } from './shipment-lines'
import { formatDate } from './date'
import { isoDatesIn } from '@/test/rendered-dates'

// The Meridian demo seed, dated as if seeded on 28 Sept 2026, at the 0.45% it
// was cached with before the table was unhalved (see rodtep-rates-data.test.ts
// for the same rows at 0.9%). The claim rules do not depend on the rate. The fallback FX
// table (USD 84, EUR 91, GBP 107) is the only one in src/lib/fx.ts.
function row(p: Partial<RawClaimShipment> & { id: string; date: string }): RawClaimShipment & { name: string } {
  return {
    name: p.id, shipping_bill_no: `SB-${p.id}`, hs_code: '73043111', shipment_value: 1000,
    value_currency: 'USD', rodtep_rate: 0.45, rodtep_match_type: 'exact',
    rodtep_claimed: false, rodtep_claim_status: 'unclaimed', ...p,
  }
}

const MERIDIAN = [
  row({ id: 's1', date: '2026-07-28', shipment_value: 48500, value_currency: 'USD' }),
  row({ id: 's2', date: '2026-08-11', shipment_value: 61200, value_currency: 'EUR' }),
  row({ id: 's3', date: '2026-06-25', shipment_value: 39800, value_currency: 'GBP', rodtep_claim_status: 'filed', rodtep_claimed: true }),
  row({ id: 's4', date: '2026-05-11', shipment_value: 72400, value_currency: 'USD', rodtep_claim_status: 'credited', rodtep_claimed: true }),
  row({ id: 's5', date: '2026-05-31', shipment_value: 33900, value_currency: 'EUR', rodtep_claim_status: 'rejected' }),
  row({ id: 's6', date: '2026-09-22', shipment_value: 58900, value_currency: 'EUR' }),
  // Pre-shipment: no shipping bill, no rate.
  row({ id: 's7', date: '2026-10-07', shipment_value: 52000, shipping_bill_no: null, rodtep_rate: null, rodtep_match_type: null }),
]
const NO_LINES = new Map()

describe('filing-ready', () => {
  let s: ReturnType<typeof summariseClaims<ClaimRow<RawClaimShipment & { name: string }>>>
  beforeAll(() => { s = summariseClaims(buildClaimRows(MERIDIAN, NO_LINES)) })

  it('a rejected claim is excluded from filing-ready and from its total', () => {
    expect(s.filingReady.map(r => r.id)).not.toContain('s5')
    // s1 18,333 + s2 25,061 + s6 24,120. s5 (13,882) is not in it.
    expect(s.totalFilingReadyInr).toBe(67514)
  })

  it('an unclaimed claim is still included', () => {
    expect(s.filingReady.map(r => r.id)).toEqual(['s1', 's2', 's6'])
  })

  it('a rejected claim stays in the open total, with its own status', () => {
    expect(s.open.map(r => r.id)).toEqual(['s1', 's2', 's5', 's6'])
    expect(s.open.find(r => r.id === 's5')?.rodtep_claim_status).toBe('rejected')
    expect(s.totalOpenInr).toBe(81396)
  })

  it('filed and credited claims are neither open nor filing-ready', () => {
    const ids = [...s.open, ...s.filingReady].map(r => r.id)
    expect(ids).not.toContain('s3')
    expect(ids).not.toContain('s4')
  })

  it('a rejected per-line shipment is excluded too', () => {
    const lines: LinesRodtep = {
      amountInr: 5000, claimable: true, complete: true,
      lines: [{ line: {} as never, ratePct: 0.45, matchType: 'exact', amountInr: 5000, claimable: true }],
    }
    const figures = new Map([['s5', { primaryHs: '73043111', rodtep: lines }]])
    const rows = buildClaimRows(MERIDIAN, figures)
    const s5 = rows.find(r => r.id === 's5')!
    expect(s5.entitlement).toBe(5000)
    expect(isFilingReady(s5)).toBe(false)
    expect(isFilingReady(rows.find(r => r.id === 's1')!)).toBe(true)
  })

  it('a default-rate (not in schedule) claim is open but not filing-ready', () => {
    const rows = buildClaimRows([row({ id: 'd', date: '2026-08-01', rodtep_match_type: 'default', rodtep_rate: 0.5 })], NO_LINES)
    const sum = summariseClaims(rows)
    expect(sum.open).toHaveLength(1)
    expect(sum.filingReady).toHaveLength(0)
  })
})

describe('scheme coverage (RoDTEP notified to 2026-12-31)', () => {
  it('a shipment dated after 2026-12-31 is flagged as not covered', () => {
    expect(isNotCovered('2027-01-01')).toBe(true)
    expect(isNotCovered('2026-12-31')).toBe(false)
    expect(isNotCovered('2026-10-01')).toBe(false)
    expect(isNotCovered('2026-07-28')).toBe(false)
  })

  it('a not-covered row is shown with its figure unchanged but is not filing-ready', () => {
    const late = row({ id: 'late', date: '2027-01-07', shipment_value: 10000 })
    const [r] = buildClaimRows([late], NO_LINES)
    // Calculation unchanged: 10,000 x 84 x 0.45%.
    expect(r.entitlement).toBe(3780)
    expect(isFilingReady(r)).toBe(false)
    expect(summariseClaims([r]).filingReady).toHaveLength(0)
  })

  // "Notified only to" read as permanent; DGFT has extended the scheme on or
  // after the expiry date before (74/2025-26, 41/2026-27).
  it('the not-covered note cannot read as permanent', () => {
    expect(NOTIF_NOTE_CHECK(NOT_COVERED_NOTE)).toBe(true)
  })
})

describe('Dashboard and RoDTEP Recovery agree', () => {
  it('compute the same unclaimed figure from the same rows', () => {
    const dashboard = unclaimedRodtepInr(MERIDIAN, NO_LINES)
    const recovery = summariseClaims(buildClaimRows(MERIDIAN, NO_LINES))
    expect(dashboard.totalInr).toBe(81396)
    expect(recovery.totalOpenInr).toBe(dashboard.totalInr)
    expect(recovery.open).toHaveLength(dashboard.count)
  })

  it('agree when a shipment is valued per invoice line', () => {
    const lines: LinesRodtep = { amountInr: 7348, claimable: true, complete: true, lines: [] }
    const figures = new Map([['s2', { primaryHs: '73043111', rodtep: lines }]])
    const dashboard = unclaimedRodtepInr(MERIDIAN, figures)
    expect(dashboard.totalInr).toBe(81396 - 25061 + 7348)
    expect(summariseClaims(buildClaimRows(MERIDIAN, figures)).totalOpenInr).toBe(dashboard.totalInr)
  })

  it('a row without a shipping bill counts on neither screen', () => {
    const withRate = [row({ id: 'nosb', date: '2026-08-01', shipping_bill_no: null })]
    expect(unclaimedRodtepInr(withRate, NO_LINES)).toEqual({ totalInr: 0, count: 0 })
    expect(buildClaimRows(withRate, NO_LINES)).toHaveLength(0)
  })

  it('numeric columns arriving as strings (PostgREST numeric) give the same figure', () => {
    const asStrings = MERIDIAN.map(r => ({
      ...r,
      shipment_value: r.shipment_value == null ? null : String(r.shipment_value),
      rodtep_rate: r.rodtep_rate == null ? null : String(r.rodtep_rate),
    }))
    expect(unclaimedRodtepInr(asStrings, NO_LINES).totalInr).toBe(81396)
  })
})

describe('deadline label', () => {
  const now = new Date('2026-09-28T06:00:00Z')

  it('says the date is an estimate from the shipment date', () => {
    const d = deadlineLabel('2026-07-28', now)
    expect(d.date).toBe('2027-07-28')
    expect(d.text).toBe('file by ~28 Jul 2027 (est. from shipment date)')
    expect(d.passed).toBe(false)
    expect(d.title).toMatch(/scroll/i)
  })

  it('a passed estimate is not called OVERDUE', () => {
    const d = deadlineLabel('2025-01-10', now)
    expect(d.passed).toBe(true)
    expect(d.text).toBe('est. date passed (~10 Jan 2026, from shipment date)')
    expect(d.text).not.toMatch(/overdue/i)
  })

  it('days left is unchanged from the old 1-year-from-shipment rule', () => {
    expect(deadlineLabel('2025-10-28', now).daysLeft).toBe(30)
  })

  it('keeps the tooltip sentence word for word', () => {
    expect(deadlineLabel('2026-07-28', now).title).toBe(
      'Estimated as one year from the shipment date. The e-scrip is due within one year of the Customs scroll ' +
      'being generated, which is later and is not recorded here. Secondary sources (unconfirmed) say that if no ' +
      'e-scrip is created in that year, Customs creates one automatically.',
    )
  })

  it('never prints YYYY-MM-DD in the text, and keeps date as YYYY-MM-DD, over 96 shipment dates', () => {
    let n = 0
    for (let y = 2024; y <= 2027; y++) {
      for (let m = 1; m <= 12; m++) {
        for (const dd of ['01', '28']) {
          const shipped = `${y}-${String(m).padStart(2, '0')}-${dd}`
          const d = deadlineLabel(shipped, now)
          expect(isoDatesIn(d.text), shipped).toEqual([])
          expect(d.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
          expect(d.text).toContain(formatDate(d.date).replace(/ /g, ' '))
          n++
        }
      }
    }
    expect(n).toBe(96)
  })
})

function NOTIF_NOTE_CHECK(note: string): boolean {
  return note === 'Not covered: no notified rate after 2026-12-31 (DGFT may extend the scheme)'
    && !/notified only|no entitlement|not claimable/i.test(note) && !note.includes(',')
}

describe('the scheme window is tested on the LEO date (Phase 9, D-04)', () => {
  it('SB 30 Dec 2026 with LEO 2 Jan 2027 is not filing-ready; without the LEO date it is', () => {
    const base = { id: 'e', date: '2026-12-30', shipment_value: 10000 }
    expect(isFilingReady(buildClaimRows([row(base)], NO_LINES)[0])).toBe(true)
    expect(isFilingReady(buildClaimRows([{ ...row(base), leo_date: '2027-01-02' }], NO_LINES)[0])).toBe(false)
  })
})
