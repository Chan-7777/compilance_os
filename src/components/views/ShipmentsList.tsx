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
import { DateText, Num } from '@/components/ds/Num'
import type { Tone } from '@/components/ds/status-tone'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { isCBAMScope, getCBAMSector } from '@/data/cbam-hs-codes'
import { calculateRiskScore } from '@/utils/risk-scoring'
import type { CompanyProfile, CountryCode, Shipment } from '@/types'

// One risk number everywhere (FIX-16): the destination risk the Gate and the deal pack
// compute for this product and market. The stored shipments.risk_score is never shown.
export const RISK_TITLE = 'Risk of this product and destination market, not a rating of your own compliance'

export interface BadgeSpec {
  label: string
  tone: Tone
}

/** 'in_progress' -> 'In progress': underscores to spaces, first letter upper case. */
export function shipmentStatusLabel(status: string): string {
  const words = status.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function shipmentStatusTone(status: string): Tone {
  switch (status) {
    case 'delivered':
      return 'success'
    case 'preparing':
      return 'warning'
    default:
      return 'neutral'
  }
}

/** The gate badge, only when a gate status is set. */
export function gateBadge(gateStatus: string | undefined): BadgeSpec | null {
  if (!gateStatus) return null
  if (gateStatus === 'approved') return { label: 'Gate approved', tone: 'success' }
  if (gateStatus === 'blocked') return { label: 'Gate blocked', tone: 'danger' }
  return { label: 'Gate pending', tone: 'warning' }
}

/** The sanctions badge, only for a flag or a block; clear and unset show nothing. */
export function sanctionsBadge(risk: string | undefined): BadgeSpec | null {
  if (risk === 'block') return { label: 'Sanctions block', tone: 'danger' }
  if (risk === 'flag') return { label: 'Sanctions flag', tone: 'warning' }
  return null
}

/** High from 60, Medium from 30, Low below that; a missing or zero score has no band. */
export function riskBand(score: number | undefined): BadgeSpec | null {
  if (!score || score <= 0) return null
  if (score >= 60) return { label: 'High', tone: 'danger' }
  if (score >= 30) return { label: 'Medium', tone: 'warning' }
  return { label: 'Low', tone: 'success' }
}

/** The id the opener names in aria-controls and the opened detail carries. */
export const shipmentDetailId = (id: string): string => `shipment-detail-${id}`

/** Product label, destination and risk as the row and the opened summary both print them. */
export function describeShipment(shipment: Shipment, companyProfile: CompanyProfile) {
  const country = REGULATORY_DB[shipment.country as CountryCode]
  const product = PRODUCT_CATEGORIES.find(p => p.id === shipment.product)
  return {
    country,
    countryName: country?.name || shipment.country,
    product,
    productLabel: product?.label || shipment.product,
    risk: calculateRiskScore(shipment.product, shipment.country, companyProfile).score,
  }
}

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
