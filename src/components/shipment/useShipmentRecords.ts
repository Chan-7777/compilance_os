// ============================================================================
// useShipmentRecords (Phase 4, plan 04-03)
//
// One Loadable per kind for one shipment id. A kind that fails does not stop
// the others. A late answer for an earlier id or an earlier request is dropped.
// State is only set from promise callbacks, never inside an effect body.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ShipmentLineFigures } from '@/lib/api'
import type { InvoiceDocument } from '@/lib/invoice-documents'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import { FAILED, LOADING, ready, type Loadable } from './loadable'
import {
  loadBrcRecordsFor, loadIgstClaimsFor, loadInvoicesFor, loadLineFiguresFor, loadShipmentRow,
  type IgstClaimRow, type RecordKind, type ShipmentRow,
} from './records'

interface Slots {
  id: string
  row: Loadable<ShipmentRow | null>
  figures: Loadable<ShipmentLineFigures | null>
  invoices: Loadable<InvoiceDocument[]>
  igst: Loadable<IgstClaimRow[]>
  brc: Loadable<BRCRecord[]>
}

const KINDS: RecordKind[] = ['row', 'invoices', 'igst', 'brc']
const ALL_KINDS: RecordKind[] = ['row', 'figures', 'invoices', 'igst', 'brc']

function fresh(id: string): Slots {
  return { id, row: LOADING, figures: LOADING, invoices: LOADING, igst: LOADING, brc: LOADING }
}

export interface ShipmentRecords {
  shipmentId: string
  row: Loadable<ShipmentRow | null>
  figures: Loadable<ShipmentLineFigures | null>
  invoices: Loadable<InvoiceDocument[]>
  igst: Loadable<IgstClaimRow[]>
  brc: Loadable<BRCRecord[]>
  retryFailed: () => void
  reload: (kind: RecordKind) => void
}

export function useShipmentRecords(shipmentId: string): ShipmentRecords {
  const [slots, setSlots] = useState<Slots>(() => fresh(shipmentId))
  const idRef = useRef(shipmentId)
  const seq = useRef<Record<RecordKind, number>>({ row: 0, figures: 0, invoices: 0, igst: 0, brc: 0 })
  const rowRef = useRef<ShipmentRow | null>(null)

  const put = useCallback((id: string, kind: RecordKind, value: Loadable<unknown>) => {
    setSlots((prev) => ({ ...(prev.id === id ? prev : fresh(id)), [kind]: value }) as Slots)
  }, [])

  // Named so the figures follow-up can call itself without reading `run` inside its own initialiser.
  const run = useCallback(function runKind(kind: RecordKind, id: string) {
    const n = ++seq.current[kind]
    const live = () => seq.current[kind] === n && idRef.current === id
    let p: Promise<unknown>
    if (kind === 'row') p = loadShipmentRow(id)
    else if (kind === 'invoices') p = loadInvoicesFor(id)
    else if (kind === 'igst') p = loadIgstClaimsFor(id)
    else if (kind === 'brc') p = loadBrcRecordsFor(id)
    else if (rowRef.current) p = loadLineFiguresFor(rowRef.current)
    else p = Promise.resolve(null)
    p.then(
      (data) => {
        if (!live()) return
        put(id, kind, ready(data))
        if (kind === 'row') {
          rowRef.current = data as ShipmentRow | null
          if (data) runKind('figures', id)
          else put(id, 'figures', ready(null))
        }
      },
      () => { if (live()) put(id, kind, FAILED) },
    )
  }, [put])

  useEffect(() => {
    idRef.current = shipmentId
    rowRef.current = null
    for (const kind of KINDS) run(kind, shipmentId)
  }, [shipmentId, run])

  const current: Slots = slots.id === shipmentId ? slots : fresh(shipmentId)

  const reload = useCallback((kind: RecordKind) => {
    put(idRef.current, kind, LOADING)
    run(kind, idRef.current)
  }, [put, run])

  const retryFailed = useCallback(() => {
    for (const kind of ALL_KINDS) {
      if (current[kind].state === 'failed') reload(kind)
    }
  }, [current, reload])

  return {
    shipmentId, row: current.row, figures: current.figures, invoices: current.invoices,
    igst: current.igst, brc: current.brc, retryFailed, reload,
  }
}
