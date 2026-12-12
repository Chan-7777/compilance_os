// ============================================================================
// GSP statement on origin on ds fields. Presentational: the owner
// (EUDocumentDrafting) holds the state, the gate and the generator.
// ============================================================================

import { useId, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/ds/Badge'
import { Banner, type BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DateInput } from '@/components/ds/DateInput'
import { TextField, SelectField } from '@/components/ds/Field'
import type { GSPStatementData } from '@/lib/eu-documents'
import type { EuGspResult } from '@/lib/gsp'
import { currencyOptions } from './EUCompliance.helpers'
import { GspStatusNote, AckTick } from './EUGspParts'
import { EUSection } from './EUSection'

export type GspValues = Omit<GSPStatementData, 'exporterName' | 'exporterIEC'>

export interface SectionGate {
  blocked: boolean
  reason: string | null
  needsAck: boolean
}

const DESCRIPTION =
  'EU GSP is suspended for India in 12 product sections from 1 Jan 2026 (Reg (EU) 2025/1909), including steel, machinery, chemicals and textiles. For other products, the exporter statement claims the GSP rate. From 1 Jan 2027 a new EU GSP regulation applies; India’s status under it is unconfirmed.'

export function EUGspSection({
  values,
  onChange,
  status,
  gate,
  acknowledged,
  onAcknowledge,
  loading,
  onGenerate,
  message,
  dateId,
  dateError,
  onDateValidity,
  savingText,
  shipmentsPanel,
}: {
  values: GspValues
  onChange: (patch: Partial<GspValues>) => void
  status: EuGspResult
  gate: SectionGate
  acknowledged: boolean
  onAcknowledge: (on: boolean) => void
  loading: boolean
  onGenerate: () => void
  message: BannerMessage | null
  dateId: string
  dateError?: string
  onDateValidity: (hasUnparsedText: boolean) => void
  savingText: string
  shipmentsPanel: ReactNode
}) {
  const uid = useId()
  const id = (k: string) => `${uid}-${k}`
  const wide = !useMobile(1024)
  const cols = { display: 'grid', gridTemplateColumns: wide ? '1fr 1fr' : '1fr', gap: ds.spacing.md } as const
  const suspended = status.status === 'suspended' || status.status === 'not-covered'

  return (
    <EUSection
      title="GSP statement on origin"
      badge={
        <Badge variant={suspended ? 'danger' : 'warning'}>
          {suspended ? 'GSP suspended for this HS' : 'Check GSP status'}
        </Badge>
      }
      description={DESCRIPTION}
    >
      {shipmentsPanel}
      <div style={cols}>
        <TextField id={id('buyer')} label="Buyer name" value={values.buyerName} placeholder="e.g. ABC GmbH"
          onChange={e => onChange({ buyerName: e.target.value })} />
        <TextField id={id('country')} label="Buyer country" value={values.buyerCountry}
          onChange={e => onChange({ buyerCountry: e.target.value })} />
        <TextField id={id('product')} label="Product description" value={values.productDescription}
          onChange={e => onChange({ productDescription: e.target.value })} />
        <TextField id={id('hs')} label="HS code" value={values.hsCode} placeholder="e.g. 6109.10"
          onChange={e => onChange({ hsCode: e.target.value })} />
        <TextField id={id('invoice')} label="Invoice number" value={values.invoiceNumber} placeholder="e.g. INV-2024-001"
          onChange={e => onChange({ invoiceNumber: e.target.value })} />
        <DateInput id={dateId} label="Invoice date" value={values.invoiceDate}
          onChange={iso => onChange({ invoiceDate: iso })} error={dateError} onValidityChange={onDateValidity} />
        <TextField id={id('value')} label="Shipment value" type="number" min={0} data-testid="gsp-shipment-value"
          value={values.shipmentValue || ''} placeholder="e.g. 500000"
          onChange={e => onChange({ shipmentValue: Number(e.target.value) })} />
        <SelectField id={id('currency')} label="Currency" data-testid="gsp-currency" value={values.currency}
          onChange={e => onChange({ currency: e.target.value })}>
          {currencyOptions(values.currency).map(c => <option key={c} value={c}>{c}</option>)}
        </SelectField>
        <TextField id={id('qty')} label="Quantity" value={values.quantity} placeholder="e.g. 500"
          onChange={e => onChange({ quantity: e.target.value })} />
        <TextField id={id('unit')} label="Unit" value={values.unit} placeholder="e.g. pcs / kg"
          onChange={e => onChange({ unit: e.target.value })} />
      </div>

      <p
        data-testid="gsp-duty-saving"
        style={{ margin: `${ds.spacing.md} 0`, fontSize: ds.fontSize.body, color: ds.colors.textMuted }}
      >
        {savingText}
      </p>
      <GspStatusNote result={status} />
      {gate.needsAck ? <AckTick checked={acknowledged} onChange={onAcknowledge} /> : null}

      <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.md, flexWrap: 'wrap' }}>
        <Button variant="primary" onClick={onGenerate} disabled={gate.blocked} loading={loading}>
          {loading ? 'Generating…' : 'Generate GSP statement'}
        </Button>
        {gate.reason ? (
          <p data-testid="gsp-block-reason" style={{ margin: 0, fontSize: ds.fontSize.body, color: ds.colors.status.breach.text }}>
            {gate.reason}
          </p>
        ) : null}
      </div>
      {message ? <div style={{ marginTop: ds.spacing.sm }}><Banner kind={message.kind} text={message.text} /></div> : null}
    </EUSection>
  )
}
