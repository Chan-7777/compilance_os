// ============================================================================
// REX supplier's declaration on ds fields. Presentational, like EUGspSection.
// ============================================================================

import { useId } from 'react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { Banner, type BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DateInput } from '@/components/ds/DateInput'
import { TextField, SelectField } from '@/components/ds/Field'
import type { REXData } from '@/lib/eu-documents'
import type { EuGspResult } from '@/lib/gsp'
import { currencyOptions } from './EUCompliance.helpers'
import { GspStatusNote, AckTick } from './EUGspParts'
import { EUSection } from './EUSection'
import type { SectionGate } from './EUGspSection'

const DESCRIPTION =
  'Registered Exporter (REX) declaration for EU preferential tariff. Any exporter may make out a statement on origin for a consignment of originating products worth up to EUR 6,000; above that the exporter must be registered (Art 78(1), Reg (EU) 2015/2447). Not usable for a product in a GSP section suspended for India.'

export function EURexSection({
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
}: {
  values: REXData
  onChange: (patch: Partial<REXData>) => void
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
}) {
  const uid = useId()
  const id = (k: string) => `${uid}-${k}`
  const wide = !useMobile(1024)
  const cols = { display: 'grid', gridTemplateColumns: wide ? '1fr 1fr' : '1fr', gap: ds.spacing.md } as const

  return (
    <EUSection title="REX supplier's declaration" description={DESCRIPTION}>
      <div style={cols}>
        <TextField id={id('rex')} label="REX number" value={values.rexNumber} placeholder="e.g. IN/REX/12345"
          onChange={e => onChange({ rexNumber: e.target.value })} />
        <SelectField id={id('origin')} label="Origin criteria" value={values.originCriteria}
          onChange={e => onChange({ originCriteria: e.target.value as REXData['originCriteria'] })}>
          <option value="Wholly Obtained">Wholly Obtained</option>
          <option value="Sufficient Processing">Sufficient Processing</option>
          <option value="Specific Rule">Specific Rule</option>
        </SelectField>
        <TextField id={id('invoice')} label="Invoice number" value={values.invoiceNumber} placeholder="e.g. INV-2024-001"
          onChange={e => onChange({ invoiceNumber: e.target.value })} />
        <DateInput id={dateId} label="Invoice date" value={values.invoiceDate}
          onChange={iso => onChange({ invoiceDate: iso })} error={dateError} onValidityChange={onDateValidity} />
        <TextField id={id('product')} label="Product description" value={values.productDescription}
          onChange={e => onChange({ productDescription: e.target.value })} />
        <TextField id={id('hs')} label="HS code" value={values.hsCode} placeholder="e.g. 6109.10"
          onChange={e => onChange({ hsCode: e.target.value })} />
        <TextField id={id('value')} label="Shipment value" type="number" min={0} value={values.shipmentValue || ''}
          placeholder="0" onChange={e => onChange({ shipmentValue: Number(e.target.value) })} />
        <SelectField id={id('currency')} label="Currency" value={values.currency}
          onChange={e => onChange({ currency: e.target.value as REXData['currency'] })}>
          {currencyOptions(values.currency).map(c => <option key={c} value={c}>{c}</option>)}
        </SelectField>
      </div>

      <GspStatusNote result={status} />
      {gate.needsAck ? <AckTick checked={acknowledged} onChange={onAcknowledge} /> : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.md, flexWrap: 'wrap', marginTop: ds.spacing.md }}>
        <Button variant="primary" onClick={onGenerate} disabled={gate.blocked} loading={loading}>
          {loading ? 'Generating…' : 'Generate REX declaration'}
        </Button>
        {gate.reason ? (
          <p data-testid="rex-block-reason" style={{ margin: 0, fontSize: ds.fontSize.body, color: ds.colors.status.breach.text }}>
            {gate.reason}
          </p>
        ) : null}
      </div>
      {message ? <div style={{ marginTop: ds.spacing.sm }}><Banner kind={message.kind} text={message.text} /></div> : null}
    </EUSection>
  )
}
