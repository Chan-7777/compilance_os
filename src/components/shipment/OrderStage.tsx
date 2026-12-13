// ============================================================================
// Order stage body (Phase 4, plan 04-07, SHIP-02, D-05)
//
// The shipment's details grid, then two tools as panels: Landed cost (in the
// shipment's own currency, never an assumed one) and the LC template (filled
// from the shipment). The handlers live in Shipments.tsx and reach this file
// through ShipmentTools; nothing here computes or changes a figure.
// Zero-token: ds tokens, DsIcon, Num and Money only.
// ============================================================================

import type { ReactNode } from 'react'
import { Calculator, Download, ShieldCheck } from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { CountryChip } from '@/components/ds/Chip'
import { DsIcon } from '@/components/ds/icons'
import { DateText, Money, Num } from '@/components/ds/Num'
import {
  RISK_TITLE, describeShipment, shipmentStatusLabel, shipmentStatusTone,
} from '@/components/views/ShipmentsList.helpers'
import { useMobile } from '@/hooks/useMobile'
import { NO_VALUE } from '@/lib/glyphs'
import { formatMoney } from '@/lib/money'
import { useShipmentPageContext } from './page-context'
import { ShipmentBuyer } from './ShipmentBuyer'
import { ToolPanel } from './ToolPanel'
import type { ShipmentTools } from './tools'
import type { CompanyProfile, LandedCostResult, Shipment } from '@/types'

export interface OrderStageProps {
  shipment: Shipment
  companyProfile: CompanyProfile
  /** Absent where the page is shown without its tools: then only the details show. */
  tools?: ShipmentTools
  toolOpen: (id: string) => boolean
  onToggleTool: (id: string, open: boolean) => void
}

const labelStyle = {
  fontSize: ds.fontSize.caption,
  fontWeight: ds.fontWeight.strong,
  color: ds.colors.textMuted,
  marginBottom: ds.spacing.xs,
} as const

function Item({ label, title, children }: { label: string; title?: string; children: ReactNode }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={labelStyle} title={title}>{label}</div>
      <div style={{ overflowWrap: 'anywhere' }}>{children}</div>
    </div>
  )
}

function Details({ shipment, companyProfile }: { shipment: Shipment; companyProfile: CompanyProfile }) {
  const phone = useMobile(641)
  const { country, product, productLabel, countryName, risk } = describeShipment(shipment, companyProfile)
  const lineCodes = shipment.lineHsCodes ?? []
  const buyer = (shipment.buyerName || shipment.buyer || '').trim()
  const hsFallback = shipment.hsCode || product?.hsPrefix?.join(', ') || ''
  return (
    <div
      data-summary-grid=""
      style={{
        display: 'grid',
        gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'repeat(3, minmax(0, 1fr))',
        gap: ds.spacing.md,
        marginBottom: ds.spacing.md,
      }}
    >
      <Item label="Product">{productLabel}</Item>
      <Item label="Destination">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.sm }}>
          <CountryChip code={shipment.country} name={country?.name} />
          <span>{countryName}</span>
        </span>
      </Item>
      <Item label="Ship date"><DateText value={shipment.date} /></Item>
      <Item label="Status">
        <Badge variant={shipmentStatusTone(shipment.status)}>{shipmentStatusLabel(shipment.status)}</Badge>
      </Item>
      <Item label="Destination risk" title={RISK_TITLE}>
        <Num title={RISK_TITLE}>{`${risk}/100`}</Num>
      </Item>
      <Item label="HS code">
        {lineCodes.length > 1 ? (
          <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: `${ds.spacing.xs} ${ds.spacing.sm}` }}>
            {lineCodes.map((code) => <span key={code} className="ds-id">{code}</span>)}
          </span>
        ) : hsFallback ? (
          <span className="ds-id">{hsFallback}</span>
        ) : NO_VALUE}
      </Item>
      <Item label="Shipment value"><Money amount={shipment.shipmentValue} currency={shipment.valueCurrency} /></Item>
      <Item label="Buyer">{buyer || NO_VALUE}</Item>
      <Item label="Quantity">
        {shipment.quantity !== undefined && shipment.quantity !== null ? <Num>{shipment.quantity}</Num> : NO_VALUE}
      </Item>
      <Item label="Transport mode">
        {shipment.transportMode?.trim() ? shipmentStatusLabel(shipment.transportMode.trim()) : NO_VALUE}
      </Item>
    </div>
  )
}

function Row({ label, amount, background, strong = false }: { label: string; amount: string; background: string; strong?: boolean }) {
  return (
    <div
      style={{
        display: 'flex', justifyContent: 'space-between', gap: ds.spacing.md, padding: ds.spacing.sm,
        background, borderRadius: ds.radius.base, fontWeight: strong ? ds.fontWeight.strong : ds.fontWeight.regular,
      }}
    >
      <span style={{ overflowWrap: 'anywhere' }}>{label}</span>
      <Num>{amount}</Num>
    </div>
  )
}

function LandedCostBody({ shipment, lc, tools }: { shipment: Shipment; lc: LandedCostResult | undefined; tools: ShipmentTools['landedCost'] }) {
  const currency = shipment.valueCurrency?.trim()
  const complete = !!shipment.hsCode && !!shipment.shipmentValue
  // Printed in the currency the function returned for these figures.
  const fmt = (n: number) => formatMoney(n, lc?.currency, { maximumFractionDigits: 0 })
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
      <div>
        <Button
          variant="secondary"
          leftIcon={<DsIcon icon={Calculator} />}
          onClick={tools.calculate}
          disabled={tools.loading || !currency || !complete}
        >
          {tools.loading ? 'Calculating…' : 'Calculate landed cost'}
        </Button>
      </div>
      {!complete && (
        <span style={{ color: ds.colors.textMuted }}>Add an HS code and a shipment value to calculate landed cost.</span>
      )}
      {complete && !currency && (
        <span style={{ color: ds.colors.textMuted }}>Set the shipment's currency to calculate landed cost.</span>
      )}
      {tools.failed && (
        <Banner kind="error" text="Landed cost is unavailable right now." onRetry={tools.calculate} retryLabel="Retry landed cost" />
      )}
      {lc && (
        <div style={{ display: 'grid', gap: ds.spacing.sm }}>
          <Row
            label="Product value"
            amount={formatMoney(shipment.shipmentValue ?? 0, shipment.valueCurrency, { maximumFractionDigits: 0 })}
            background={ds.colors.surfaceMuted}
          />
          {lc.duties.map((d, i) => (
            <Row key={`d-${i}`} label={d.description} amount={fmt(d.amount)} background={ds.colors.status.needs.banner} />
          ))}
          {lc.taxes.map((t, i) => (
            <Row key={`t-${i}`} label={t.description} amount={fmt(t.amount)} background={ds.colors.status.info.bg} />
          ))}
          {lc.fees.map((f, i) => (
            <Row key={`f-${i}`} label={f.description} amount={fmt(f.amount)} background={ds.colors.surfaceMuted} />
          ))}
          <Row label="Total landed cost" amount={fmt(lc.grand_total)} background={ds.colors.status.done.banner} strong />
          <div
            style={{
              display: 'flex', alignItems: 'flex-start', gap: ds.spacing.sm, padding: ds.spacing.sm,
              border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, color: ds.colors.textMuted,
            }}
          >
            <DsIcon icon={ShieldCheck} />
            <div>
              <strong style={{ display: 'block', color: ds.colors.text }}>Powered by Zonos</strong>
              <span style={{ fontSize: ds.fontSize.caption }}>
                Duty and tax estimates based on Zonos classification data. Verify final amounts with your freight forwarder before invoicing.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function landedCostLine(shipment: Shipment, tools: ShipmentTools['landedCost']): string {
  if (tools.loading) return 'Calculating…'
  if (tools.failed) return 'Could not calculate.'
  if (tools.result) {
    return `Total ${formatMoney(tools.result.grand_total, tools.result.currency, { maximumFractionDigits: 0 })}`
  }
  return shipment.hsCode && shipment.shipmentValue ? 'Not calculated yet' : 'Needs an HS code and a shipment value'
}

function LcTemplateBody({ shipment, tools }: { shipment: Shipment; tools: ShipmentTools }) {
  const facts = tools.facts
  const buyerName = (shipment.buyerName || shipment.buyer || facts?.buyerName || '').trim()
  const invoiceRef = facts?.invoiceNumber ?? ''
  const invoiceValue = shipment.shipmentValue !== undefined && shipment.shipmentValue !== null ? String(shipment.shipmentValue) : ''
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: ds.spacing.md }}>
        <Item label="Applicant (buyer)">{buyerName || NO_VALUE}</Item>
        <Item label="LC amount"><Money amount={shipment.shipmentValue} currency={shipment.valueCurrency} /></Item>
        <Item label="Invoice reference">{invoiceRef ? <Num>{invoiceRef}</Num> : NO_VALUE}</Item>
      </div>
      <div>
        <Button
          variant="secondary"
          leftIcon={<DsIcon icon={Download} />}
          loading={tools.lcTemplate.downloading}
          onClick={() => tools.lcTemplate.download({ invoiceValue, buyerName, invoiceRef })}
        >
          Download LC template
        </Button>
      </div>
      <span style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
        The template opens in a new tab, ready to print. Submit it to your bank's trade finance desk. Fill any blank line by hand.
      </span>
    </div>
  )
}

export function OrderStage({ shipment, companyProfile, tools, toolOpen, onToggleTool }: OrderStageProps) {
  const { companyId } = useShipmentPageContext()
  return (
    <div>
      <Details shipment={shipment} companyProfile={companyProfile} />
      {companyId && <ShipmentBuyer shipmentId={shipment.id} companyId={companyId} />}
      {tools && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
          <ToolPanel
            id="landed-cost"
            name="landed cost"
            title="Landed cost"
            result={landedCostLine(shipment, tools.landedCost)}
            open={toolOpen('landed-cost')}
            onToggle={() => onToggleTool('landed-cost', !toolOpen('landed-cost'))}
          >
            <LandedCostBody shipment={shipment} lc={tools.landedCost.result} tools={tools.landedCost} />
          </ToolPanel>
          <ToolPanel
            id="lc-template"
            name="LC template"
            title="LC template"
            result="Filled from this shipment"
            open={toolOpen('lc-template')}
            onToggle={() => onToggleTool('lc-template', !toolOpen('lc-template'))}
          >
            <LcTemplateBody shipment={shipment} tools={tools} />
          </ToolPanel>
        </div>
      )}
    </div>
  )
}
