// The exporter home (Phase 5): money, next actions, shipments by stage, then
// compliance context.
import { useState } from 'react'
import { Banner } from '@/components/Banner'
import { PageShell } from '@/components/ds/PageShell'
import { PageHeader } from '@/components/ds/PageHeader'
import { PAGE_TITLES } from '@/components/page-titles'
import { ds } from '@theme/ds'
import { ComplianceContext, type ComplianceContextProps, type RodtepEstimate } from '@/components/views/Dashboard'
import { homeBuyerLines, moneyWaiting } from './home-money'
import { useHomeData } from './useHomeData'
import { MoneyWaiting } from './MoneyWaiting'
import { FirstRun } from './FirstRun'
import { NeedsToday } from './NeedsToday'
import { needsToday, type NeedsAction } from './needs-today'
import { pipelineRows } from './pipeline'
import { ShipmentsByStage } from './ShipmentsByStage'

interface Props extends ComplianceContextProps {
  rodtepEstimate?: RodtepEstimate | null
  rodtepEstimateNote?: string | null
  companyId: string | null
  onOpenShipment: (id: string) => void
  /** The accountant's client view: no first-run card, nothing kept in the browser. */
  clientView?: boolean
  /** Set when the link does not cover IGST, BRC, licences and markets: the sentence shown instead (D-02). */
  notShared?: string | null
}

const skipKey = (companyId: string | null) => `cos.home.first-run-skipped.${companyId ?? 'none'}`

function wasSkipped(companyId: string | null): boolean {
  try { return sessionStorage.getItem(skipKey(companyId)) === '1' } catch { return false }
}

export function ExporterHome({ companyId, onOpenShipment, rodtepEstimate = null, rodtepEstimateNote = null, clientView = false, notShared = null, ...context }: Props) {
  const data = useHomeData(companyId)
  const figures = moneyWaiting(data)
  // "Needs you today" fix requests are the exporter's; an accountant's client view leaves them out.
  const needs = needsToday(clientView ? { ...data, review: { state: 'ready', data: { items: [], review: { signoffs: [], comments: [] } } } } : data)

  const retryNeeds = () => { for (const source of needs.failed) data.reload(source) }
  const act = (action: NeedsAction) => {
    if ('shipmentId' in action) onOpenShipment(action.shipmentId)
    else context.onNavigate(action.view)
  }
  const [showClosed, setShowClosed] = useState(false)
  const stageRows = data.shipments.state === 'ready'
    ? pipelineRows(
      data.shipments.data.rows, data.invoices, data.brc,
      data.invoices.state === 'ready' && data.brc.state === 'ready'
        ? homeBuyerLines(data.shipments.data.rows, data.invoices.data, data.brc.data)
        : [],
      showClosed,
    )
    : []
  const [skippedNow, setSkippedNow] = useState<string | null>(null)

  // An unloaded or failed list is never "no shipping bills".
  const noBills = data.shipments.state === 'ready' && !data.shipments.data.rows.some((r) => r.shipping_bill_no)
  const firstRun = !clientView && noBills && skippedNow !== skipKey(companyId) && !wasSkipped(companyId)

  const skip = () => {
    try { sessionStorage.setItem(skipKey(companyId), '1') } catch { /* storage unavailable: hidden for this mount */ }
    setSkippedNow(skipKey(companyId))
  }

  const retryBuyer = () => {
    for (const source of ['shipments', 'invoices', 'brc'] as const) {
      if (data[source].state === 'failed') data.reload(source)
    }
  }

  return (
    <PageShell>
      <div className="ds-home-page">
        <PageHeader title={PAGE_TITLES.dashboard} subtitle="What needs you today, and the money waiting." />
        <MoneyWaiting
          figures={figures}
          onRetry={data.reload}
          onRetryBuyer={retryBuyer}
          rodtepEstimate={rodtepEstimate}
          rodtepEstimateNote={rodtepEstimateNote}
          notShared={notShared}
        />
        {notShared && <Banner kind="info" text={`IGST claims, BRC records and licences are not included below. ${notShared}`} />}
        {firstRun && <FirstRun onImport={() => context.onNavigate('rodtep')} onSkip={skip} />}
        <NeedsToday {...needs} onRetry={retryNeeds} onAction={act} />
        <ShipmentsByStage
          state={data.shipments.state}
          rows={stageRows}
          showClosed={showClosed}
          onToggleClosed={() => setShowClosed((v) => !v)}
          total={data.shipments.state === 'ready' ? data.shipments.data.rows.length : 0}
          incomplete={data.invoices.state === 'failed' || data.brc.state === 'failed'}
          onRetry={() => {
            for (const source of ['shipments', 'invoices', 'brc'] as const) {
              if (data[source].state === 'failed') data.reload(source)
            }
          }}
          onAction={act}
          onOpenList={() => context.onNavigate('shipments')}
        />
        <section aria-labelledby="home-context">
          <h2 id="home-context" style={{ fontSize: ds.fontSize.heading, margin: `0 0 ${ds.spacing.sm}` }}>Compliance context</h2>
          {notShared ? <p style={{ margin: 0, color: ds.colors.textMuted }}>{notShared}</p> : <ComplianceContext {...context} />}
        </section>
      </div>
    </PageShell>
  )
}
