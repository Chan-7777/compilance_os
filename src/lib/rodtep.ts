// ============================================================================
// RoDTEP entitlement — basis and notification rules
//
// Two things were wrong in the figures this product shows:
//
// 1. BASIS. RoDTEP is paid as a percentage of FOB value. Entitlement was being
//    computed from `shipment_value`, which for a CIF or CFR sale includes
//    freight and insurance. Those are not part of FOB, so the claim was
//    overstated for every non-FOB invoice — and the exporter may file on it.
//
// 2. NOTIFICATION WINDOW. The scheme's rates are notified only to a fixed date.
//    Past it, there is no notified rate to claim against, and showing a
//    confident rupee figure invites a filing that cannot succeed.
//
// This module holds both rules so they are computed in one place and tested.
// It deliberately does not fetch rates — that stays in api.ts.
// ============================================================================

/**
 * Last date for which RoDTEP rates are notified. Update when the scheme is
 * extended; do not silently extend it, because the whole point is to stop
 * showing claimable figures for periods with no notified rate.
 */
// Notification 41/2026-27 (30.09.2026): continued to 31.12.2026, rates and
// value caps as on 30.09.2026 (docs/DGFT_Notification_41_2026-27.pdf).
export const RODTEP_NOTIFIED_UNTIL = '2026-12-31'

function isoDay(date: string | Date): string {
  const d = date instanceof Date ? date : new Date(date)
  return Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10)
}

/**
 * The day a shipment's RoDTEP rate and notified window are read on: the LEO
 * date once it is recorded, otherwise the shipment date (D-04). The one rule.
 */
export function rodtepRateDate(row: { date: string; leo_date?: string | null }): string {
  return row.leo_date && /^\d{4}-\d{2}-\d{2}$/.test(row.leo_date) ? row.leo_date : row.date
}

/**
 * Whether RoDTEP is notified for an export cleared on `letExportDate`.
 * Keyed to Let Export Order date — that is what determines the applicable
 * rate, not the invoice date and not today.
 */
export function isRodtepNotified(letExportDate: string | Date): boolean {
  return isoDay(letExportDate) <= RODTEP_NOTIFIED_UNTIL
}

/**
 * Notification 60/2025-26 (23 Feb 2026) limited every Appendix 4R/4RE rate to
 * 50% "with immediate effect"; its corrigendum (24 Feb) excluded Ch 01-24.
 * Notification 66/2025-26, as corrected the same day (23 Mar), restored the
 * 22 Feb rates from 23 Mar 2026, 74/2025-26 continued them to 30 Sept 2026
 * and 41/2026-27 to 31 Dec 2026.
 * So the cut covers let-export dates 23 Feb - 22 Mar 2026 only.
 *
 * Ch 01-24 are treated as never halved, 23 Feb included. That is a judgement
 * on the corrigendum's wording ("would not be applicable"), not a ruling.
 */
export const NOTIF60_HALVED_FROM = '2026-02-23'
export const NOTIF60_HALVED_UNTIL = '2026-03-22'

/** Shown wherever a rate is quoted without an export date. */
export const NOTIF60_NOTE =
  'Notification 60/2025-26: Ch 25+ exports with a let-export date from 23 Feb to 22 Mar 2026 get 50% of this rate. ' +
  'Full rates were restored from 23 Mar 2026 (Notification 66/2025-26) and continued to 30 Sept 2026 (Notification 74/2025-26), then continued to 31 Dec 2026 (Notification 41/2026-27).'

/** The rate for an export on `letExportDate`, from the scheduled Appendix 4R rate. */
export function applicableRodtepRate(
  scheduleRate: number,
  hsCode: string,
  letExportDate: string | Date | null | undefined,
): number {
  const chapter = parseInt(hsCode.replace(/\D/g, '').slice(0, 2), 10)
  if (Number.isNaN(chapter) || chapter < 25 || !letExportDate) return scheduleRate
  const d = letExportDate instanceof Date ? letExportDate : new Date(letExportDate)
  // An unreadable date must not land in the window: keep the scheduled rate.
  if (Number.isNaN(d.getTime())) return scheduleRate
  const day = d.toISOString().slice(0, 10)
  if (day < NOTIF60_HALVED_FROM || day > NOTIF60_HALVED_UNTIL) return scheduleRate
  // rodtep_rates.rate and shipments.rodtep_rate are numeric(6,4).
  return Math.round(scheduleRate * 5000) / 10000
}

// ─── Scheduled rate for a tariff item ──────────────────────────
// matchType tells the caller how trustworthy the number is:
//   exact   — 8-digit HS code found in the schedule. Safe to file on.
//   prefix  — no 8-digit row; used the lowest current row sharing the 6-digit
//             sub-heading. Usually right, must be confirmed before filing.
//   default — nothing in the schedule; 0.5% placeholder. Do NOT file on this.
export type RodtepMatchType = 'exact' | 'prefix' | 'default'

export interface RodtepRateResult {
  rate: number
  matchType: RodtepMatchType
  matchedHs: string | null   // the schedule row actually used
  /** The matched row's window in Appendix 4R (null: open-ended). */
  validFrom?: string | null
  validUntil?: string | null
  /** A line Appendix 4R rates in rupees per unit, not % of FOB (stored rate 0). */
  perUnit?: boolean
}

export const RODTEP_DEFAULT_RATE = 0.5

/**
 * The 98 lines Appendix 4R (w.e.f. 10.10.2024) rates in rupees per unit
 * ("Rs. 400"), not as a % of FOB: wood (4401-4407) and a few 8504/8517 lines.
 * They are not in rodtep_rates, and this app only computes % of FOB, so they
 * resolve like a NIL line (exact, rate 0) and never take a sibling's % or the
 * placeholder. Same list as specificRate in scripts/data/rodtep_rates_source.json
 * (a test keeps them equal).
 */
export const RODTEP_PER_UNIT_CODES: ReadonlySet<string> = new Set([
  '44011110', '44011190', '44011210', '44011290', '44012100', '44012200', '44013100', '44013200',
  '44013900', '44014100', '44014900', '44021000', '44022010', '44022090', '44029000', '44031100',
  '44031200', '44032110', '44032120', '44032190', '44032210', '44032220', '44032290', '44032310',
  '44032320', '44032390', '44032410', '44032420', '44032490', '44032510', '44032520', '44032590',
  '44032610', '44032620', '44032690', '44034100', '44034200', '44034900', '44039100', '44039300',
  '44039400', '44039500', '44039600', '44039700', '44039800', '44039911', '44039912', '44039913',
  '44039914', '44039915', '44039916', '44039917', '44039918', '44039919', '44039921', '44039922',
  '44039923', '44039924', '44039925', '44039927', '44039928', '44039990', '44041000', '44042010',
  '44042020', '44042090', '44050000', '44061100', '44061200', '44069100', '44069200', '44071100',
  '44071200', '44071300', '44071400', '44071910', '44071990', '44072100', '44072200', '44072300',
  '44072500', '44072600', '44072700', '44072800', '44072900', '44079100', '44079200', '44079300',
  '44079400', '44079500', '44079600', '44079700', '44079920', '44079990', '85044030', '85171300',
  '85171400', '85177910',
])

/** A rodtep_rates row. rate 0 is a line printed NIL: listed, not eligible. */
export interface RodtepRateRow {
  hs_code: string
  rate: number | string   // numeric(6,4); PostgREST may send it as a string
  valid_from: string | null
  valid_until: string | null
}

/**
 * The scheduled rate for `hsCode`, from the rodtep_rates rows sharing its
 * 6-digit sub-heading. An exact row wins, NIL included (a NIL line must not
 * borrow a sibling's rate). Otherwise the prefix match is the lowest tariff
 * item with a rate that is still in the schedule, or, failing that, one that
 * was omitted. Dating (validity, Notification 60) is datedRodtepRate's job.
 */
export function resolveScheduledRate(rows: RodtepRateRow[], hsCode: string): RodtepRateResult {
  const hs8 = hsCode.replace(/\D/g, '').padEnd(8, '0')
  const found = (r: RodtepRateRow, matchType: RodtepMatchType): RodtepRateResult =>
    ({ rate: Number(r.rate), matchType, matchedHs: r.hs_code, validFrom: r.valid_from, validUntil: r.valid_until })
  if (RODTEP_PER_UNIT_CODES.has(hs8))
    return { rate: 0, matchType: 'exact', matchedHs: hs8, validFrom: null, validUntil: null, perUnit: true }
  const exact = rows.find(r => r.hs_code === hs8)
  if (exact) return found(exact, 'exact')
  const candidates = rows
    .filter(r => r.hs_code.startsWith(hs8.slice(0, 6)) && Number(r.rate) > 0)
    .sort((a, b) => Number(a.valid_until != null) - Number(b.valid_until != null) || a.hs_code.localeCompare(b.hs_code))
  if (candidates.length > 0) return found(candidates[0], 'prefix')
  return { rate: RODTEP_DEFAULT_RATE, matchType: 'default', matchedHs: null }
}

/**
 * The rate for an export on `letExportDate`, from a scheduled rate. A tariff
 * line counts only inside its window in Appendix 4R (lines added or omitted by
 * 39/2024-25, 10/2025-26, 15/2026-27): outside it the rate is 0, which
 * rodtepEntitlement treats as not claimable. Inside it, Notification 60 applies.
 * With no readable date, the window is checked as of `today` and the rate is
 * never halved. The default placeholder is returned as is.
 */
export function datedRodtepRate(
  r: { rate: number; matchType?: string; validFrom?: string | null; validUntil?: string | null },
  hsCode: string,
  letExportDate: string | Date | null | undefined,
  today: string = new Date().toISOString().slice(0, 10),
): number {
  if (r.matchType === 'default') return r.rate
  const d = letExportDate == null ? null : letExportDate instanceof Date ? letExportDate : new Date(letExportDate)
  const dated = d !== null && !Number.isNaN(d.getTime())
  const day = dated ? d.toISOString().slice(0, 10) : today
  if ((r.validFrom && day < r.validFrom) || (r.validUntil && day > r.validUntil)) return 0
  return dated ? applicableRodtepRate(r.rate, hsCode, d) : r.rate
}

/** Why a scheduled line has no rate on `day` (NIL, omitted, not yet added); undefined if it has one. */
export function noRodtepRateReason(r: RodtepRateResult, day: string): string | undefined {
  if (r.matchType === 'default') return undefined
  if (r.perUnit)
    return `Tariff item ${r.matchedHs} is rated in rupees per unit in Appendix 4R: rate not in table (per-unit). Work it out from the appendix with your CHA.`
  if (r.validUntil && day > r.validUntil)
    return `Tariff item ${r.matchedHs} left Appendix 4R after ${r.validUntil} (omitted by a later notification). Check the current tariff item.`
  if (r.validFrom && day < r.validFrom) return `Tariff item ${r.matchedHs} is in Appendix 4R only from ${r.validFrom}.`
  if (r.rate === 0) return `Tariff item ${r.matchedHs} is printed NIL in Appendix 4R: listed, not eligible for RoDTEP.`
  return undefined
}

export interface RodtepResultView {
  badge: string
  tone: 'success' | 'amber' | 'danger' | 'muted'
  rateText: string
  /** False when there is no % rate to multiply: NIL, per-unit, outside the window. */
  showCalculation: boolean
  /** Badge tooltip when there is no rate (the reason); undefined: use the match type's hint. */
  hint?: string
}

/** How the calculator shows a looked-up rate on `day`. A line with no rate never gets the success badge. */
export function rodtepResultView(r: RodtepRateResult, day: string): RodtepResultView {
  const hint = noRodtepRateReason(r, day)
  if (r.perUnit) return { badge: 'Per-unit rate (not in table)', tone: 'muted', rateText: 'Per-unit', showCalculation: false, hint }
  if (hint !== undefined) {
    return r.rate === 0
      ? { badge: 'NIL (not eligible)', tone: 'muted', rateText: 'NIL', showCalculation: false, hint }
      : { badge: 'No rate on this date', tone: 'muted', rateText: `${r.rate}%`, showCalculation: false, hint }
  }
  if (r.matchType === 'prefix') return { badge: 'Estimated', tone: 'amber', rateText: `${r.rate}%`, showCalculation: true }
  if (r.matchType === 'default') return { badge: 'Not in schedule', tone: 'danger', rateText: `${r.rate}%`, showCalculation: true }
  return { badge: 'Exact match', tone: 'success', rateText: `${r.rate}%`, showCalculation: true }
}

export type ValueBasis = 'fob' | 'cif' | 'cfr' | 'unknown'

export interface ValueInput {
  /** Invoice or shipment value as recorded, in a single currency. */
  value: number
  basis: ValueBasis
  /** Freight component, same currency. Required to reduce CIF/CFR to FOB. */
  freight?: number
  /** Insurance component, same currency. Required to reduce CIF to FOB. */
  insurance?: number
}

export interface FobResult {
  /** FOB value, or null when it cannot be established. */
  fob: number | null
  /** True when the caller supplied something other than a real FOB figure. */
  assumed: boolean
  /** Why the value is assumed or unavailable — surface this to the user. */
  note?: string
}

/**
 * Reduce a recorded value to FOB.
 *
 * `unknown` is treated as FOB so existing records keep producing a figure —
 * but `assumed` is set, and callers must show that rather than presenting the
 * number as exact. Once invoices carry an Incoterm and freight/insurance
 * lines, basis stops being `unknown` and this becomes exact.
 */
export function deriveFobValue(input: ValueInput): FobResult {
  const { value, basis, freight, insurance } = input

  if (!Number.isFinite(value) || value < 0) {
    return { fob: null, assumed: false, note: 'Value is missing or not a number' }
  }

  if (basis === 'fob') return { fob: value, assumed: false }

  if (basis === 'cfr') {
    if (!Number.isFinite(freight as number)) {
      return { fob: null, assumed: false, note: 'CFR value needs a freight amount before FOB can be derived' }
    }
    return { fob: Math.max(0, value - (freight as number)), assumed: false }
  }

  if (basis === 'cif') {
    if (!Number.isFinite(freight as number) || !Number.isFinite(insurance as number)) {
      return { fob: null, assumed: false, note: 'CIF value needs freight and insurance amounts before FOB can be derived' }
    }
    return { fob: Math.max(0, value - (freight as number) - (insurance as number)), assumed: false }
  }

  return {
    fob: value,
    assumed: true,
    note: 'Incoterm not recorded — treated as FOB. If this sale was CIF or CFR the entitlement is overstated.',
  }
}

export interface EntitlementInput {
  fobInr: number | null
  ratePct: number
  letExportDate: string | Date
}

export interface EntitlementResult {
  /** Rupee entitlement, or null when it cannot be claimed or computed. */
  amountInr: number | null
  claimable: boolean
  note?: string
}

/** Entitlement = FOB (INR) × rate %, only within the notified window. */
export function rodtepEntitlement({ fobInr, ratePct, letExportDate }: EntitlementInput): EntitlementResult {
  if (fobInr === null || !Number.isFinite(fobInr)) {
    return { amountInr: null, claimable: false, note: 'FOB value could not be established' }
  }
  if (!Number.isFinite(ratePct) || ratePct <= 0) {
    return { amountInr: null, claimable: false, note: 'No RoDTEP rate for this HS code' }
  }
  if (!isRodtepNotified(letExportDate)) {
    return {
      amountInr: null,
      claimable: false,
      note: `No notified RoDTEP rate after ${RODTEP_NOTIFIED_UNTIL} (DGFT may extend the scheme).`,
    }
  }
  return { amountInr: Math.round(fobInr * (ratePct / 100)), claimable: true }
}
