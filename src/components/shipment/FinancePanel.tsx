// ============================================================================
// FinancePanel (Phase 4, plan 04-06, SHIP-03, D-12)
//
// Pre-shipment and post-shipment credit as two informational rows, each with
// the compliance status beside it. It shows no money, no application flow and
// no lock: it makes no plan check, and it renders the same two rows whatever
// the gate says (never hidden behind Checks). "Go to finance documents" only
// scrolls to the existing finance tools inside the stages.
// Zero-token: status colours come from Badge only.
// ============================================================================

import type { ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import type { Tone } from '@/components/ds/status-tone'
import type { GateStatus, Shipment } from '@/types'

export type FinanceStage = 'order' | 'realisation'

export interface FinancePanelProps {
  shipment: Pick<Shipment, 'gateStatus' | 'shippingBillNo'>
  onGoTo: (stage: FinanceStage) => void
}

/** The compliance word and tone for the stored gate; a missing or pending gate is "not run yet". */
// A small pure helper that the tests and the page read; the plan names it as this file's export.
// eslint-disable-next-line react-refresh/only-export-components
export function financeStatus(gateStatus: GateStatus | undefined | null): { text: string; tone: Tone } {
  if (gateStatus === 'approved') return { text: 'Compliance: Gate approved', tone: 'success' }
  if (gateStatus === 'blocked') return { text: 'Compliance: Gate blocked', tone: 'danger' }
  return { text: 'Compliance: Checks not run yet', tone: 'neutral' }
}

function Row({
  id, name, availability, status, onGo,
}: { id: string; name: string; availability: ReactNode; status: { text: string; tone: Tone }; onGo: () => void }) {
  return (
    <div
      data-finance={id}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: ds.spacing.xs,
        padding: `${ds.spacing.sm} ${ds.spacing.md}`, background: ds.colors.surface,
      }}
    >
      <span style={{ fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>{name}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${ds.spacing.xs} ${ds.spacing.sm}` }}>
        <span style={{ color: ds.colors.text }}>{availability}</span>
        <Badge variant={status.tone} wrap>{status.text}</Badge>
      </div>
      <Button variant="ghost" size="sm" onClick={onGo}>Go to finance documents</Button>
    </div>
  )
}

export function FinancePanel({ shipment, onGoTo }: FinancePanelProps) {
  const status = financeStatus(shipment.gateStatus)
  return (
    <section aria-labelledby="finance-heading" style={{ color: ds.colors.text }}>
      <h2
        id="finance-heading"
        style={{ margin: `0 0 ${ds.spacing.sm}`, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}
      >
        Finance
      </h2>
      <div
        style={{
          display: 'grid', gap: '1px', background: ds.colors.divider,
          border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, overflow: 'hidden',
        }}
      >
        <Row
          id="pre" name="Pre-shipment credit" availability="Available from Order" status={status}
          onGo={() => onGoTo('order')}
        />
        <Row
          id="post" name="Post-shipment credit"
          availability={shipment.shippingBillNo ? 'Available' : 'Available after Customs'} status={status}
          onGo={() => onGoTo('realisation')}
        />
      </div>
    </section>
  )
}
