import { describe, expect, it } from 'vitest'
import {
  IGST_STATUS_LABEL,
  igstClaimFigure,
  igstRefundShown,
  igstTotals,
  type IgstFigureRow,
} from './igst-figures'

// Expected values are worked out by hand from the four expressions IGSTTracker.tsx
// used before the move (totals) and its refundCell (truthiness on refund_amount).
// Do not tidy either: the cell uses truthiness, the totals use ??.

const row = (over: Partial<IgstFigureRow>): IgstFigureRow => ({
  igst_paid: 1000,
  refund_amount: null,
  refund_status: 'filed',
  ...over,
})

describe('igstRefundShown (the refund cell)', () => {
  it('shows the recorded refund when there is one', () => {
    expect(igstRefundShown(row({ refund_amount: 1200.5, refund_status: 'sanctioned' }))).toBe(1200.5)
  })
  it('shows the amount paid once credited with no recorded refund', () => {
    expect(igstRefundShown(row({ igst_paid: 900, refund_amount: null, refund_status: 'credited' }))).toBe(900)
  })
  it('shows nothing for a filed claim with no refund', () => {
    expect(igstRefundShown(row({ refund_status: 'filed' }))).toBeNull()
  })
  it('a credited claim with a refund of 0 shows the amount paid (truthiness, as today)', () => {
    expect(igstRefundShown(row({ igst_paid: 800, refund_amount: 0, refund_status: 'credited' }))).toBe(800)
  })
  it('reads string values as numbers', () => {
    expect(igstRefundShown(row({ igst_paid: '1500.00', refund_amount: '1500.00', refund_status: 'credited' }))).toBe(1500)
  })
  it('a credited claim with no amount paid shows nothing, not a zero', () => {
    expect(igstRefundShown(row({ igst_paid: null, refund_amount: null, refund_status: 'credited' }))).toBeNull()
  })
})

const MIXED: IgstFigureRow[] = [
  row({ igst_paid: 1000, refund_status: 'filed' }),
  row({ igst_paid: 2000, refund_status: 'under_processing' }),
  row({ igst_paid: 3000, refund_amount: 2500, refund_status: 'sanctioned' }),
  row({ igst_paid: 4000, refund_amount: null, refund_status: 'sanctioned' }),
  row({ igst_paid: 5000, refund_amount: 4500, refund_status: 'credited' }),
  row({ igst_paid: 6000, refund_amount: 0, refund_status: 'credited' }),
  row({ igst_paid: 700, refund_status: 'deficiency_memo' }),
]

describe('igstTotals', () => {
  it('gives the four figures the IGST screen showed before the move', () => {
    expect(igstTotals(MIXED)).toEqual({
      paid: 21700, // every igst_paid
      pending: 10700, // everything not credited: 1000+2000+3000+4000+700
      sanctioned: 6500, // 2500 (refund) + 4000 (refund missing, falls back to paid)
      credited: 4500, // 4500 + 0 (a refund of 0 counts 0 here: ?? only skips null)
    })
  })
  it('is all zero for no claims (the screen prints the en dash while loading, not this)', () => {
    expect(igstTotals([])).toEqual({ paid: 0, pending: 0, sanctioned: 0, credited: 0 })
  })
  it('reads string values as numbers', () => {
    expect(
      igstTotals([row({ igst_paid: '1500.00', refund_amount: '1400.50', refund_status: 'credited' })]),
    ).toEqual({ paid: 1500, pending: 0, sanctioned: 0, credited: 1400.5 })
  })
})

describe('igstClaimFigure', () => {
  it('credited with a refund: the refund, basis refund', () => {
    expect(igstClaimFigure(row({ igst_paid: 5000, refund_amount: 4500, refund_status: 'credited' }))).toEqual({
      amount: 4500,
      basis: 'refund',
    })
  })
  it('sanctioned with no refund: the amount paid, basis paid', () => {
    expect(igstClaimFigure(row({ igst_paid: 4000, refund_amount: null, refund_status: 'sanctioned' }))).toEqual({
      amount: 4000,
      basis: 'paid',
    })
  })
  it('a refund of 0 is a refund (?? as in the totals)', () => {
    expect(igstClaimFigure(row({ igst_paid: 6000, refund_amount: 0, refund_status: 'credited' }))).toEqual({
      amount: 0,
      basis: 'refund',
    })
  })
  it('any other status: the amount paid, basis paid, even when a refund is recorded', () => {
    expect(igstClaimFigure(row({ igst_paid: 1000, refund_amount: 900, refund_status: 'filed' }))).toEqual({
      amount: 1000,
      basis: 'paid',
    })
    expect(igstClaimFigure(row({ igst_paid: 700, refund_status: 'deficiency_memo' }))).toEqual({
      amount: 700,
      basis: 'paid',
    })
  })
  it('no amount paid and no refund gives no figure, never a zero', () => {
    expect(igstClaimFigure(row({ igst_paid: null, refund_amount: null, refund_status: 'filed' }))).toEqual({
      amount: null,
      basis: 'paid',
    })
  })
  it('summing the figure over credited claims equals the credited total', () => {
    const credited = MIXED.filter((c) => c.refund_status === 'credited')
    const sum = credited.reduce((s, c) => s + (igstClaimFigure(c).amount ?? 0), 0)
    expect(sum).toBe(igstTotals(MIXED).credited)
  })
  it('summing over sanctioned claims equals the sanctioned total', () => {
    const sanctioned = MIXED.filter((c) => c.refund_status === 'sanctioned')
    const sum = sanctioned.reduce((s, c) => s + (igstClaimFigure(c).amount ?? 0), 0)
    expect(sum).toBe(igstTotals(MIXED).sanctioned)
  })
})

describe('IGST_STATUS_LABEL', () => {
  it('keeps the words the IGST screen has always shown', () => {
    expect(IGST_STATUS_LABEL).toEqual({
      filed: 'Filed',
      under_processing: 'Processing',
      sanctioned: 'Sanctioned',
      credited: 'Credited',
      deficiency_memo: 'Deficiency',
    })
  })
})
