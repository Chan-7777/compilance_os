// One Loadable per source for one company (the useShipmentRecords pattern): a
// failed source does not stop the others, a late answer for an older request or
// another company is dropped, and state is only set from promise callbacks.
import { useCallback, useEffect, useRef, useState } from 'react'
import { FAILED, LOADING, ready, type Loadable } from '@/components/shipment/loadable'
import type { InvoiceDocument } from '@/lib/invoice-documents'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import type { IgstClaimRow } from '@/components/shipment/records'
import type { AALicense, EPCGLicense } from '@/lib/licences'
import type { ReviewData } from '@/lib/ca-review'
import {
  loadHomeAa, loadHomeBrc, loadHomeEpcg, loadHomeIgst, loadHomeInvoices, loadHomeReview, loadHomeShipments,
  type HomeShipments, type HomeSource,
} from './home-data'

interface Slots {
  companyId: string | null
  shipments: Loadable<HomeShipments>
  invoices: Loadable<InvoiceDocument[]>
  igst: Loadable<IgstClaimRow[]>
  brc: Loadable<BRCRecord[]>
  aa: Loadable<AALicense[]>
  epcg: Loadable<EPCGLicense[]>
  review: Loadable<ReviewData>
}

const LOADERS: Record<HomeSource, (companyId: string | null) => Promise<unknown>> = {
  shipments: loadHomeShipments,
  invoices: loadHomeInvoices,
  igst: loadHomeIgst,
  brc: loadHomeBrc,
  aa: loadHomeAa,
  epcg: loadHomeEpcg,
  review: loadHomeReview,
}
const SOURCES = Object.keys(LOADERS) as HomeSource[]

function fresh(companyId: string | null): Slots {
  return { companyId, shipments: LOADING, invoices: LOADING, igst: LOADING, brc: LOADING, aa: LOADING, epcg: LOADING, review: LOADING }
}

export function useHomeData(companyId: string | null) {
  const [slots, setSlots] = useState<Slots>(() => fresh(companyId))
  const idRef = useRef(companyId)
  const seq = useRef<Record<HomeSource, number>>({ shipments: 0, invoices: 0, igst: 0, brc: 0, aa: 0, epcg: 0, review: 0 })

  const put = useCallback((id: string | null, source: HomeSource, value: Loadable<unknown>) => {
    setSlots((prev) => ({ ...(prev.companyId === id ? prev : fresh(id)), [source]: value }) as Slots)
  }, [])

  const run = useCallback((source: HomeSource, id: string | null) => {
    const n = ++seq.current[source]
    const live = () => seq.current[source] === n && idRef.current === id
    LOADERS[source](id).then(
      (data) => { if (live()) put(id, source, ready(data)) },
      () => { if (live()) put(id, source, FAILED) },
    )
  }, [put])

  useEffect(() => {
    idRef.current = companyId
    for (const source of SOURCES) run(source, companyId)
  }, [companyId, run])

  const current = slots.companyId === companyId ? slots : fresh(companyId)

  const reload = useCallback((source: HomeSource) => {
    put(idRef.current, source, LOADING)
    run(source, idRef.current)
  }, [put, run])

  return { ...current, reload }
}
