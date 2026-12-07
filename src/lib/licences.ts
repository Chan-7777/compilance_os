// ============================================================================
// AA and EPCG licence rules, shared by AA & EPCG and the exporter home. Pure.
// ============================================================================

import { localToday } from '@/lib/date'

export type AAStatus   = 'active' | 'fulfilled' | 'expired' | 'surrendered'
export type EPCGStatus = 'active' | 'fulfilled' | 'defaulted' | 'extended'

export interface AALicense {
  id: string
  license_no: string
  issue_date: string
  validity_date: string
  hs_codes: string[] | null
  import_obligation: number | null
  export_obligation: number | null
  import_fulfilled: number
  export_fulfilled: number
  status: AAStatus
  notes: string | null
  created_at: string
}

export interface EPCGLicense {
  id: string
  license_no: string
  issue_date: string
  validity_date: string
  duty_saved: number
  export_obligation: number
  export_fulfilled: number
  obligation_period_years: number
  status: EPCGStatus
  notes: string | null
  created_at: string
}

// A YYYY-MM-DD date as a whole-day number, read by its parts so no time zone can shift it.
const calendarDay = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return Date.UTC(y, m - 1, d) / (1000 * 60 * 60 * 24)
}

/** Whole calendar days from the user's today to the date; 0 on the date itself. */
export const licenceDaysLeft = (date: string, today: string = localToday()) => calendarDay(date) - calendarDay(today)

// Percents are counted in whole paise, so an obligation met to the paisa reads 100 and nothing short of it does.
// Below 100 the whole percent is rounded down, so the bar is green only when the obligation is met (the rule ProgressBar states).
export const obligationPct = (done: number, total: number | null) => {
  const t = Math.round(Number(total) * 100)
  const d = Math.round(Number(done) * 100)
  if (!(t > 0) || !Number.isFinite(d)) return 0
  if (d >= t) return 100
  return Math.max(0, Math.floor((d * 100) / t))
}

// What the "Days left" cell says about a licence. It follows the licence's
// status: a fulfilled licence is Discharged and a surrendered one Surrendered
// whatever its date; only an open licence (AA: active; EPCG: active or
// extended) whose date has passed is Expired. A licence is valid through its
// validity date, counted in local calendar days, and reads Expired from the
// next day. The Expired stat and the
// table cell both ask this helper, so they cannot disagree. A status this
// code does not know falls back to the day count.
export type ValidityTone = 'success' | 'muted' | 'danger' | 'warning'

export function licenceValidityLabel(kind: 'aa' | 'epcg', status: string, days: number): { text: string; tone: ValidityTone } {
  if (status === 'fulfilled')   return { text: 'Discharged', tone: 'success' }
  if (status === 'surrendered') return { text: 'Surrendered', tone: 'muted' }
  if (status === 'defaulted')   return { text: 'Defaulted', tone: 'danger' }
  if (status === 'expired')     return { text: 'Expired', tone: 'danger' }
  const open = status === 'active' || (kind === 'epcg' && status === 'extended')
  if (days < 0) return open ? { text: 'Expired', tone: 'danger' } : { text: '—', tone: 'muted' }
  const warnWithin = kind === 'aa' ? 90 : 180
  const text = kind === 'epcg' && days > 365 ? `${Math.floor(days / 365)}y ${Math.floor((days % 365) / 30)}m` : `${days}d`
  return { text, tone: days <= warnWithin ? 'warning' : 'success' }
}
