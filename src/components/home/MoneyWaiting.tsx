// Money waiting (Phase 5, plan 05-01, HOME-02). Each figure with its source,
// each currency on its own. Zero-token: neutral colours only.
import type { ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Money } from '@/components/ds/Num'
import { Figure } from '@/components/shipment/Figure'
import { ready, type Loadable } from '@/components/shipment/loadable'
import { formatMoneyCompact } from '@/lib/money'
import { NOT_COVERED_NOTE } from '@/lib/rodtep-claims'
import { plural } from '@/lib/plural'
import type { RodtepEstimate } from '@/components/views/Dashboard'
import type { MoneyWaitingFigures } from './home-money'
import type { HomeSource } from './home-data'

interface Props {
  /** Shown in place of the IGST and buyer figures when the link does not cover them. */
  notShared?: string | null
  figures: MoneyWaitingFigures
  onRetry: (source: HomeSource) => void
  /** The sources behind the buyer figure that failed. */
  onRetryBuyer: () => void
  rodtepEstimate?: RodtepEstimate | null
  rodtepEstimateNote?: string | null
}

const caption = { fontSize: ds.fontSize.caption, color: ds.colors.textMuted }

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ds-stats__cell">
      <div style={{ ...caption, fontWeight: ds.fontWeight.strong, marginBottom: ds.spacing.xs }}>{label}</div>
      {children}
    </div>
  )
}

function Big({ children }: { children: ReactNode }) {
  return <div data-part="value" style={{ fontSize: ds.fontSize.display, fontWeight: ds.fontWeight.strong }}>{children}</div>
}

function amountOf<T>(l: Loadable<T>, f: (data: T) => number | null): Loadable<number | null> {
  return l.state === 'ready' ? ready(f(l.data)) : l
}

const inrCompact = (n: number) => formatMoneyCompact(n, 'INR', { maximumFractionDigits: 0 })

export function MoneyWaiting({ figures, onRetry, onRetryBuyer, rodtepEstimate, rodtepEstimateNote, notShared = null }: Props) {
  const { rodtep, igst, buyer } = figures
  const bills = rodtep.state === 'ready' && rodtep.data.kind === 'bills' ? rodtep.data : null
  const totals = buyer.state === 'ready' ? buyer.data.totals : []

  return (
    <section aria-labelledby="home-money" style={{ marginBottom: ds.spacing.lg }}>
      <h2 id="home-money" style={{ fontSize: ds.fontSize.heading, margin: `0 0 ${ds.spacing.sm}` }}>Money waiting</h2>
      <div className="ds-stats">
        <Cell label="RoDTEP unclaimed">
          <Big>
            <Figure
              value={amountOf(rodtep, (d) => (d.kind === 'bills' ? d.totalInr : null))}
              currency="INR"
              onRetry={() => onRetry('shipments')}
            />
          </Big>
          {bills && <div style={caption}>{`Source: ${plural(bills.count, 'shipping bill')}`}</div>}
          {bills && bills.notCoveredCount > 0 && (
            <div style={caption}>{`${bills.notCoveredCount} not covered: ${NOT_COVERED_NOTE}`}</div>
          )}
          {rodtepEstimate ? (
            <div style={{ ...caption, marginTop: ds.spacing.sm }}>
              {`Indicative: ${inrCompact(rodtepEstimate.amountInr)} if your whole turnover band midpoint (${inrCompact(rodtepEstimate.turnoverMidpointInr)}) were exports at ${rodtepEstimate.ratePct}% RoDTEP for HS ${rodtepEstimate.hsCode}${rodtepEstimate.hsFromCategory ? ' (HS from your product category)' : ''}`}
            </div>
          ) : rodtepEstimateNote ? (
            <div style={{ ...caption, marginTop: ds.spacing.sm }}>{rodtepEstimateNote}</div>
          ) : null}
        </Cell>

        {notShared ? (
          <>
            <Cell label="IGST refund pending"><div style={caption}>{notShared}</div></Cell>
            <Cell label="Buyer payments invoiced"><div style={caption}>{notShared}</div></Cell>
          </>
        ) : (
          <>
            <Cell label="IGST refund pending">
              <Big>
                <Figure value={amountOf(igst, (d) => d.pendingInr)} currency="INR" onRetry={() => onRetry('igst')} />
              </Big>
              {igst.state === 'ready' && igst.data.pendingInr !== null && (
                <div style={caption}>{`Source: ${plural(igst.data.count, 'claim')}`}</div>
              )}
            </Cell>

            {totals.length === 0 ? (
              <Cell label="Buyer payments invoiced">
                <Big>
                  <Figure value={amountOf(buyer, () => null)} currency={null} onRetry={onRetryBuyer} />
                </Big>
              </Cell>
            ) : (
              totals.map((t, i) => (
                <Cell key={t.currency} label="Buyer payments invoiced">
                  <Big><Money amount={t.total} currency={t.currency} /></Big>
                  <div style={caption}>
                    {`Source: ${plural(t.count, 'invoice')}`}
                    {i === totals.length - 1 ? '. Currencies are never added together.' : ''}
                  </div>
                </Cell>
              ))
            )}
          </>
        )}
      </div>
    </section>
  )
}
