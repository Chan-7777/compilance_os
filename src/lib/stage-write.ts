// Stage facts typed on the shipment page (Phase 9): LEO date, EGM and, once, a
// shipping bill. The exporter writes the row; a CA goes through a database
// function (caStageWriter in ca-write.ts). The database holds the rules.
import { supabase } from '@/lib/supabase'
import { NOT_SAVED, requireWritten } from '@/lib/ca-write'
import { normShippingBill } from '@/lib/sb-import'
import { fetchScheduledRodtepRate } from '@/lib/api'
import { datedRodtepRate, rodtepRateDate } from '@/lib/rodtep'

export interface StageFields {
  leo_date?: string | null
  egm_date?: string | null
  egm_no?: string | null
  edpms_closed_on?: string | null
  edpms_closed_how?: 'bank_marked_off' | 'exporter_declaration' | null
  edpms_closure_ref?: string | null
  sb_value_inr?: number | null
  shipping_bill_no?: string
  date?: string
  date_source?: 'shipping_bill'
  rodtep_rate?: number
  rodtep_match_type?: string
}

/** The stored row a rate is re-dated from. */
export interface RateRow {
  shipping_bill_no?: string | null
  hs_code: string | null
  date: string
  leo_date?: string | null
}

export interface StageWriter {
  /** `row` is the one shipment's stored row, needed when the LEO date or shipping bill changes. */
  save(ids: string[], fields: StageFields, row?: RateRow): Promise<void>
  /** Exporter only: a shipment with no shipping bill gets one typed, once. */
  addShippingBill?(id: string, number: string, date: string, row?: RateRow): Promise<void>
}

/** The sentence to show for a typed stage date, or null when it can be saved. */
export function validateStageDate(value: string, today: string, what: 'LEO' | 'EGM' | 'SB' | 'closure'): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return `Enter the ${what} date.`
  return value > today ? `${what === 'SB' ? 'An' : 'A'} ${what} date cannot be in the future.`.replace('A EGM', 'An EGM') : null
}

/**
 * The fields plus the RoDTEP rate for the new rate date, so both go in one
 * write (D-04). Only when the LEO date or SB date changes on a row with an HS code.
 */
export async function withRate(ids: string[], fields: StageFields, row?: RateRow): Promise<StageFields> {
  if (!('leo_date' in fields) && !('date' in fields)) return fields
  if (!row?.hs_code) return fields
  if (ids.length !== 1) throw new Error(NOT_SAVED)
  const next = {
    date: fields.date ?? row.date,
    leo_date: 'leo_date' in fields ? fields.leo_date : row.leo_date,
  }
  try {
    const scheduled = await fetchScheduledRodtepRate(row.hs_code)
    return {
      ...fields,
      rodtep_rate: datedRodtepRate(scheduled, row.hs_code, rodtepRateDate(next)),
      rodtep_match_type: scheduled.matchType,
    }
  } catch (error) {
    console.error('rodtep rate lookup failed', error)
    throw new Error("Couldn't look up the RoDTEP rate for the new date. Nothing was saved.")
  }
}

export function exporterStageWriter(companyId: string): StageWriter {
  const save = async (ids: string[], fields: StageFields, row?: RateRow) => {
    const write = await withRate(ids, fields, row)
    const result = await supabase.from('shipments').update(write).in('id', ids).eq('company_id', companyId).select('id')
    requireWritten(result)
    if ((result.data as unknown[]).length !== ids.length) throw new Error(NOT_SAVED)
  }
  return {
    save,
    async addShippingBill(id, number, date, row) {
      const typed = number.trim()
      const { data, error } = await supabase
        .from('shipments').select('id, name, shipping_bill_no').eq('company_id', companyId).not('shipping_bill_no', 'is', null)
      if (error) {
        console.error('shipping bill numbers load failed', error)
        throw new Error("Couldn't check this number against your other shipments. Nothing was saved.")
      }
      const clash = (data as { id: string; name: string; shipping_bill_no: string }[])
        .find(s => s.id !== id && normShippingBill(s.shipping_bill_no) === normShippingBill(typed))
      if (clash) throw new Error(`Shipping bill ${typed} is already on shipment ${clash.name}.`)
      await save([id], { shipping_bill_no: typed, date, date_source: 'shipping_bill' }, row)
    },
  }
}

/** Shipments with a realised BRC record: the only ones that can be closed (D-05). */
export async function loadRealisedShipmentIds(companyId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('brc_firc_records').select('shipment_id').eq('company_id', companyId).eq('status', 'realized')
  if (error || !data) {
    console.error('realised shipments load failed', error)
    throw new Error("Couldn't load BRC records.")
  }
  return new Set((data as { shipment_id: string | null }[]).flatMap(r => (r.shipment_id ? [r.shipment_id] : [])))
}
