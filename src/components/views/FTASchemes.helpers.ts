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
