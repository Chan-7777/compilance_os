// ============================================================================
// Checklist keys - how a tick is identified.
//
// Ticks used to be stored under the item's position in the generated list
// ("1", "2", ...). That list changes with product, first country and HS code,
// so a saved tick would land on a different item later. translateLegacyKeys
// converts ticks saved under those positions; the stable-key helpers live
// beside it.
// ============================================================================

import { generateChecklist } from '@/utils/checklist-generator'

/** The duty drawback item's text carries a rate that can change, so its key is fixed. */
export const DUTY_DRAWBACK_KEY = 'indian-compliance:duty-drawback'

/** Position the duty drawback item had before keys became stable. */
const LEGACY_DRAWBACK_ID = '9001'

/**
 * Convert ticks saved under old positional ids into the current keys, using the
 * product and country the row was saved with. A key that is not all digits is
 * already current and stays as it is; a position the list does not have (a tick
 * for an AI-generated item, say) also stays, so no saved tick is thrown away.
 */
export function translateLegacyKeys(
  checked: Record<string, boolean>,
  product: string,
  countryCode: string
): Record<string, boolean> {
  const base = generateChecklist(product, countryCode)
  const out: Record<string, boolean> = {}
  for (const [key, value] of Object.entries(checked)) {
    let target = key
    if (key === LEGACY_DRAWBACK_ID) {
      target = DUTY_DRAWBACK_KEY
    } else if (/^\d+$/.test(key)) {
      const item = base[Number(key) - 1]
      if (item) target = String(item.id)
    }
    out[target] = value
  }
  return out
}
