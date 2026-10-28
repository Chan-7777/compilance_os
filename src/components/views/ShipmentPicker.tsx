// ============================================================================
// Linked shipment — the company's shipments for IGST and BRC/FIRC forms, so
// a record carries its shipment_id instead of being retyped and orphaned.
// ============================================================================

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { colors, fontSize } from '@theme/index'

export interface ShipmentOption {
  id: string
  name: string
  date: string
  shipping_bill_no: string | null
  hs_code: string | null
  shipment_value: number | null
  value_currency: string | null
  /** Where `date` came from: a shipping-bill import or typed in. */
  date_source: 'shipping_bill' | 'entered' | null
}

// Loaded once per company. A failed load leaves the list empty and says so;
// the record can still be saved without a link.
export function useCompanyShipments(companyId: string | null) {
  const [shipments, setShipments] = useState<ShipmentOption[]>([])
  const [loadFailed, setLoadFailed] = useState(false)
  // The company the last response was for. Loading is derived from it, so it is
  // already true on the first render that has a company (no flash of "loaded").
  const [loadedFor, setLoadedFor] = useState<string | null>(null)

  useEffect(() => {
    if (!companyId) return
    let live = true
    supabase
      .from('shipments')
      .select('id, name, date, date_source, shipping_bill_no, hs_code, shipment_value, value_currency')
      .eq('company_id', companyId)
      .order('date', { ascending: false })
      .then(({ data, error }) => {
        if (!live) return
        if (error || !data) { setLoadFailed(true); setShipments([]) }
        else { setLoadFailed(false); setShipments(data as ShipmentOption[]) }
        setLoadedFor(companyId)
      })
    return () => { live = false }
  }, [companyId])

  return { shipments, loadFailed, loading: companyId != null && loadedFor !== companyId }
}

const optionLabel = (s: ShipmentOption) =>
  [s.name, s.date?.slice(0, 10), s.shipping_bill_no ? `SB ${s.shipping_bill_no}` : null].filter(Boolean).join(' · ')

export function ShipmentPicker({ id, value, shipments, loadFailed, onChange, labelStyle, inputStyle }: {
  id: string
  value: string
  shipments: ShipmentOption[]
  loadFailed: boolean
  onChange: (shipment: ShipmentOption | null) => void
  labelStyle: React.CSSProperties
  inputStyle: React.CSSProperties
}) {
  // A linked shipment missing from the list (deleted, or the load failed)
  // stays selected rather than silently becoming "No shipment".
  const missing = value && !shipments.some(s => s.id === value)
  return (
    <div>
      <label htmlFor={id} style={labelStyle}>Linked shipment</label>
      <select id={id} style={inputStyle} value={value}
        onChange={e => onChange(shipments.find(s => s.id === e.target.value) ?? null)}>
        <option value="">No shipment</option>
        {missing && <option value={value}>Linked shipment (not in list)</option>}
        {shipments.map(s => <option key={s.id} value={s.id}>{optionLabel(s)}</option>)}
      </select>
      {loadFailed && (
        <div style={{ color: colors.status.error, fontSize: fontSize.xs, marginTop: 4 }}>
          Could not load your shipments. You can still save without a link.
        </div>
      )}
    </div>
  )
}
