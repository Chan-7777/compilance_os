// "Review soon" means the alert touches an open shipment (D-11); everything else is FYI.
import { PRODUCT_CATEGORIES } from '@/data/products'
import { openShipments, shipmentCategories } from './shipment-groups'
import type { Alert, Shipment } from '@/types'

/** Feed tags are category ids; the seed rows use ids in title case or full labels. */
function categoryId(tag: string): string {
  const t = tag.toLowerCase()
  return PRODUCT_CATEGORIES.find(p => p.id === t || p.label.toLowerCase() === t)?.id ?? t
}

export function classifyAlerts(alerts: Alert[], shipments: Shipment[]): Alert[] {
  const open = openShipments(shipments).map(s => ({ name: s.name, country: s.country, categories: shipmentCategories(s) }))
  return alerts.map(alert => {
    const tags = (alert.productTags ?? []).map(categoryId)
    const matchedShipments = open
      .filter(s => s.country === alert.country || tags.some(t => s.categories.includes(t)))
      .map(s => s.name)
    const fyi = matchedShipments.length === 0
    const severity = fyi ? 'info' : alert.severity === 'critical' ? 'critical' : 'warning'
    return { ...alert, severity, matchedShipments, fyi }
  })
}
