import { PRODUCT_CATEGORIES } from '@/data/products'
import type { Shipment } from '@/types'

/** Open = not delivered (A2), until Phase 9 adds closure. */
export function openShipments(shipments: Shipment[]): Shipment[] {
  return shipments.filter(s => s.status !== 'delivered')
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
