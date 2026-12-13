// Stage facts typed on the shipment page (Phase 9): LEO date, EGM and, once, a
// shipping bill. The exporter writes the row; a CA goes through a database
// function (caStageWriter in ca-write.ts). The database holds the rules.
import { supabase } from '@/lib/supabase'
import { NOT_SAVED, requireWritten } from '@/lib/ca-write'
import { normShippingBill } from '@/lib/sb-import'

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
}

export interface StageWriter {
  save(ids: string[], fields: StageFields): Promise<void>
  /** Exporter only: a shipment with no shipping bill gets one typed, once. */
  addShippingBill?(id: string, number: string, date: string): Promise<void>
}

/** The sentence to show for a typed stage date, or null when it can be saved. */
export function validateStageDate(value: string, today: string, what: 'LEO' | 'EGM' | 'SB'): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return `Enter the ${what} date.`
  return value > today ? `${what === 'SB' ? 'An' : 'A'} ${what} date cannot be in the future.`.replace('A EGM', 'An EGM') : null
}

export function exporterStageWriter(companyId: string): StageWriter {
  const save = async (ids: string[], fields: StageFields) => {
    const result = await supabase.from('shipments').update(fields).in('id', ids).eq('company_id', companyId).select('id')
    requireWritten(result)
    if ((result.data as unknown[]).length !== ids.length) throw new Error(NOT_SAVED)
  }
  return {
    save,
    async addShippingBill(id, number, date) {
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
      await save([id], { shipping_bill_no: typed, date, date_source: 'shipping_bill' })
    },
  }
}
