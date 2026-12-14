import { PRODUCT_CATEGORIES } from '@/data/products'
import type { Shipment } from '@/types'

/** Open = not closed in EDPMS (Phase 9, D-13): a delivered shipment stays open until then. */
export function openShipments(shipments: Shipment[]): Shipment[] {
  return shipments.filter(s => !s.edpmsClosedOn)
}

function inChapter(prefix: string, chapter: number): boolean {
  const [start, end = start] = prefix.split('-').map(Number)
  return chapter >= start && chapter <= end
}

/** The shipment's product plus every category its HS chapters fall in (chapter 84 is in two). */
export function shipmentCategories(shipment: Shipment): string[] {
  const ids = new Set<string>([shipment.product])
  for (const hs of [shipment.hsCode, ...(shipment.lineHsCodes ?? [])]) {
    const chapter = Number(hs?.slice(0, 2))
    if (!chapter) continue
    for (const category of PRODUCT_CATEGORIES) {
      if (category.hsPrefix.some(prefix => inChapter(prefix, chapter))) ids.add(category.id)
    }
  }
  return [...ids]
}

export interface ShipmentGroup {
  key: string
  product: string
  destination: string
  hsCode: string | null
  shipmentIds: string[]
  shipmentNames: string[]
}

/** One group per product, destination and HS code (product and destination without an HS). */
export function deriveGroups(shipments: Shipment[]): ShipmentGroup[] {
  const groups = new Map<string, ShipmentGroup>()
  for (const s of shipments) {
    const hsCode = s.hsCode || null
    const key = `${s.product}|${s.country}|${hsCode ?? ''}`
    let group = groups.get(key)
    if (!group) {
      group = { key, product: s.product, destination: s.country, hsCode, shipmentIds: [], shipmentNames: [] }
      groups.set(key, group)
    }
    group.shipmentIds.push(s.id)
    group.shipmentNames.push(s.name)
  }
  return [...groups.values()]
}

export function groupTitle(group: ShipmentGroup): string {
  const what = group.hsCode
    ? `HS ${group.hsCode}`
    : PRODUCT_CATEGORIES.find(p => p.id === group.product)?.label ?? group.product
  return `${what} to ${group.destination}`
}
