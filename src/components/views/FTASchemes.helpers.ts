import { noRodtepRateReason, type RodtepRateResult } from '@/lib/rodtep'
import type { SchemeSource } from '@/types'

export interface FTAAgreement {
  country_code: string
  name: string
  status: string
  preferential_tariff: boolean
  effective_date?: string
  round?: string
  notes?: string
}

export interface ExportScheme {
  name: string
  description: string
  status: string
  replacedBy?: string
  replacedOn?: string
  source?: SchemeSource
  supportingSource?: SchemeSource
}

export interface CountryInfo {
  code: string
  name: string
  flag: string
}

/** An agreement status in sentence case: 'Under Negotiation' reads 'Under negotiation'. */
export function statusLabel(status: string): string {
  const trimmed = status.trim()
  if (!trimmed) return trimmed
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase()
}

export interface SavingsResult {
  country: string
  agreement?: string
  mfn_rate: number
  /** null when no preferential rate is loaded for the HS line. */
  preferential_rate: number | null
  mfn_duty: number
  preferential_duty: number | null
  savings: number | null
  /** Where mfn_rate came from (the tariff row's source); null: no duty figure may be shown. */
  mfnSource: string | null
  check_note?: string
}

/**
 * What the RoDTEP line shows. A percentage and a rupee rebate appear only for a
 * scheduled rate; with no product chosen, no schedule entry or a failed lookup
 * there is no rate to show (the 0.5% placeholder is never a rate).
 */
export type RodtepLine =
  | { kind: 'rate'; rate: number; estimated: boolean; matchedHs: string | null }
  | { kind: 'none'; text: string }

export const RODTEP_PICK_PRODUCT = 'Choose a product (HS code) to see the RoDTEP rate'

export function rodtepLineFor(r: RodtepRateResult, hs: string, today: string): RodtepLine {
  if (r.matchType === 'default') return { kind: 'none', text: `No RoDTEP rate on file for HS ${hs}` }
  const reason = noRodtepRateReason(r, today)
  if (reason) return { kind: 'none', text: reason }
  return { kind: 'rate', rate: r.rate, estimated: r.matchType === 'prefix', matchedHs: r.matchedHs }
}
