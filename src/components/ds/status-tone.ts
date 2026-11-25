// One place that decides which colour a status means (DS-01, EP-02). A Badge
// shows status only; anything not listed here is neutral, never a status colour.

export type Tone = 'success' | 'warning' | 'danger' | 'neutral'

// Names the live Badge accepts, mapped to the four tones.
const LEGACY_BADGE: Record<string, Tone> = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  neutral: 'neutral',
  primary: 'neutral',
  default: 'neutral',
  info: 'neutral',
  'info-soft': 'neutral',
  'success-soft': 'success',
  'risk-low': 'success',
  'warning-soft': 'warning',
  'amber-soft': 'warning',
  'risk-medium': 'warning',
  'danger-soft': 'danger',
  'risk-high': 'danger',
}

/** Maps a Badge variant name (current or legacy) to a tone; unknown or missing is neutral. */
export function badgeTone(variant: string | undefined): Tone {
  if (variant === undefined) return 'neutral'
  return Object.hasOwn(LEGACY_BADGE, variant) ? LEGACY_BADGE[variant] : 'neutral'
}

// Existing data values (UI-SPEC colour table), keyed lower-case.
const STATUS: Record<string, Tone> = {
  realized: 'success',
  realised: 'success',
  received: 'success',
  discharged: 'success',
  'in force': 'success',
  compliant: 'success',
  low: 'success',
  pending: 'warning',
  partial: 'warning',
  confirm_with_ad: 'warning',
  on_track: 'warning',
  due: 'warning',
  medium: 'warning',
  overdue: 'danger',
  advance_or_lc_only: 'danger',
  expired: 'danger',
  blocked: 'danger',
  failed: 'danger',
  high: 'danger',
  // IGST refund, Advance Authorisation, EPCG, RoDTEP (02.2-02): green only when money is received or the obligation is discharged; amber when the exporter must act; red for a default or a rejection; waiting states (filed, under_processing, sanctioned, active, surrendered, extended) stay unlisted, so neutral.
  credited: 'success',
  fulfilled: 'success',
  deficiency_memo: 'warning',
  unclaimed: 'warning',
  defaulted: 'danger',
  rejected: 'danger',
}

/** Maps a status value from the data to a tone, case-insensitive; unknown is neutral. */
export function statusTone(value: string | null | undefined): Tone {
  if (!value) return 'neutral'
  const key = value.trim().toLowerCase()
  return Object.hasOwn(STATUS, key) ? STATUS[key] : 'neutral'
}

// Invoice statuses have their own map, separate from STATUS above. A generic
// "draft" is neutral elsewhere (statusTone('draft') stays neutral), but an
// invoice draft needs the exporter to finish and issue it, so it is amber.
// Issued is green. Cancelling is a normal outcome, not a failure, so it is grey.
const INVOICE_STATUS: Record<'draft' | 'issued' | 'cancelled', Tone> = {
  draft: 'warning',
  issued: 'success',
  cancelled: 'neutral',
}

/** Maps an invoice status to a tone; total over the three invoice statuses. */
export function invoiceStatusTone(status: 'draft' | 'issued' | 'cancelled'): Tone {
  return INVOICE_STATUS[status]
}

// Agreements and export schemes have their own maps, separate from STATUS
// above, because statusTone('active') is neutral (an Advance Authorisation that
// is active is only waiting) and must stay so. For a trade agreement, Active
// means in force, so it is green; Under Negotiation is amber; anything else is grey.
/** Maps an FTA agreement status to a tone, trimmed and case-insensitive; unknown or missing is neutral. */
export function ftaStatusTone(status: string | null | undefined): Tone {
  if (!status) return 'neutral'
  const key = status.trim().toLowerCase()
  if (key === 'active') return 'success'
  if (key === 'under negotiation') return 'warning'
  return 'neutral'
}

/** Export scheme tone: Active is green, a replaced scheme is grey, anything else needs a look (amber). */
export function schemeStatusTone(status: string | null | undefined, replaced: boolean): Tone {
  if (status === 'Active') return 'success'
  return replaced ? 'neutral' : 'warning'
}
