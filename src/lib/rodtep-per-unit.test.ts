import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  resolveScheduledRate,
  datedRodtepRate,
  noRodtepRateReason,
  rodtepResultView,
  RODTEP_PER_UNIT_CODES,
  type RodtepRateRow,
} from './rodtep'

// Appendix 4R prints 98 lines as rupees per unit ("Rs. 400"), not a % of FOB.
// They are not in rodtep_rates, so they used to take a sibling's % by
// 6-digit prefix (85044030 -> 85044010's 0.7%) or the 0.5% placeholder.
const source = JSON.parse(readFileSync(resolve(__dirname, '../../scripts/data/rodtep_rates_source.json'), 'utf8')) as
  { specificRate: Record<string, string> }

const row = (hs_code: string, rate: number): RodtepRateRow => ({ hs_code, rate, valid_from: null, valid_until: null })

describe('per-unit lines (Appendix 4R rupees per unit)', () => {
  it('lists exactly the 98 per-unit lines in rodtep_rates_source.json', () => {
    expect([...RODTEP_PER_UNIT_CODES].sort()).toEqual(Object.keys(source.specificRate).sort())
    expect(RODTEP_PER_UNIT_CODES.size).toBe(98)
  })

  it('does not borrow a sibling % rate by 6-digit prefix', () => {
    const r = resolveScheduledRate([row('85044010', 0.7), row('85044021', 0.7)], '85044030')
    expect(r).toMatchObject({ rate: 0, matchType: 'exact', matchedHs: '85044030', perUnit: true })
  })

  it('does not fall back to the 0.5% placeholder when no sibling exists', () => {
    const r = resolveScheduledRate([], '44011110')
    expect(r).toMatchObject({ rate: 0, matchType: 'exact', matchedHs: '44011110', perUnit: true })
  })

  it('resolves every per-unit line to rate 0, never a %', () => {
    for (const hs of RODTEP_PER_UNIT_CODES) {
      const r = resolveScheduledRate([row(hs.slice(0, 6) + '99', 1.2)], hs)
      expect(r.rate, hs).toBe(0)
      expect(r.perUnit, hs).toBe(true)
      expect(datedRodtepRate(r, hs, '2026-09-01')).toBe(0)
    }
  })

  it('says "rate not in table (per-unit)", with no % in the reason', () => {
    const reason = noRodtepRateReason(resolveScheduledRate([], '85171300'), '2026-10-01')
    expect(reason).toContain('rate not in table (per-unit)')
    expect(reason).not.toContain('%')
  })

  it('leaves a % line in the same sub-heading alone', () => {
    expect(resolveScheduledRate([row('85044010', 0.7)], '85044010')).toMatchObject({ rate: 0.7, matchType: 'exact' })
  })
})

describe('calculator result view (badge and rate text)', () => {
  const day = '2026-10-01'

  it('NIL line: badge says NIL (not eligible), not a success colour', () => {
    const v = rodtepResultView(resolveScheduledRate([row('21069020', 0), row('21069011', 0.9)], '21069020'), day)
    expect(v.badge).toBe('NIL (not eligible)')
    expect(v.tone).not.toBe('success')
    expect(v.rateText).toBe('NIL')
    expect(v.showCalculation).toBe(false)
    // The badge tooltip must not say "Filing-ready" (seen live 6 Oct).
    expect(v.hint).toContain('printed NIL')
    expect(v.hint).not.toMatch(/filing-ready/i)
  })

  it('per-unit line: no % rate anywhere in the view', () => {
    const v = rodtepResultView(resolveScheduledRate([row('85044010', 0.7)], '85044030'), day)
    expect(v.tone).not.toBe('success')
    expect(v.badge).not.toMatch(/exact/i)
    expect(v.rateText).not.toContain('%')
    expect(v.showCalculation).toBe(false)
    expect(v.hint).toContain('rate not in table (per-unit)')
  })

  it('omitted line (rate > 0 but outside its window): not a success colour', () => {
    const v = rodtepResultView({ rate: 0.9, matchType: 'exact', matchedHs: '21069050', validFrom: null, validUntil: '2026-04-30' }, day)
    expect(v.tone).not.toBe('success')
    expect(v.showCalculation).toBe(false)
  })

  it('exact line with a rate: Exact match, success, % shown', () => {
    const v = rodtepResultView(resolveScheduledRate([row('73043111', 0.9)], '73043111'), day)
    expect(v).toEqual({ badge: 'Exact match', tone: 'success', rateText: '0.9%', showCalculation: true })
  })

  it('prefix and default keep their badges', () => {
    expect(rodtepResultView(resolveScheduledRate([row('73043111', 0.9)], '73043119'), day))
      .toMatchObject({ badge: 'Estimated', tone: 'amber', showCalculation: true })
    expect(rodtepResultView(resolveScheduledRate([], '99999999'), day))
      .toMatchObject({ badge: 'Not in schedule', tone: 'danger', showCalculation: true })
  })
})
