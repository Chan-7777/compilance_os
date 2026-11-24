// Pure helpers of the Shipments list (plan 02.4-04): labels, tones, bands and the one
// description of a shipment the row and the opened summary share. No JSX, so the list
// component file exports components only.

import type { Tone } from '@/components/ds/status-tone'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { calculateRiskScore } from '@/utils/risk-scoring'
import type { CompanyProfile, CountryCode, Shipment } from '@/types'

// One risk number everywhere (FIX-16): the destination risk the Gate and the deal pack
// compute for this product and market. The stored shipments.risk_score is never shown.
export const RISK_TITLE = 'Risk of this product and destination market, not a rating of your own compliance'

export interface BadgeSpec {
  label: string
  tone: Tone
}

/** 'in_progress' -> 'In progress': underscores to spaces, first letter upper case. */
export function shipmentStatusLabel(status: string): string {
  const words = status.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function shipmentStatusTone(status: string): Tone {
  switch (status) {
    case 'delivered':
      return 'success'
    case 'preparing':
      return 'warning'
    default:
      return 'neutral'
  }
}

/** The gate badge, only when a gate status is set. */
export function gateBadge(gateStatus: string | undefined): BadgeSpec | null {
  if (!gateStatus) return null
  if (gateStatus === 'approved') return { label: 'Gate approved', tone: 'success' }
  if (gateStatus === 'blocked') return { label: 'Gate blocked', tone: 'danger' }
  return { label: 'Gate pending', tone: 'warning' }
}

/** The sanctions badge, only for a flag or a block; clear and unset show nothing. */
export function sanctionsBadge(risk: string | undefined): BadgeSpec | null {
  if (risk === 'block') return { label: 'Sanctions block', tone: 'danger' }
  if (risk === 'flag') return { label: 'Sanctions flag', tone: 'warning' }
  return null
}

/** High from 60, Medium from 30, Low below that; a missing or zero score has no band. */
export function riskBand(score: number | undefined): BadgeSpec | null {
  if (!score || score <= 0) return null
  if (score >= 60) return { label: 'High', tone: 'danger' }
  if (score >= 30) return { label: 'Medium', tone: 'warning' }
  return { label: 'Low', tone: 'success' }
}

/** The id the opener names in aria-controls and the opened detail carries. */
export const shipmentDetailId = (id: string): string => `shipment-detail-${id}`

/** Product label, destination and risk as the row and the opened summary both print them. */
export function describeShipment(shipment: Shipment, companyProfile: CompanyProfile) {
  const country = REGULATORY_DB[shipment.country as CountryCode]
  const product = PRODUCT_CATEGORIES.find(p => p.id === shipment.product)
  return {
    country,
    countryName: country?.name || shipment.country,
    product,
    productLabel: product?.label || shipment.product,
    risk: calculateRiskScore(shipment.product, shipment.country, companyProfile).score,
  }
}
