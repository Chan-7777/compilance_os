// ============================================================================
// Export proceeds realisation period (BRC / FIRC)
//
// Getting this wrong is not cosmetic: the screen tells an exporter whether
// they are in breach. Flagging a compliant shipment as overdue sends them to
// their AD bank for nothing; missing a real breach is worse.
//
// The period is fixed by the regulation in force on the export date, so the
// rules are a dated table, one row per notification, each citing its source.
// Verified against rbi.org.in on 2026-10-08.
// ============================================================================

export interface RealisationRule {
  /** First export date the row covers (inclusive); null = open start. */
  exportsFrom: string | null
  /** Last export date the row covers (inclusive); null = still in force. */
  exportsTo: string | null
  /** Months to realise, counted from the export date. */
  months: number
  /** Months where invoiced or settled in rupees; null = no rupee period. */
  inrMonths: number | null
  /**
   * Set where the law is unsettled: the other period the row might carry.
   * The UI shows both dates and never says "overdue" until the AD bank
   * confirms the due date.
   */
  unsettledAltMonths: number | null
  citation: string
}

export const REALISATION_RULES: readonly RealisationRule[] = [
  {
    exportsFrom: null, exportsTo: '2025-11-13', months: 9, inrMonths: null, unsettledAltMonths: null,
    citation: 'FEMA 23(R)/2015-RB Reg 9(1), nine months',
  },
  {
    // Raised to 15 months by FEMA 23(R)/(7)/2025-RB, cut back to 9 by
    // FEMA 23(R)/(8)/2026-RB with no saving clause. Whether exports made in
    // between keep 15 months is for the owner's lawyer to decide.
    exportsFrom: '2025-11-14', exportsTo: '2026-06-04', months: 15, inrMonths: null, unsettledAltMonths: 9,
    citation: 'FEMA 23(R)/(7)/2025-RB dated 13 Nov 2025 (gazetted 14 Nov 2025), fifteen months; '
      + 'reversed by FEMA 23(R)/(8)/2026-RB dated 5 Jun 2026 with no transitional provision',
  },
  {
    exportsFrom: '2026-06-05', exportsTo: '2026-09-30', months: 9, inrMonths: null, unsettledAltMonths: null,
    citation: 'FEMA 23(R)/(8)/2026-RB dated 5 Jun 2026, nine months',
  },
  {
    exportsFrom: '2026-10-01', exportsTo: null, months: 9, inrMonths: 12, unsettledAltMonths: null,
    citation: 'FEMA 23(R)/2026-RB Reg 5(1), as amended by FEMA 23(R)/(1)/2026-RB dated 22 Sep 2026 '
      + '(gazetted 24 Sep 2026): nine months, twelve months if invoiced or settled in rupees',
  },
]

/** Reg 13: further exports only against full advance or irrevocable LC after this long past due. */
export const UNREALISED_RESTRICTION_MONTHS = 12

function isoDay(date: string | Date): string | null {
  const d = date instanceof Date ? date : new Date(date)
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

/** Add whole months, clamping to the last valid day (31 Jan + 1mo = 28/29 Feb). */
function addMonths(isoDate: string, months: number): string {
  const result = new Date(`${isoDate}T00:00:00Z`)
  const targetMonth = result.getUTCMonth() + months
  const day = result.getUTCDate()
  result.setUTCDate(1)
  result.setUTCMonth(targetMonth)
  const lastDayOfTargetMonth = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate()
  result.setUTCDate(Math.min(day, lastDayOfTargetMonth))
  return result.toISOString().slice(0, 10)
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function isRupee(currency: string | null | undefined): boolean {
  return (currency ?? '').trim().toUpperCase() === 'INR'
}

/** The rule in force for an export made on `exportDate` (YYYY-MM-DD). */
export function ruleFor(exportDate: string): RealisationRule {
  const rule = REALISATION_RULES.find(r =>
    (r.exportsFrom === null || exportDate >= r.exportsFrom) && (r.exportsTo === null || exportDate <= r.exportsTo))
  // The table is contiguous with open ends (tested), so this cannot miss.
  return rule ?? REALISATION_RULES[REALISATION_RULES.length - 1]
}

/** Where the date the period runs from came from. */
export type BasisSource = 'shipping_bill' | 'entered' | 'invoice'

export const BASIS_SOURCE_LABEL: Record<BasisSource, string> = {
  shipping_bill: 'from shipping bill',
  entered: 'from your entered ship date',
  invoice: 'estimated from invoice date',
}

export interface RealisationInput {
  invoiceDate: string | null
  invoiceCurrency: string | null | undefined
  settlementCurrency?: string | null
  /** The linked shipment's date; the period runs from shipment for goods. */
  shipmentDate?: string | null
  shipmentDateSource?: 'shipping_bill' | 'entered' | null
  adExtendedDueDate?: string | null
  adConfirmedDueDate?: string | null
}

export interface RealisationDue {
  basisDate: string
  basisSource: BasisSource
  rule: RealisationRule
  months: number
  rupeeTerms: boolean
  /** Due date by the rule. */
  computedDue: string
  /** In an unsettled window, the due date under the other reading. */
  alternateDue: string | null
  /** The date status is measured against. */
  dueDate: string
  dueSource: 'computed' | 'ad_extended' | 'ad_confirmed'
  /** Unsettled window and no AD-confirmed date: show "confirm with your AD bank". */
  needsAdConfirmation: boolean
}

export function realisationDue(input: RealisationInput): RealisationDue | null {
  const shipped = input.shipmentDate ? isoDay(input.shipmentDate) : null
  const invoiced = input.invoiceDate ? isoDay(input.invoiceDate) : null
  const basisDate = shipped ?? invoiced
  if (basisDate === null) return null
  const basisSource: BasisSource = shipped ? (input.shipmentDateSource ?? 'entered') : 'invoice'

  const rule = ruleFor(basisDate)
  const rupeeTerms = rule.inrMonths !== null
    && (isRupee(input.invoiceCurrency) || isRupee(input.settlementCurrency))
  const months = rupeeTerms ? rule.inrMonths! : rule.months
  const computedDue = addMonths(basisDate, months)
  const alternateDue = rule.unsettledAltMonths !== null ? addMonths(basisDate, rule.unsettledAltMonths) : null

  const confirmed = input.adConfirmedDueDate ? isoDay(input.adConfirmedDueDate) : null
  const extended = input.adExtendedDueDate ? isoDay(input.adExtendedDueDate) : null
  const [dueDate, dueSource]: [string, RealisationDue['dueSource']] =
    confirmed ? [confirmed, 'ad_confirmed'] : extended ? [extended, 'ad_extended'] : [computedDue, 'computed']

  return {
    basisDate, basisSource, rule, months, rupeeTerms, computedDue, alternateDue, dueDate, dueSource,
    needsAdConfirmation: rule.unsettledAltMonths !== null && !confirmed,
  }
}

export type RealisationStatus =
  | 'realised' | 'on_track' | 'overdue' | 'advance_or_lc_only' | 'confirm_with_ad' | 'unknown'

export interface RealisationState {
  status: RealisationStatus
  /** Whole days to the due date; negative once past it. */
  daysToDue: number | null
  /** First day Reg 13 applies (beyond one year past the due date). */
  restrictedFrom: string | null
}

export function realisationStatus(
  due: RealisationDue | null,
  alreadyRealised: boolean,
  asOf: string | Date = new Date()
): RealisationState {
  const today = isoDay(asOf)
  if (alreadyRealised) return { status: 'realised', daysToDue: null, restrictedFrom: null }
  if (!due || today === null) return { status: 'unknown', daysToDue: null, restrictedFrom: null }

  const daysToDue = Math.round(
    (new Date(`${due.dueDate}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000)
  const restrictedFrom = addDays(addMonths(due.dueDate, UNREALISED_RESTRICTION_MONTHS), 1)

  if (due.needsAdConfirmation) return { status: 'confirm_with_ad', daysToDue, restrictedFrom: null }
  if (daysToDue >= 0) return { status: 'on_track', daysToDue, restrictedFrom }
  if (today >= restrictedFrom) return { status: 'advance_or_lc_only', daysToDue, restrictedFrom }
  return { status: 'overdue', daysToDue, restrictedFrom }
}
