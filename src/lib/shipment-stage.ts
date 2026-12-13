// ============================================================================
// Shipment stage helpers (Release A-6)
//
// "Before Customs" is the owner-confirmed definition (CONTEXT FIX-08): the status
// is pending, preparing or in_progress AND no shipping bill number exists yet.
// The Customs stage ticks on the LEO date (Phase 9, D-01), but this lock stays on
// the shipping bill: once goods are declared on it, a pre-shipment check can no
// longer change them.
// ============================================================================

import type { Shipment } from '@/types'

const PRE_CUSTOMS_STATUSES: ReadonlyArray<Shipment['status']> = ['pending', 'preparing', 'in_progress']

/** True while the Pre-Shipment Compliance Gate may still be run and stored. */
export function isBeforeCustoms(s: Pick<Shipment, 'status' | 'shippingBillNo'>): boolean {
  if (s.shippingBillNo && s.shippingBillNo.trim() !== '') return false
  return PRE_CUSTOMS_STATUSES.includes(s.status)
}

/**
 * How urgently a shipment needs the exporter (FIX-07, CONTEXT / RESEARCH definition).
 *   0  gate blocked, or sanctions flag / block
 *   1  gate still pending and the shipment is not delivered
 *   2  everything else
 */
export function needsActionRank(s: Pick<Shipment, 'gateStatus' | 'sanctionsRisk' | 'status'>): 0 | 1 | 2 {
  if (s.gateStatus === 'blocked') return 0
  if (s.sanctionsRisk === 'flag' || s.sanctionsRisk === 'block') return 0
  if (s.gateStatus === 'pending' && s.status !== 'delivered') return 1
  return 2
}

/**
 * Needs-action first, then newest date first inside each rank. A missing date sorts
 * after dated shipments of the same rank. Equal rank and date keep the incoming order
 * (App loads created_at desc), so the sort is stable. Returns a new array.
 */
export function sortShipmentsForList(list: readonly Shipment[]): Shipment[] {
  return list
    .map((shipment, index) => ({ shipment, index, rank: needsActionRank(shipment) }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank
      const ad = a.shipment.date || ''
      const bd = b.shipment.date || ''
      if (ad !== bd) {
        if (!ad) return 1
        if (!bd) return -1
        return ad < bd ? 1 : -1
      }
      return a.index - b.index
    })
    .map(x => x.shipment)
}
