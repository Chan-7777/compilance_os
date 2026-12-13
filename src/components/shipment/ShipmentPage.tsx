// ============================================================================
// Shipment page frame (Phase 4, plan 04-02, D-06 / D-08)
//
// One shipment at /shipments/<id>: header, sticky message slot, the reserved
// (empty) Phase 6 CA review slot, the strip slot (04-03), then the body grid.
// The stages hold every tool; nothing rides below them any more.
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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
import { useRun } from '@/hooks/useRun'
import { FinancePanel } from './FinancePanel'
import { LinkedRecords } from './LinkedRecords'
import { KIND_WORD } from './link-words'
import { PipelineStrip } from './PipelineStrip'
import { RecoveriesPanel } from './RecoveriesPanel'
import { linkRecord, type LinkCandidate, type LinkKind } from './records'
import { ShipmentStages, type StageDisclosure } from './ShipmentStages'
import { ShipmentPageContext, type ShipmentPageContextValue } from './page-context'
import { stageStatusFor, type StageKey } from './stage-status'
import type { ShipmentTools } from './tools'
import type { StageWriter } from '@/lib/stage-write'
import { useShipmentRecords } from './useShipmentRecords'
import type { Loadable } from './loadable'
import { formatDate } from '@/lib/date'
import type { CompanyProfile, Shipment, ViewType } from '@/types'

export interface ShipmentPageProps {
  shipment: Shipment | null
  loadStatus: LoadStatus
  companyProfile: CompanyProfile
  onBack: () => void
  onRetryLoad?: () => void
  message?: BannerMessage | null
  messageRetry?: (() => void) | null
  /** The signed-in company, for the Link lists. */
  companyId?: string | null
  /** Opens another screen by view id (invoices, igst-tracker, brc-firc, rodtep). */
  onNavigate?: (view: ViewType, shipmentId?: string) => void
  /** Clears the tools message when a link starts, so one message shows at a time. */
  onClearMessage?: () => void
  /** The state and actions of the tools inside the stages, for this shipment. */
  tools?: ShipmentTools
  /** Screens the plan locks: their tools show as locked cards in their stage (default: none). */
  lockedViews?: ReadonlySet<ViewType>
  /** Where Upgrade plan on a locked tool goes. */
  onUpgrade?: () => void
  /** App's FTA source line, so FTA eligibility reads like Trade Deals. */
  ftaMeta?: ShipmentPageContextValue['ftaMeta']
  /** The accountant's client view: no record link buttons. */
  readOnly?: boolean
  /** Saves LEO, EGM and a typed shipping bill. With readOnly it is the accountant's granted data entry. */
  stageWriter?: StageWriter
  /** A stage fact was saved: refresh the shipment without leaving the page. */
  onStageSaved?: () => void
  /** The review strip for this shipment (06-08). */
  review?: ReactNode
}

const NO_LOCKS: ReadonlySet<ViewType> = new Set<ViewType>()

function mapLoadable<T, U>(l: Loadable<T>, f: (d: T) => U): Loadable<U> {
  return l.state === 'ready' ? { state: 'ready', data: f(l.data) } : l
}

/** Strip and records for one shown shipment: one records hook, status from recorded facts only (D-09). */
function FoundBody({
  shipment, companyProfile, wide, phone, tools, companyId, onNavigate, onClearMessage, onLinkMessage, readOnly, review, stageWriter, onStageSaved,
}: {
  stageWriter?: StageWriter
  onStageSaved?: () => void
  readOnly?: boolean
  review?: ReactNode
  shipment: Shipment
  companyProfile: CompanyProfile
  wide: boolean
  phone: boolean
  tools?: ShipmentTools
  companyId: string | null
  onNavigate: (view: ViewType, shipmentId?: string) => void
  onClearMessage?: () => void
  onLinkMessage: (m: BannerMessage | null) => void
}) {
  const records = useShipmentRecords(shipment.id)
  const { busy, message, run } = useRun('Shipment page')
  const result = stageStatusFor({
    shipment,
    invoices: mapLoadable(records.invoices, (docs) => docs.map((d) => ({ status: d.invoice.status }))),
    brc: mapLoadable(records.brc, (rows) => rows.map((r) => ({ status: r.status }))),
  })

  // What the user opened or closed by hand this visit; reloading restores the default.
  const [disclosure, setDisclosure] = useState<StageDisclosure>({ stages: {}, tools: {} })
  const [jump, setJump] = useState<{ key: StageKey; toolId?: string; n: number } | null>(null)

  const toggleStage = useCallback((key: StageKey, open: boolean) => {
    setDisclosure((d) => ({ ...d, stages: { ...d.stages, [key]: open } }))
  }, [])
  const toggleTool = useCallback((id: string, open: boolean) => {
    setDisclosure((d) => ({ ...d, tools: { ...d.tools, [id]: open } }))
  }, [])
  // Open the stage (and the tool when one is named); the effect below scrolls and moves focus.
  const jumpTo = useCallback((key: StageKey, toolId?: string) => {
    setDisclosure((d) => ({
      stages: { ...d.stages, [key]: true },
      tools: toolId ? { ...d.tools, [toolId]: true } : d.tools,
    }))
    setJump((j) => ({ key, toolId, n: (j?.n ?? 0) + 1 }))
  }, [])

  // DOM only: scroll the stage to the top (no animation when reduced motion is asked for)
  // and focus its heading, or the tool's heading. It never changes the address.
  useEffect(() => {
    if (!jump) return
    const stage = document.getElementById(`stage-${jump.key}`)
    const tool = jump.toolId ? document.getElementById(`tool-${jump.toolId}`) : null
    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const target = tool ?? stage
    target?.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
    const heading = (jump.toolId && document.getElementById(`tool-${jump.toolId}-heading`))
      || document.getElementById(`stage-${jump.key}-heading`)
    heading?.focus({ preventScroll: true })
  }, [jump])

  // Scroll to a row of Records for this shipment and focus its Link action (the Documents stage's Link invoice).
  const jumpToRecord = useCallback((kind: 'invoices') => {
    const row = document.querySelector<HTMLElement>(`[data-record="${kind}"]`)
    if (!row) return
    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    row.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
    row.querySelector<HTMLElement>('[data-link-control]')?.focus({ preventScroll: true })
  }, [])

  const link = async (kind: LinkKind, candidate: LinkCandidate) => {
    onClearMessage?.()
    return run(async () => {
      await linkRecord(kind, candidate.id, shipment.id)
      records.reload(kind)
    }, `Linked ${KIND_WORD[kind].one} ${candidate.identifier} to this shipment.`)
  }

  // The link result goes up to the page's one message slot.
  useEffect(() => { onLinkMessage(message) }, [message, onLinkMessage])

  const recoveries = <RecoveriesPanel records={records} onRetry={(kind) => records.reload(kind)} />
  // Order opens the LC template tool; Realisation opens the Post-shipment finance tool.
  const finance = (
    <FinancePanel
      shipment={shipment}
      onGoTo={(stage) => (stage === 'order' ? jumpTo('order', 'lc-template') : jumpTo('realisation', 'post-shipment-finance'))}
    />
  )

  return (
    <>
      <div data-slot="ca-review">{review}</div>
      <PipelineStrip result={result} onSelect={(key) => jumpTo(key)} onRetry={records.retryFailed} />
      {/* Under 1024px Recoveries and Finance sit directly under the strip and above the records (D-07). */}
      {!wide && !phone && (
        <div
          style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: ds.spacing.md, alignItems: 'start', marginBottom: ds.spacing.lg,
          }}
        >
          {recoveries}
          {finance}
        </div>
      )}
      {phone && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md, marginBottom: ds.spacing.lg }}>
          {recoveries}
          {finance}
        </div>
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: wide ? 'minmax(0, 1fr) 320px' : 'minmax(0, 1fr)',
          gap: ds.spacing.lg,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <LinkedRecords
            shipmentId={shipment.id}
            companyId={companyId}
            records={records}
            onRetry={(kind) => records.reload(kind)}
            onNavigate={onNavigate}
            onLink={link}
            busy={busy}
            readOnly={readOnly}
          />
          <div style={{ margin: `${ds.spacing.lg} 0` }}>
            <ShipmentStages
              result={result}
              shipment={shipment}
              companyProfile={companyProfile}
              records={records}
              tools={tools}
              disclosure={disclosure}
              onToggleStage={toggleStage}
              onToggleTool={toggleTool}
              onRetry={(kind) => records.reload(kind)}
              onJumpToRecord={jumpToRecord}
              onNavigate={onNavigate}
              entry={{
                writer: stageWriter,
                unlock: readOnly,
                onSaved: () => { records.reload('row'); onStageSaved?.() },
              }}
            />
          </div>
        </div>
        {wide && (
          <aside
            aria-label="Recoveries and finance"
            style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: ds.spacing.lg, alignSelf: 'start' }}
          >
            {recoveries}
            {finance}
          </aside>
        )}
      </div>
    </>
  )
}

export function ShipmentPage({
  shipment, loadStatus, companyProfile, onBack, onRetryLoad, message, messageRetry,
  companyId = null, onNavigate, onClearMessage, tools, lockedViews, onUpgrade, ftaMeta, readOnly, review, stageWriter, onStageSaved,
}: ShipmentPageProps) {
  const pageContext = useMemo<ShipmentPageContextValue>(
    () => ({ lockedViews: lockedViews ?? NO_LOCKS, onUpgrade: onUpgrade ?? (() => {}), ftaMeta, companyId }),
    [lockedViews, onUpgrade, ftaMeta, companyId],
  )
  const [linkMessage, setLinkMessage] = useState<BannerMessage | null>(null)
  const wide = !useMobile(1024)
  const phone = useMobile(641)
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

  // One message at a time: the tools message when set, otherwise the latest link result.
  const shown = message ?? (found ? linkMessage : null)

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
      <FoundBody
        key={found.id}
        shipment={found} companyProfile={companyProfile} wide={wide} phone={phone}
        tools={tools} companyId={companyId} readOnly={readOnly} review={review} stageWriter={stageWriter} onStageSaved={onStageSaved}
        onNavigate={onNavigate ?? (() => {})} onClearMessage={onClearMessage} onLinkMessage={setLinkMessage}
      />
    )
  }

  return (
    <ShipmentPageContext.Provider value={pageContext}>
      <div className="ds-shipment-page">
      <PageShell>
        <div ref={headRef} tabIndex={-1} style={{ outline: 'none' }}>
          <PageHeader
            title={found ? found.name : PAGE_TITLES.shipments}
            subtitle={subtitle}
            action={found ? back : undefined}
          />
        </div>
        {shown && (
          <div style={{ position: 'sticky', top: 0, zIndex: 1, marginBottom: ds.spacing.md }}>
            <Banner kind={shown.kind} text={shown.text} onRetry={message ? messageRetry ?? undefined : undefined} />
          </div>
        )}
        {body}
      </PageShell>
      </div>
    </ShipmentPageContext.Provider>
  )
}
