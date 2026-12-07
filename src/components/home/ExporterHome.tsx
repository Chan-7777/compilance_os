// The exporter home (Phase 5). Money waiting and the first run on top; today's
// Dashboard stays underneath until the later plans have replaced its sections.
import { useState } from 'react'
import { PageShell } from '@/components/ds/PageShell'
import { Dashboard, type DashboardProps } from '@/components/views/Dashboard'
import { moneyWaiting } from './home-money'
import { useHomeData } from './useHomeData'
import { MoneyWaiting } from './MoneyWaiting'
import { FirstRun } from './FirstRun'

interface Props extends DashboardProps {
  companyId: string | null
  onOpenShipment: (id: string) => void
}

const skipKey = (companyId: string | null) => `cos.home.first-run-skipped.${companyId ?? 'none'}`

function wasSkipped(companyId: string | null): boolean {
  try { return sessionStorage.getItem(skipKey(companyId)) === '1' } catch { return false }
}

export function ExporterHome({ companyId, onOpenShipment: _onOpenShipment, ...dashboard }: Props) {
  const data = useHomeData(companyId)
  const figures = moneyWaiting(data)
  const [skippedNow, setSkippedNow] = useState<string | null>(null)

  // An unloaded or failed list is never "no shipping bills".
  const noBills = data.shipments.state === 'ready' && !data.shipments.data.rows.some((r) => r.shipping_bill_no)
  const firstRun = noBills && skippedNow !== skipKey(companyId) && !wasSkipped(companyId)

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
        <MoneyWaiting
          figures={figures}
          onRetry={data.reload}
          onRetryBuyer={retryBuyer}
          rodtepEstimate={dashboard.rodtepEstimate}
          rodtepEstimateNote={dashboard.rodtepEstimateNote}
        />
        {firstRun && <FirstRun onImport={() => dashboard.onNavigate('rodtep')} onSkip={skip} />}
        {/* The indicative estimate moved up with the RoDTEP figure: shown once. */}
        <Dashboard {...dashboard} rodtepEstimate={null} rodtepEstimateNote={null} />
      </div>
    </PageShell>
  )
}
