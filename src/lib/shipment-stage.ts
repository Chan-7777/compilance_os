// ============================================================================
// Shipment stage helpers (Release A-6)
//
// "Before Customs" is the owner-confirmed definition (CONTEXT FIX-08): the status
// is pending, preparing or in_progress AND no shipping bill number exists yet.
// There is no LEO data until Phase 9, so a shipping bill is the Customs signal.
// ============================================================================

import type { Shipment } from '@/types'

const PRE_CUSTOMS_STATUSES: ReadonlyArray<Shipment['status']> = ['pending', 'preparing', 'in_progress']

/** True while the Pre-Shipment Compliance Gate may still be run and stored. */
export function isBeforeCustoms(s: Pick<Shipment, 'status' | 'shippingBillNo'>): boolean {
  if (s.shippingBillNo && s.shippingBillNo.trim() !== '') return false
  return PRE_CUSTOMS_STATUSES.includes(s.status)
}
