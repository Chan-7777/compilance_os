// "Shipments by stage" (Phase 5, plan 05-03, HOME-03). Zero-token.
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DataTable } from '@/components/ds/DataTable'
import { plural } from '@/lib/plural'
import type { NeedsAction } from './needs-today'
import type { PipelineRow } from './pipeline'

const FIRST = 10

interface Props {
  /** The shipments read itself. */
  state: 'loading' | 'failed' | 'ready'
  rows: PipelineRow[]
  /** Invoices or BRC records did not load: stages may be incomplete. */
  incomplete: boolean
  onRetry: () => void
  onAction: (action: NeedsAction) => void
  onOpenList: () => void
  /** `rows` then holds only the EDPMS-closed shipments (D-14). */
  showClosed: boolean
  onToggleClosed: () => void
  /** Every shipment, closed or not. */
  total: number
}

export function ShipmentsByStage({ state, rows, incomplete, onRetry, onAction, onOpenList, showClosed, onToggleClosed, total }: Props) {
  const muted = { color: ds.colors.textMuted }
  const action = (row: PipelineRow) => (
    <Button variant="ghost" size="sm" onClick={() => onAction(row.action)}>{row.action.label}</Button>
  )
  const stage = (row: PipelineRow) => row.stage ?? '–'

  return (
    <section aria-labelledby="home-stages" style={{ marginBottom: ds.spacing.lg }}>
      <h2 id="home-stages" style={{ fontSize: ds.fontSize.heading, margin: `0 0 ${ds.spacing.sm}` }}>Shipments by stage</h2>
      {state === 'loading' ? (
        <div style={muted}>–</div>
      ) : state === 'failed' ? (
        <Banner kind="error" text="Couldn't load your shipments." onRetry={onRetry} retryLabel="Retry loading" />
      ) : total === 0 ? (
        <div style={muted}>No shipments yet.</div>
      ) : (
        <>
          {incomplete && (
            <Banner
              kind="error"
              text="Couldn't load invoices or BRC records. Some stages may be missing."
              onRetry={onRetry}
              retryLabel="Retry loading"
            />
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm, marginBottom: ds.spacing.sm }}>
            <span style={muted}>{plural(rows.length, showClosed ? 'closed shipment' : 'shipment')}</span>
            <Button
              variant="secondary" size="sm" aria-pressed={showClosed} onClick={onToggleClosed}
              style={showClosed ? { borderColor: ds.colors.accent, background: ds.colors.surfaceMuted, fontWeight: ds.fontWeight.strong } : undefined}
            >
              Closed
            </Button>
          </div>
          {rows.length === 0 && <div style={muted}>{showClosed ? 'No closed shipments.' : 'No open shipments.'}</div>}
          {rows.length > 0 && <DataTable<PipelineRow>
            label="Shipments by stage"
            rows={rows.slice(0, FIRST)}
            rowKey={(r) => r.id}
            columns={[
              { key: 'name', header: 'Shipment', render: (r) => r.name, minWidth: '12rem' },
              { key: 'stage', header: 'Stage', render: stage, nowrap: true },
              { key: 'blocker', header: 'Blocker', render: (r) => r.blocker },
              { key: 'action', header: 'Next action', render: action, nowrap: true },
            ]}
            card={{
              title: (r) => r.name,
              titleText: (r) => r.name,
              status: stage,
              lines: [{ label: 'Blocker', render: (r) => r.blocker }],
              actions: action,
            }}
          />}
          {rows.length > FIRST && <Button variant="ghost" onClick={onOpenList}>Open Shipments</Button>}
        </>
      )}
    </section>
  )
}
