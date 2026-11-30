import type { CBAMSector } from '@/data/cbam-hs-codes'
import { sameHsCode } from '@/lib/shipment-facts'
import { formatKg } from '@/lib/number'

export interface ScopedShipment {
  id: string
  name: string
  hs_code: string
  country: string
  date: string
  shipping_bill_no: string | null
  shipment_value: number | null
  value_currency: string | null
  product: string | null
  sector: CBAMSector | null
}

// Net weight of each CBAM line of a shipment's issued invoice, from the same
// per-HS rule the Gate uses (hsLineWeights). No weight is ever backed out of the
// shipment's value.
export type ShipmentWeight =
  | { state: 'ok'; parts: Array<{ hsCode: string; kg: number }> }
  | { state: 'missing' }
  | { state: 'no-line' }
  | { state: 'unreadable' }

/** What the HS row says about the invoice weights of its consignments. */
export function weightCell(ships: Pick<ScopedShipment, 'id'>[], rowHs: string, weights: Record<string, ShipmentWeight>): string {
  const states = ships.map(s => weights[s.id])
  if (states.some(w => !w)) return 'Checking invoices…'
  if (states.some(w => w.state === 'unreadable')) return 'Invoice could not be read. Reload to try again.'
  const several = ships.length > 1
  const noLine = states.filter(w => w.state === 'no-line').length
  if (noLine > 0) {
    return `The issued invoice has no line with HS ${rowHs}${several ? ` (${noLine} of ${ships.length})` : ''}`
  }
  const missing = states.filter(w => w.state === 'missing').length
  if (missing > 0) {
    return `Weight needed: enter net weights on the shipment's invoice${several ? ` (${missing} of ${ships.length})` : ''}`
  }
  // Sum the parts per HS code (by digits), in first-seen order.
  const perCode: Array<{ hsCode: string; kg: number }> = []
  for (const w of states) {
    if (w.state !== 'ok') continue
    for (const part of w.parts) {
      const d = part.hsCode.replace(/\D/g, '')
      const found = perCode.find(c => c.hsCode.replace(/\D/g, '') === d)
      if (found) found.kg += part.kg
      else perCode.push({ hsCode: part.hsCode, kg: part.kg })
    }
  }
  if (perCode.every(c => sameHsCode(c.hsCode, rowHs))) {
    const kg = perCode.reduce((sum, c) => sum + c.kg, 0)
    return `${formatKg(kg)} kg net`
  }
  return perCode.map(c => `${formatKg(c.kg)} kg net (HS ${c.hsCode})`).join(', ')
}
