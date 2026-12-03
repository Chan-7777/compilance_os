// ============================================================================
// EU GSP parts on the design system: the status note, the acknowledgement tick
// and the panel of the user's own EU shipments with their GSP status for India.
// ============================================================================

import { ds } from '@theme/ds'
import { ScreenHeading } from '@/components/ds/embedded'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DataTable, type DataColumn, type CardSpec } from '@/components/ds/DataTable'
import { euGspStatusForIndia, type EuGspResult } from '@/lib/gsp'
import { gspShipmentLabel, gspShipmentTone } from './EUCompliance.helpers'
import type { Shipment } from '@/types'

export function GspStatusNote({ result }: { result: EuGspResult }) {
  if (result.status === 'unknown-hs') return null
  const blocked = result.status === 'suspended' || result.status === 'not-covered'
  return (
    <div style={{ margin: `${ds.spacing.sm} 0` }}>
      <Banner kind={blocked ? 'error' : 'warn'} text={result.note} />
    </div>
  )
}

export function AckTick({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  const phone = useMobile(641)
  return (
    <label
      className="ds-tap"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: ds.spacing.sm,
        fontSize: ds.fontSize.body,
        color: ds.colors.text,
        margin: `0 0 ${ds.spacing.sm}`,
        cursor: 'pointer',
        minHeight: phone ? 44 : undefined,
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        style={{ accentColor: ds.colors.accent, width: 16, height: 16, flexShrink: 0 }}
      />
      I have read this note
    </label>
  )
}

interface Row {
  shipment: Shipment
  result: EuGspResult
}

const PANEL_LABEL = 'Your EU shipments: GSP status for India'

export function EuGspShipments({ shipments, today, onUse }: { shipments: Shipment[]; today: string; onUse: (s: Shipment) => void }) {
  const phone = useMobile(641)
  if (shipments.length === 0) return null
  const rows: Row[] = shipments.map(s => ({ shipment: s, result: euGspStatusForIndia(s.hsCode ?? '', today) }))

  const status = (r: Row) => (
    <span title={r.result.note}>
      <Badge variant={gspShipmentTone(r.result)}>{gspShipmentLabel(r.result)}</Badge>
    </span>
  )
  const action = (r: Row) => (
    <span style={{ display: 'inline-flex', minHeight: phone ? 44 : undefined }}>
      <Button variant="ghost" size="sm" aria-label={`Use this shipment: ${r.shipment.name}`} onClick={() => onUse(r.shipment)}>
        Use this shipment
      </Button>
    </span>
  )
  const name = (r: Row) => (
    <span style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
      <span style={{ overflowWrap: 'anywhere' }}>{r.shipment.name}</span>
      {r.shipment.hsCode ? (
        <span style={{ color: ds.colors.textMuted, fontSize: ds.fontSize.caption }}>{`HS ${r.shipment.hsCode}`}</span>
      ) : null}
    </span>
  )

  const columns: DataColumn<Row>[] = [
    { key: 'shipment', header: 'Shipment', render: name, minWidth: '200px' },
    { key: 'status', header: 'Status', render: status, minWidth: '160px' },
    { key: 'action', header: 'Action', render: action },
  ]
  const card: CardSpec<Row> = {
    title: name,
    titleText: r => r.shipment.name,
    status,
    lines: [],
    actions: action,
  }

  return (
    <div data-testid="eu-gsp-shipments" style={{ marginBottom: ds.spacing.md }}>
      <ScreenHeading level={3}
        style={{
          margin: `0 0 ${ds.spacing.sm}`,
          fontSize: ds.fontSize.body,
          fontWeight: ds.fontWeight.strong,
          color: ds.colors.text,
        }}
      >
        {PANEL_LABEL}
      </ScreenHeading>
      <DataTable label={PANEL_LABEL} columns={columns} rows={rows} rowKey={r => r.shipment.id} card={card} />
    </div>
  )
}
