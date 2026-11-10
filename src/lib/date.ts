// ============================================================================
// One date format everywhere: `15 Jul 2026`. Pure functions, no Intl month
// names (ICU prints `Sept` on some Node/ICU versions) and no time-zone shift
// for date-only strings, which are calendar days.
// ============================================================================
import { NO_VALUE } from './glyphs'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const DISPLAY_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/

/** True only when y-m-d is a real calendar date (leap years included). */
function isRealDate(y: number, m: number, d: number): boolean {
  const probe = new Date(Date.UTC(y, m - 1, d))
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function pad4(n: number): string {
  return String(n).padStart(4, '0')
}

/**
 * `15 Jul 2026`. A 10-character YYYY-MM-DD string is read by its parts and never
 * passed to `new Date(string)`, so no time zone can shift it. Anything else
 * (timestamps, numbers, Date objects) prints the local calendar day. Missing or
 * invalid input prints the no-value dash, never `Invalid Date`.
 */
export function formatDate(value: string | number | Date | null | undefined): string {
  if (value == null || value === '') return NO_VALUE
  if (typeof value === 'string' && value.length === 10) {
    const m = ISO_DATE.exec(value)
    if (m) {
      const y = Number(m[1])
      const mo = Number(m[2])
      const d = Number(m[3])
      if (!isRealDate(y, mo, d)) return NO_VALUE
      return `${d} ${MONTHS[mo - 1]} ${pad4(y)}`
    }
  }
  const t = new Date(value)
  if (Number.isNaN(t.getTime())) return NO_VALUE
  return `${t.getDate()} ${MONTHS[t.getMonth()]} ${pad4(t.getFullYear())}`
}

/**
 * Typed `dd/mm/yyyy` (two-digit day and month, year 1900 to 2099) or a typed or
 * pasted ISO `YYYY-MM-DD`, returned as ISO. Null unless the date exists.
 */
export function parseDisplayDate(text: string): string | null {
  let y: number
  let m: number
  let d: number
  const display = DISPLAY_DATE.exec(text)
  const iso = display ? null : ISO_DATE.exec(text)
  if (display) {
    d = Number(display[1])
    m = Number(display[2])
    y = Number(display[3])
  } else if (iso) {
    y = Number(iso[1])
    m = Number(iso[2])
    d = Number(iso[3])
  } else {
    return null
  }
  if (y < 1900 || y > 2099) return null
  if (!isRealDate(y, m, d)) return null
  return `${pad4(y)}-${pad2(m)}-${pad2(d)}`
}

/** ISO `YYYY-MM-DD` to `dd/mm/yyyy` for a text input; empty string when invalid. */
export function toDisplayDate(iso: string): string {
  const m = ISO_DATE.exec(iso)
  if (!m) return ''
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (!isRealDate(y, mo, d)) return ''
  return `${pad2(d)}/${pad2(mo)}/${pad4(y)}`
}

/**
 * The user's own calendar day as YYYY-MM-DD, read from the local date parts.
 * src/lib/brc.ts turns a Date into a day through toISOString (UTC), which reads
 * one day behind between 00:00 and 05:30 IST, so "today" is resolved here, as a
 * string, and handed down (WR-02). A string is read by its parts, never shifted.
 */
export function localToday(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}
