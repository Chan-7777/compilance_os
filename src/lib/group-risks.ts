import { fetchBatchRiskScore } from './api'
import type { ShipmentGroup } from './shipment-groups'
import type { RiskGroup } from '@/components/views/RiskAnalysis'
import type { CompanyProfile } from '@/types'

/** Scores each shipment group with the local risk model, one request per product. */
export async function scoreGroups(groups: ShipmentGroup[], size: CompanyProfile['size']): Promise<RiskGroup[]> {
  const products = [...new Set(groups.map(g => g.product))]
  const scored = await Promise.all(products.map(async product => {
    const own = groups.filter(g => g.product === product)
    const data = await fetchBatchRiskScore(product, [...new Set(own.map(g => g.destination))], size)
    return own.map(g => ({ ...g, result: (data.results.find((r: { country: string }) => r.country === g.destination) ?? null) as RiskGroup['result'] }))
  }))
  return scored.flat()
}

/** One row per destination (the highest score), for the home's risk tile. */
export function topPerDestination(rows: RiskGroup[]): NonNullable<RiskGroup['result']>[] {
  const byCountry = new Map<string, NonNullable<RiskGroup['result']>>()
  for (const { result, destination } of rows) {
    if (result && result.score > (byCountry.get(destination)?.score ?? -1)) byCountry.set(destination, result)
  }
  return [...byCountry.values()]
}
