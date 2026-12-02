// ============================================================================
// Shipment page frame (Phase 4, plan 04-02, D-06 / D-08)
//
// One shipment at /shipments/<id>: header, sticky message slot, the reserved
// (empty) Phase 6 CA review slot, the strip slot (04-03), then the body grid.
// Until the stages are built the existing tools ride in legacyDetail.
// ============================================================================

import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import type { BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DsIcon } from '@/components/ds/icons'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { StateLoading } from '@/components/ds/Skeleton'
import { PAGE_TITLES } from '@/components/page-titles'
import { describeShipment } from '@/components/views/ShipmentsList.helpers'
import type { LoadStatus } from '@/components/views/Dashboard'
import { useMobile } from '@/hooks/useMobile'
import { PipelineStrip } from './PipelineStrip'
import { stageStatusFor, type StageKey } from './stage-status'
import { useShipmentRecords } from './useShipmentRecords'
import type { Loadable } from './loadable'
import { formatDate } from '@/lib/date'
import type { CompanyProfile, Shipment } from '@/types'

export interface ShipmentPageProps {
  shipment: Shipment | null
  loadStatus: LoadStatus
  companyProfile: CompanyProfile
  onBack: () => void
  onRetryLoad?: () => void
  message?: BannerMessage | null
  messageRetry?: (() => void) | null
  /** The tools the opened row used to offer, carried unchanged until the stages are built. */
  legacyDetail?: ReactNode
}

function mapLoadable<T, U>(l: Loadable<T>, f: (d: T) => U): Loadable<U> {
  return l.state === 'ready' ? { state: 'ready', data: f(l.data) } : l
}

/** The strip: one records hook per shown shipment, status from recorded facts only (D-09). */
function StripSection({ shipment }: { shipment: Shipment }) {
  const records = useShipmentRecords(shipment.id)
  const result = stageStatusFor({
    shipment,
    invoices: mapLoadable(records.invoices, (docs) => docs.map((d) => ({ status: d.invoice.status }))),
    brc: mapLoadable(records.brc, (rows) => rows.map((r) => ({ status: r.status }))),
  })
  const select = (key: StageKey) => {
    document.getElementById(`stage-${key}`)?.scrollIntoView?.({ block: 'start' })
  }
  return <PipelineStrip result={result} onSelect={select} onRetry={records.retryFailed} />
}

export function ShipmentPage({
  shipment, loadStatus, companyProfile, onBack, onRetryLoad, message, messageRetry, legacyDetail,
}: ShipmentPageProps) {
  const wide = !useMobile(1024)
  const headRef = useRef<HTMLDivElement>(null)
  const found = loadStatus === 'ready' && shipment ? shipment : null
  const foundId = found?.id ?? null
  const foundName = found?.name ?? null

  useEffect(() => {
    if (!foundId) return
    headRef.current?.focus()
  }, [foundId])

  useEffect(() => {
    if (!foundName) return
    const previous = document.title
    document.title = `${foundName} - ${PAGE_TITLES.shipments}`
    return () => { document.title = previous }
  }, [foundName])

  const back = (
    <Button variant="ghost" leftIcon={<DsIcon icon={ArrowLeft} size={16} />} onClick={onBack}>
      Back to shipments
    </Button>
  )

  let subtitle: string | undefined
  if (found) {
    const { productLabel, countryName } = describeShipment(found, companyProfile)
    subtitle = `${productLabel} to ${countryName}, shipped ${formatDate(found.date)}.`
  }

  let body: ReactNode = null
  if (loadStatus === 'loading') {
    body = <StateLoading />
  } else if (loadStatus === 'failed') {
    body = <Banner kind="error" text="Couldn't load this shipment." onRetry={onRetryLoad} retryLabel="Retry loading" />
  } else if (!found) {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: ds.spacing.sm }}>
        <h2 style={{ margin: 0, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>
          We can't find that shipment
        </h2>
        <p style={{ margin: 0, color: ds.colors.textMuted }}>It may have been deleted, or the link may be wrong.</p>
        <Button variant="primary" onClick={onBack}>Back to shipments</Button>
      </div>
    )
  } else {
    body = (
      <>
        <div data-slot="ca-review" />
        <StripSection shipment={found} />
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: wide ? 'minmax(0, 1fr) 320px' : 'minmax(0, 1fr)',
            gap: ds.spacing.lg,
          }}
        >
          <div style={{ minWidth: 0 }}>{legacyDetail}</div>
        </div>
      </>
    )
  }

  return (
    <PageShell>
      <div ref={headRef} tabIndex={-1} style={{ outline: 'none' }}>
        <PageHeader
          title={found ? found.name : PAGE_TITLES.shipments}
          subtitle={subtitle}
          action={found ? back : undefined}
        />
      </div>
      {message && (
        <div style={{ position: 'sticky', top: 0, zIndex: 1, marginBottom: ds.spacing.md }}>
          <Banner kind={message.kind} text={message.text} onRetry={messageRetry ?? undefined} />
        </div>
      )}
      {body}
    </PageShell>
  )
}
