// ============================================================================
// IGST refund figures (Phase 4, plan 04-04, D-11)
//
// The one rule for "how much IGST" that the IGST Refunds screen and the
// shipment page both read. Moved out of IGSTTracker.tsx with its behaviour
// unchanged and pinned by igst-figures.test.ts:
//   - the refund CELL uses truthiness on refund_amount (a refund of 0 on a
//     credited claim shows the amount paid);
//   - the TOTALS use ?? (a refund of 0 counts as 0).
// The two differ on purpose-of-record, not by design. Do not tidy either.
// Pure: no React, no database.
// ============================================================================

export type RefundStatus = 'filed' | 'under_processing' | 'sanctioned' | 'credited' | 'deficiency_memo'

/** The words the IGST screen shows for each refund status. */
export const IGST_STATUS_LABEL: Record<RefundStatus, string> = {
  filed: 'Filed',
  under_processing: 'Processing',
  sanctioned: 'Sanctioned',
  credited: 'Credited',
  deficiency_memo: 'Deficiency',
}

/** The fields the figures read. Amounts may arrive as strings from the database. */
export interface IgstFigureRow {
  igst_paid: number | string | null
  refund_amount: number | string | null
  refund_status: string
}

export interface IgstFigure {
  /** null when the source amount is missing: a missing amount is never a zero. */
  amount: number | null
  /** refund: the recorded refund amount; paid: the IGST paid. */
  basis: 'refund' | 'paid'
}

export interface IgstTotals {
  paid: number
  pending: number
  sanctioned: number
  credited: number
}

/** The refund cell: the recorded refund, else the amount paid once credited, else nothing. */
export function igstRefundShown(c: IgstFigureRow): number | null {
  if (c.refund_amount) return Number(c.refund_amount)
  if (c.refund_status === 'credited' && c.igst_paid != null) return Number(c.igst_paid)
  return null
}

/** One claim's figure: the refund (or, without one, the amount paid) once sanctioned or credited, else the amount paid. */
export function igstClaimFigure(c: IgstFigureRow): IgstFigure {
  const settled = c.refund_status === 'credited' || c.refund_status === 'sanctioned'
  if (settled && c.refund_amount != null) return { amount: Number(c.refund_amount), basis: 'refund' }
  return { amount: c.igst_paid == null ? null : Number(c.igst_paid), basis: 'paid' }
}

/** The four stat totals on IGST Refunds, summed exactly as the screen always did. */
export function igstTotals(claims: readonly IgstFigureRow[]): IgstTotals {
  const paid = claims.reduce((s, c) => s + Number(c.igst_paid), 0)
  const pending = claims
    .filter((c) => c.refund_status !== 'credited')
    .reduce((s, c) => s + Number(c.igst_paid), 0)
  const sanctioned = claims
    .filter((c) => c.refund_status === 'sanctioned')
    .reduce((s, c) => s + Number(c.refund_amount ?? c.igst_paid), 0)
  const credited = claims
    .filter((c) => c.refund_status === 'credited')
    .reduce((s, c) => s + Number(c.refund_amount ?? c.igst_paid), 0)
  return { paid, pending, sanctioned, credited }
}
