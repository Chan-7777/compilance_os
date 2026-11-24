// ============================================================================
// Shipments list (Release B-3.3, plan 02.4-04, D-24 / D-26)
//
// The list of shipments as a ds DataTable (a table above 640px, one card per
// shipment at 640px and under) with the shipment name as the opener of its detail.
// The detail under it is built by the caller (the D-26 panels stay in Shipments.tsx
// as they are). Nothing here uses a legacy theme token: ds tokens only.
// ============================================================================

import type { ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import { CountryChip } from '@/components/ds/Chip'
import { DataTable } from '@/components/ds/DataTable'
import type { CardSpec, DataColumn } from '@/components/ds/DataTable'
import { DsIcon } from '@/components/ds/icons'
import { DateText, Money, Num } from '@/components/ds/Num'
import { isCBAMScope, getCBAMSector } from '@/data/cbam-hs-codes'
import {
  RISK_TITLE, describeShipment, gateBadge, riskBand, sanctionsBadge,
  shipmentDetailId, shipmentStatusLabel, shipmentStatusTone,
} from './ShipmentsList.helpers'
import { useMobile } from '@/hooks/useMobile'
import type { CompanyProfile, Shipment } from '@/types'

const badgeRowStyle = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: ds.spacing.xs,
  alignItems: 'center',
} as const

function StatusBadge({ shipment }: { shipment: Shipment }) {
  return (
    <Badge variant={shipmentStatusTone(shipment.status)}>{shipmentStatusLabel(shipment.status)}</Badge>
  )
}

// A function, not a component: null must reach DataTable so it prints the no-value dash.
function checksCell(shipment: Shipment): ReactNode {
  const gate = gateBadge(shipment.gateStatus)
  const sanctions = sanctionsBadge(shipment.sanctionsRisk)
  const sector = shipment.hsCode && isCBAMScope(shipment.hsCode, shipment.country)
    ? getCBAMSector(shipment.hsCode)
    : null
  if (!gate && !sanctions && !sector) return null
  return (
    <div style={badgeRowStyle}>
      {gate && <Badge variant={gate.tone}>{gate.label}</Badge>}
      {sanctions && <Badge variant={sanctions.tone}>{sanctions.label}</Badge>}
      {sector && <Badge variant="neutral">{`CBAM: ${sector}`}</Badge>}
    </div>
  )
}

function RiskCell({ shipment, companyProfile }: { shipment: Shipment; companyProfile: CompanyProfile }): ReactNode {
  const { risk } = describeShipment(shipment, companyProfile)
  const band = riskBand(risk)
  return (
    <span style={{ ...badgeRowStyle, justifyContent: 'flex-end' }}>
      <Num title={RISK_TITLE}>{risk}</Num>
      {band && <Badge variant={band.tone}>{band.label}</Badge>}
    </span>
  )
}

function DestinationCell({ shipment, companyProfile }: { shipment: Shipment; companyProfile: CompanyProfile }) {
  const { countryName } = describeShipment(shipment, companyProfile)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.sm }}>
      <CountryChip code={shipment.country} name={countryName} />
      <span style={{ overflowWrap: 'anywhere' }}>{countryName}</span>
    </span>
  )
}

interface OpenerProps {
  shipment: Shipment
  open: boolean
  onToggle: (id: string) => void
  /** Phone card title: one line, cut with an ellipsis (the full name is in the card's title text). */
  truncate?: boolean
}

// A real button: Enter and Space work and focus stays on it. It does what the whole
// row did before: toggles the open shipment and tells the caller which one.
function Opener({ shipment, open, onToggle, truncate = false }: OpenerProps) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-expanded={open}
      aria-controls={shipmentDetailId(shipment.id)}
      rightIcon={<DsIcon icon={open ? ChevronUp : ChevronDown} size={16} />}
      onClick={() => onToggle(shipment.id)}
      style={{
        whiteSpace: 'normal',
        textAlign: 'left',
        overflowWrap: 'anywhere',
        padding: `${ds.spacing.xs} ${ds.spacing.sm}`,
        maxWidth: '100%',
        ...(truncate ? { minWidth: 0 } : null),
      }}
    >
      {truncate ? (
        <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {shipment.name}
        </span>
      ) : (
        shipment.name
      )}
    </Button>
  )
}

export interface ShipmentsListProps {
  /** Already in display order (sortShipmentsForList). */
  shipments: Shipment[]
  companyProfile: CompanyProfile
  expandedId: string | null
  onToggle: (id: string) => void
  /** The detail of the open shipment; sits under its row (table) or its card (phone). */
  renderDetail: (shipment: Shipment) => ReactNode
}

export function ShipmentsList({ shipments, companyProfile, expandedId, onToggle, renderDetail }: ShipmentsListProps) {
  const columns: DataColumn<Shipment>[] = [
    {
      key: 'shipment',
      header: 'Shipment',
      minWidth: '200px',
      render: s => (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: ds.spacing.xs }}>
          <Opener shipment={s} open={expandedId === s.id} onToggle={onToggle} />
          <span style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.regular, color: ds.colors.textMuted, paddingLeft: ds.spacing.sm }}>
            {describeShipment(s, companyProfile).productLabel}
          </span>
        </div>
      ),
    },
    { key: 'destination', header: 'Destination', render: s => <DestinationCell shipment={s} companyProfile={companyProfile} /> },
    { key: 'date', header: 'Date', nowrap: true, render: s => <DateText value={s.date} /> },
    { key: 'status', header: 'Status', nowrap: true, render: s => <StatusBadge shipment={s} /> },
    { key: 'checks', header: 'Checks', minWidth: '160px', render: checksCell },
    { key: 'risk', header: 'Destination risk', align: 'right', render: s => <RiskCell shipment={s} companyProfile={companyProfile} /> },
  ]

  const card: CardSpec<Shipment> = {
    title: s => <Opener shipment={s} open={expandedId === s.id} onToggle={onToggle} truncate />,
    titleText: s => s.name,
    status: s => <StatusBadge shipment={s} />,
    lines: [
      { label: 'Product', render: s => describeShipment(s, companyProfile).productLabel },
      { label: 'Destination', render: s => <DestinationCell shipment={s} companyProfile={companyProfile} /> },
      { label: 'Date', render: s => <DateText value={s.date} /> },
      { label: 'Destination risk', render: s => <RiskCell shipment={s} companyProfile={companyProfile} /> },
      { label: 'Checks', render: checksCell },
    ],
  }

  return (
    <DataTable
      label="Shipments"
      columns={columns}
      rows={shipments}
      rowKey={s => s.id}
      card={card}
      expandedKey={expandedId}
      renderExpanded={renderDetail}
    />
  )
}

const summaryLabelStyle = {
  fontSize: ds.fontSize.caption,
  fontWeight: ds.fontWeight.strong,
  color: ds.colors.textMuted,
  marginBottom: ds.spacing.xs,
} as const

function SummaryItem({ label, title, children }: { label: string; title?: string; children: ReactNode }) {
  return (
    <div>
      <div style={summaryLabelStyle} title={title}>{label}</div>
      <div style={{ fontSize: ds.fontSize.body }}>{children}</div>
    </div>
  )
}

interface ShipmentDetailProps {
  shipment: Shipment
  companyProfile: CompanyProfile
  /** The D-26 panels, below the summary, exactly as they were. */
  children?: ReactNode
}

/** The opened shipment: a white section with a 1px divider border, the summary grid, then the panels. */
export function ShipmentDetail({ shipment, companyProfile, children }: ShipmentDetailProps) {
  const phone = useMobile(641)
  const { country, product, productLabel, countryName, risk } = describeShipment(shipment, companyProfile)
  return (
    <section
      id={shipmentDetailId(shipment.id)}
      style={{
        backgroundColor: ds.colors.surface,
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
        padding: phone ? ds.spacing.md : ds.spacing.lg,
      }}
    >
      <div
        data-summary-grid=""
        style={{
          display: 'grid',
          gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'repeat(3, minmax(0, 1fr))',
          gap: ds.spacing.md,
          marginBottom: ds.spacing.md,
        }}
      >
        <SummaryItem label="Product">{productLabel}</SummaryItem>
        <SummaryItem label="Destination">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.sm }}>
            <CountryChip code={shipment.country} name={country?.name} />
            <span style={{ overflowWrap: 'anywhere' }}>{countryName}</span>
          </span>
        </SummaryItem>
        <SummaryItem label="Ship date"><DateText value={shipment.date} /></SummaryItem>
        <SummaryItem label="Status"><StatusBadge shipment={shipment} /></SummaryItem>
        <SummaryItem label="Destination risk" title={RISK_TITLE}>
          <Num title={RISK_TITLE}>{`${risk}/100`}</Num>
        </SummaryItem>
        <SummaryItem label="HS code">
          <span className="ds-id">{shipment.hsCode || product?.hsPrefix?.join(', ') || 'N/A'}</span>
        </SummaryItem>
        {shipment.shipmentValue ? (
          <SummaryItem label="Shipment value">
            <Money amount={shipment.shipmentValue} currency={shipment.valueCurrency} />
          </SummaryItem>
        ) : null}
      </div>
      {children}
    </section>
  )
}
