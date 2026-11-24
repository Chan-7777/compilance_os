// ============================================================================
// Shipments page frame (Release B-3.3, plan 02.4-05, D-21 / D-27)
//
// PageShell, the one PageHeader h1 and its one primary action, the sticky message
// banner, the add form, the Finance This Order panel and then exactly one of: the
// loading state, the failed-load banner with Retry, the empty state or the list.
// The panels, the form and the list are built by Shipments and passed in as nodes.
// ============================================================================

import { useRef, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { useFocusReturn } from '@/hooks/useFocusReturn'
import { useMobile } from '@/hooks/useMobile'
import { PAGE_TITLES } from '@/components/page-titles'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import type { BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { EmptyState } from '@/components/ds/EmptyState'
import { DsIcon } from '@/components/ds/icons'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { StateLoading } from '@/components/ds/Skeleton'
import type { LoadStatus } from './Dashboard'

const SUBTITLE = 'Track each export shipment and run its pre-shipment compliance check.'
const ADD_LABEL = 'Add shipment'

export interface ShipmentsPageProps {
  loadStatus: LoadStatus
  onRetryLoad?: () => void
  message: BannerMessage | null
  messageRetry: (() => void) | null
  showForm: boolean
  onOpenForm: () => void
  shipmentCount: number
  /** The add form while it is open (null when closed). */
  form: ReactNode
  /** The Finance This Order panel, as it was. */
  finance: ReactNode
  /** The list of shipments. */
  list: ReactNode
}

export function ShipmentsPage({
  loadStatus, onRetryLoad, message, messageRetry, showForm, onOpenForm, shipmentCount, form, finance, list,
}: ShipmentsPageProps) {
  const phone = useMobile(641)
  const addRef = useRef<HTMLSpanElement>(null)
  const { remember } = useFocusReturn(showForm, addRef)

  const open = (trigger: HTMLElement | null) => {
    remember(trigger)
    onOpenForm()
  }

  const headerAction = loadStatus === 'failed' ? undefined : (
    <span ref={addRef} style={{ display: 'contents' }}>
      <Button variant="primary" write leftIcon={<DsIcon icon={Plus} size={16} />} onClick={e => open(e.currentTarget)}>
        {ADD_LABEL}
      </Button>
    </span>
  )

  // The phone sheet carries the message itself, so it is never hidden behind the sheet.
  const messageAtPage = message && !(phone && showForm)

  let body: ReactNode
  if (loadStatus === 'loading') {
    body = <StateLoading />
  } else if (loadStatus === 'failed') {
    body = <Banner kind="error" text="Couldn't load your shipments." onRetry={onRetryLoad} retryLabel="Retry loading" />
  } else if (shipmentCount === 0) {
    body = showForm ? null : (
      <EmptyState
        title="No shipments yet"
        description="Add a shipment to run its pre-shipment compliance check, estimate landed cost and prepare the deal pack."
        actionLabel={ADD_LABEL}
        actionVariant="secondary"
        actionWrite
        onAction={() => open(null)}
      />
    )
  } else {
    body = list
  }

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES.shipments} subtitle={SUBTITLE} action={headerAction} />
      {messageAtPage && (
        <div style={{ position: 'sticky', top: 0, zIndex: 5, marginBottom: ds.spacing.md }}>
          <Banner {...message} onRetry={messageRetry ?? undefined} />
        </div>
      )}
      {form}
      {finance}
      {body}
    </PageShell>
  )
}
