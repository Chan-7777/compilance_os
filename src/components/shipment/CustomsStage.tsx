// ============================================================================
// Customs stage body (Phase 4, plan 04-08, SHIP-02, D-05)
//
// The shipping bill row (its number, and its date only when the shipment date
// came from the shipping-bill import, Q2), the LEO date that ticks the stage,
// and the ICEGATE payload tool. The payload is a draft built from the shipment
// and is labelled "Sample - not for filing" until every field comes from the
// shipment, with the missing fields listed (T-04-23). The handler lives in
// Shipments.tsx and is unchanged; customs-filing never submits a sample. The
// payload text is the one place the page uses the mono font.
// Zero-token: ds tokens, DsIcon, Badge and Num only.
// ============================================================================

import { FileText } from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DsIcon } from '@/components/ds/icons'
import { DateText, Num } from '@/components/ds/Num'
import { formatMoney } from '@/lib/money'
import { PENDING } from '@/lib/glyphs'
import { RECORD_LOAD_ERROR, type RecordKind } from './records'
import { AddShippingBill, Caption, EntryScope, Muted, Row, SbValueForm, StageDateForm, type StageEntry } from './stage-fields'
import { ToolPanel } from './ToolPanel'
import type { FilingResult, ShipmentTools } from './tools'
import type { ShipmentRecords } from './useShipmentRecords'
import type { Shipment } from '@/types'

export interface CustomsStageProps extends StageEntry {
  shipment: Shipment
  records: Pick<ShipmentRecords, 'row'>
  /** Absent where the page is shown without its tools: then only the two rows show. */
  tools?: ShipmentTools
  toolOpen: (id: string) => boolean
  onToggleTool: (id: string, open: boolean) => void
  onRetry: (kind: RecordKind) => void
}

function ShippingBill({ shipment, records, onRetry }: Pick<CustomsStageProps, 'shipment' | 'records' | 'onRetry'>) {
  const number = shipment.shippingBillNo?.trim()
  if (!number) return <span style={{ color: ds.colors.text }}>No shipping bill recorded.</span>
  const { row } = records
  return (
    <>
      <Num>{number}</Num>
      {row.state === 'loading' && <Num>{PENDING}</Num>}
      {row.state === 'failed' && (
        <>
          <span style={{ color: ds.colors.text }}>{RECORD_LOAD_ERROR.row}</span>
          <Button variant="ghost" size="sm" onClick={() => onRetry('row')}>Retry loading</Button>
        </>
      )}
      {row.state === 'ready' && (
        // Q2: the date shows only when the shipment date came from the shipping-bill import.
        row.data?.date_source === 'shipping_bill' ? <DateText value={shipment.date} /> : <Muted>SB date not recorded</Muted>
      )}
    </>
  )
}

function filingLine(filing: ShipmentTools['filing']): string {
  if (filing.loading) return 'Generating payload…'
  if (filing.failed) return 'Could not prepare the draft.'
  if (!filing.result) return 'Not generated yet'
  return filing.result.status === 'submitted' ? 'Accepted by ICEGATE' : 'Draft, not submitted'
}

function FilingResultView({ result }: { result: FilingResult }) {
  const missing = Array.isArray(result.missing) ? (result.missing as unknown[]).map(String) : []
  const submitted = result.status === 'submitted'
  const reference = result.reference_number
  const note = typeof result.note === 'string' ? result.note : null
  return (
    <div
      style={{
        display: 'flex', flexDirection: 'column', gap: ds.spacing.sm, padding: ds.spacing.md,
        border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, background: ds.colors.surfaceMuted,
      }}
    >
      {/* Anything that is not explicitly a real filing is a sample, even an old response with no flag. */}
      {result.sample !== false && (
        <div style={{ color: ds.colors.status.needs.text }}>
          <strong style={{ display: 'block', fontWeight: ds.fontWeight.strong }}>Sample - not for filing</strong>
          {missing.length > 0 && <span>{`Missing: ${missing.join(', ')}`}</span>}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm }}>
        <Badge variant={submitted ? 'success' : 'warning'}>{submitted ? 'Submitted' : 'Draft - not submitted'}</Badge>
        {reference ? <span>{`Ref: ${String(reference)}`}</span> : <span>No ICEGATE reference issued</span>}
      </div>
      {note && <span style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{note}</span>}
      <pre
        style={{
          margin: 0, padding: ds.spacing.sm, background: ds.colors.surface, border: `1px solid ${ds.colors.divider}`,
          borderRadius: ds.radius.base, color: ds.colors.text, fontFamily: ds.fontFamily.code,
          fontSize: ds.fontSize.caption, maxHeight: '200px', overflow: 'auto',
        }}
      >
        {JSON.stringify(result.payload, null, 2)}
      </pre>
    </div>
  )
}

function IcegateBody({ filing }: { filing: ShipmentTools['filing'] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
      <span style={{ color: ds.colors.textMuted }}>
        Generate a JSON schema payload for Indian Customs (DGFT / ICEGATE) from this shipment. It is a draft, never a filing.
      </span>
      <div>
        <Button
          variant="secondary"
          leftIcon={<DsIcon icon={FileText} />}
          onClick={filing.generate}
          disabled={filing.loading}
        >
          {filing.loading ? 'Generating payload…' : 'Generate filing payload'}
        </Button>
      </div>
      {filing.failed && (
        <Banner kind="error" text="The customs draft could not be prepared right now." onRetry={filing.generate} retryLabel="Retry ICEGATE payload" />
      )}
      {filing.result && <FilingResultView result={filing.result} />}
    </div>
  )
}

export function CustomsStage({ shipment, records, tools, toolOpen, onToggleTool, onRetry, writer, onSaved, unlock }: CustomsStageProps) {
  const billed = !!shipment.shippingBillNo?.trim()
  // A rate is re-dated from the stored row, so nothing is saved without it.
  const storedRow = () => {
    if (records.row.state === 'ready' && records.row.data) return records.row.data
    throw new Error("This shipment hasn't loaded yet. Nothing was saved. Try again.")
  }
  const saveLeo = async (leo_date: string | null) => {
    await writer!.save([shipment.id], { leo_date }, storedRow())
    onSaved?.()
  }
  // The Rs 10 lakh limit reads the typed rupee value; no exchange rate is used (D-09).
  const foreign = billed && shipment.valueCurrency?.toUpperCase() !== 'INR'
  const saveValue = async (sb_value_inr: number) => {
    await writer!.save([shipment.id], { sb_value_inr })
    onSaved?.()
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      <div style={{ borderBottom: `1px solid ${ds.colors.divider}` }}>
        <Row label="Shipping bill"><ShippingBill shipment={shipment} records={records} onRetry={onRetry} /></Row>
        <Row label="LEO">
          {shipment.leoDate ? <DateText value={shipment.leoDate} /> : <Muted>{billed ? 'Not recorded' : 'Add the shipping bill first.'}</Muted>}
          <Caption>Let export order (Customs Act, s.51)</Caption>
        </Row>
        {foreign && (
          <Row label="Value on shipping bill (Rs)">
            {shipment.sbValueInr ? <Num>{formatMoney(shipment.sbValueInr, 'INR')}</Num> : <Muted>Not recorded</Muted>}
          </Row>
        )}
      </div>
      {writer && (billed || writer.addShippingBill) && (
        <EntryScope unlock={unlock}>
          {billed ? (
            <StageDateForm what="LEO" stored={shipment.leoDate} onSave={(date) => saveLeo(date)} onClear={() => saveLeo(null)} />
          ) : (
            <AddShippingBill onSave={async (number, date) => { await writer.addShippingBill!(shipment.id, number, date, storedRow()); onSaved?.() }} />
          )}
          {foreign && <SbValueForm stored={shipment.sbValueInr} onSave={saveValue} />}
        </EntryScope>
      )}
      {tools && (
        <ToolPanel
          id="icegate"
          name="ICEGATE payload"
          title="ICEGATE payload"
          result={filingLine(tools.filing)}
          open={toolOpen('icegate')}
          onToggle={() => onToggleTool('icegate', !toolOpen('icegate'))}
        >
          <IcegateBody filing={tools.filing} />
        </ToolPanel>
      )}
    </div>
  )
}
