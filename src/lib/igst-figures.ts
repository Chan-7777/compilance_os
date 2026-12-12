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
  /** True for the placeholder row the database creates when a shipping bill is saved (Phase 8). */
  auto_created?: boolean | null
  arn_no?: string | null
}

/** What an auto IGST row says until the exporter types the ARN (D-03). */
export const IGST_NOT_FILED_LABEL = 'Not filed yet'

/**
 * The one rule for a placeholder IGST row: created by the database, no ARN typed
 * yet. The IGST screen, the shipment card, the linked-records list and the home
 * count all ask this, so none of them can read it as "Filed" (Phase 8, D-03).
 */
export function isNotFiledYet(c: { auto_created?: boolean | null; arn_no?: string | null }): boolean {
  return c.auto_created === true && (c.arn_no ?? '').trim() === ''
}

/** The status word for one claim: "Not filed yet" for a placeholder, else the refund status word. */
export function igstStatusLabel(c: Pick<IgstFigureRow, 'auto_created' | 'arn_no' | 'refund_status'>): string {
  if (isNotFiledYet(c)) return IGST_NOT_FILED_LABEL
  return IGST_STATUS_LABEL[c.refund_status as RefundStatus] ?? c.refund_status
}

export interface IgstFigure {
  /** null when the source amount is missing: a missing amount is never a zero. */
  amount: number | null
  /** refund: the recorded refund amount; paid: the IGST paid. */
  basis: 'refund' | 'paid'
}

export interface IgstTotals {
  /** Each total is null, never 0, when no claim at all has an amount. */
  paid: number | null
  pending: number | null
  sanctioned: number | null
  credited: number | null
  /** How many claims have no amount paid (the auto placeholders): they are left out of every total. */
  noAmount: number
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

/**
 * The four stat totals on IGST Refunds. A claim with no amount (the auto
 * placeholder) is skipped, never summed as 0, and counted in noAmount; when no
 * claim has an amount the four totals are null ("no data yet"). With every claim
 * carrying an amount the sums are exactly what the screen always showed.
 */
export function igstTotals(claims: readonly IgstFigureRow[]): IgstTotals {
  const withAmount = claims.filter((c) => c.igst_paid != null)
  const noAmount = claims.length - withAmount.length
  if (claims.length > 0 && withAmount.length === 0) {
    return { paid: null, pending: null, sanctioned: null, credited: null, noAmount }
  }
  const paid = withAmount.reduce((s, c) => s + Number(c.igst_paid), 0)
  const pending = withAmount
    .filter((c) => c.refund_status !== 'credited')
    .reduce((s, c) => s + Number(c.igst_paid), 0)
  const sanctioned = withAmount
    .filter((c) => c.refund_status === 'sanctioned')
    .reduce((s, c) => s + Number(c.refund_amount ?? c.igst_paid), 0)
  const credited = withAmount
    .filter((c) => c.refund_status === 'credited')
    .reduce((s, c) => s + Number(c.refund_amount ?? c.igst_paid), 0)
  return { paid, pending, sanctioned, credited, noAmount }
}
