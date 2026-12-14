// "Shipments by stage" rows (Phase 5, plan 05-03, HOME-03). Pure. The stage is
// the one the shipment page strip shows; a source that did not load is never
// read as "nothing recorded".
import { ready, type Loadable } from '@/components/shipment/loadable'
import { STAGE_STRIP_LABEL, stageStatusFor, type StageKey } from '@/components/shipment/stage-status'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import type { InvoiceDocument } from '@/lib/invoice-documents'
import { sortShipmentsForList } from '@/lib/shipment-stage'
import type { Shipment } from '@/types'
import type { HomeShipmentRow } from './home-data'
import type { homeBuyerLines } from './home-money'
import type { NeedsAction } from './needs-today'

export interface PipelineRow {
  id: string
  name: string
  /** null while a source is loading. */
  stage: string | null
  blocker: string
  action: NeedsAction
}

type BuyerLine = ReturnType<typeof homeBuyerLines>[number]

const NONE = '—'

const forShipment = <T, U>(l: Loadable<T[]>, keep: (item: T) => boolean, pick: (item: T) => U): Loadable<U[]> =>
  l.state === 'ready' ? ready(l.data.filter(keep).map(pick)) : l

function blockerFor(current: StageKey | null, row: HomeShipmentRow, lines: BuyerLine[]): string {
  if (current === 'checks') return row.gate_status === 'blocked' ? 'Gate blocked' : NONE
  if (current === 'docs') return 'No invoice'
  if (current === 'customs') return row.shipping_bill_no?.trim() ? 'No LEO date' : 'No shipping bill'
  if (current === 'shipped') return 'No EGM date'
  if (current === 'closure') return 'Ready to close'
  if (current !== 'realisation') return NONE
  const own = lines.filter((l) => l.shipmentId === row.id && l.realised === null)
  // An overdue line outranks one still waiting for the AD bank (D-02).
  const badge = own.find((l) => l.badge && l.state.status !== 'confirm_with_ad')?.badge
  if (badge) return badge.text
  return own.some((l) => l.state.status === 'confirm_with_ad') ? 'AD bank confirms due date' : NONE
}

export function pipelineRows(
  rows: HomeShipmentRow[],
  invoices: Loadable<InvoiceDocument[]>,
  brc: Loadable<BRCRecord[]>,
  buyerLines: BuyerLine[],
  /** EDPMS-closed shipments are hidden unless asked for (D-14). */
  closed = false,
): PipelineRow[] {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const ordered = sortShipmentsForList(rows.filter((r) => !!r.edpms_closed_on === closed).map((r) => ({
    id: r.id, date: r.date, status: r.status, gateStatus: r.gate_status, sanctionsRisk: r.sanctions_risk,
  }) as unknown as Shipment))

  return ordered.map(({ id }) => {
    const row = byId.get(id)!
    if (closed) return { id, name: row.name, stage: 'Closed', blocker: NONE, action: { label: 'Open shipment', shipmentId: id } }
    const result = stageStatusFor({
      shipment: {
        gateStatus: row.gate_status, shippingBillNo: row.shipping_bill_no, status: row.status,
        leoDate: row.leo_date ?? undefined, egmDate: row.egm_date ?? undefined, edpmsClosedOn: row.edpms_closed_on ?? undefined,
      } as Parameters<typeof stageStatusFor>[0]['shipment'],
      invoices: forShipment(invoices, (d) => d.invoice.shipmentId === id, (d) => ({ status: d.invoice.status })),
      brc: forShipment(brc, (b) => b.shipment_id === id, (b) => ({ status: b.status })),
    })
    const stage = result.loading ? null
      : result.current ? STAGE_STRIP_LABEL[result.current]
      // Nothing current while a source is missing is unknown, not "all done".
      : result.incomplete ? NONE : 'All recorded stages done'
    const action: NeedsAction = result.current === 'docs'
      ? { label: 'Create invoice', view: 'invoices' }
      : { label: 'Open shipment', shipmentId: id }
    return { id, name: row.name, stage, blocker: blockerFor(result.current, row, buyerLines), action }
  })
}
