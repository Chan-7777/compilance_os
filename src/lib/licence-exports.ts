// ============================================================================
// What an AA or EPCG licence has exported, from the shipments the user linked
// to it (D-16). Pure.
//   - Only a link by id counts. A licence number typed anywhere is never matched.
//   - Each currency is summed on its own. Nothing is converted or added across
//     currencies (Q5), so there is no single total.
//   - A linked shipment with no value is counted as missing, never as zero.
// ============================================================================

import { totalsByCurrency, type CurrencyTotal } from './money'
import { obligationPct } from './licences'

export interface LicenceLink {
  id: string
  aa_license_id: string | null
  epcg_license_id: string | null
  shipment_id: string
}

export interface ValuedShipment {
  id: string
  shipment_value: number | null
  value_currency: string | null
}

export interface LinkedExportTotals {
  totals: CurrencyTotal[]
  /** Linked shipments that carry no value. Shown, never filled in. */
  missingAmount: number
  shipmentCount: number
}

export function linkedExportTotals(shipments: ValuedShipment[]): LinkedExportTotals {
  const { totals, missingAmount } = totalsByCurrency(shipments, s => s.shipment_value, s => s.value_currency)
  return { totals, missingAmount, shipmentCount: shipments.length }
}

/** The shipments linked to one licence, by id. A link to a shipment that is not loaded is skipped. */
export function shipmentsLinkedTo<S extends { id: string }>(
  links: LicenceLink[],
  shipments: S[],
  kind: 'aa' | 'epcg',
  licenceId: string,
): S[] {
  const linked = new Set(
    links
      .filter(l => (kind === 'aa' ? l.aa_license_id : l.epcg_license_id) === licenceId)
      .map(l => l.shipment_id),
  )
  return shipments.filter(s => linked.has(s.id))
}

/**
 * The percent of a rupee obligation met by the linked shipments. Only when
 * every linked shipment is in rupees and has a value; otherwise null, because
 * a foreign-currency sum cannot meet a rupee obligation without a conversion
 * and a missing value would understate it.
 */
export function linkedInrPct(shipments: ValuedShipment[], obligation: number | null): number | null {
  if (!shipments.length || !(Number(obligation) > 0)) return null
  let done = 0
  for (const s of shipments) {
    if (s.shipment_value == null || !Number.isFinite(Number(s.shipment_value))) return null
    if ((s.value_currency ?? '').trim().toUpperCase() !== 'INR') return null
    done += Number(s.shipment_value)
  }
  return obligationPct(done, obligation)
}
