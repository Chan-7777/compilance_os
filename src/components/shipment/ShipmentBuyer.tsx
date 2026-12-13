// The shipment page's "Not linked to Masters" offer for an old shipment with a typed buyer
// (D-15). It reads the link itself, so what it shows is what the database holds now.

import { useEffect, useState } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { useWriteLock } from '@/components/ds/read-only-context'
import { BuyerOffer } from '@/components/views/BuyerOffer'
import { linkShipmentBuyer, loadShipmentBuyer, type Buyer, type ShipmentBuyerLink } from '@/lib/masters'

export function ShipmentBuyer({ shipmentId, companyId }: { shipmentId: string; companyId: string }) {
  const writeLocked = useWriteLock()
  const [link, setLink] = useState<(ShipmentBuyerLink & { shipmentId: string }) | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    loadShipmentBuyer(shipmentId, companyId).then(
      found => { if (live) setLink({ ...found, shipmentId }) },
      (e: unknown) => console.error('Shipment buyer load failed', e),
    )
    return () => { live = false }
  }, [shipmentId, companyId])

  if (writeLocked || !link || link.shipmentId !== shipmentId || link.buyerId || !link.name) return null

  const use = async (buyer: Buyer) => {
    setError(null)
    try {
      await linkShipmentBuyer(shipmentId, buyer.id)
      setLink(l => l && { ...l, buyerId: buyer.id })
    } catch (e) {
      // The buyer may just have been added: keep it, so the offer becomes "use it".
      setLink(l => l && { ...l, masters: l.masters.some(m => m.id === buyer.id) ? l.masters : [...l.masters, buyer] })
      setError(e instanceof Error ? e.message : 'Could not link the buyer')
    }
  }

  return (
    <div style={{ display: 'grid', gap: ds.spacing.sm, marginBottom: ds.spacing.md }}>
      <span style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>Not linked to Masters</span>
      <BuyerOffer companyId={companyId} name={link.name} masters={link.masters} onPicked={b => { void use(b) }} />
      {error && <Banner kind="error" text={error} />}
    </div>
  )
}
