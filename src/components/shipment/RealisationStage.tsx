// ============================================================================
// Realisation stage body (Phase 4, plan 04-08, SHIP-02, D-11, Q4, Q13)
//
// One row per BRC record with its status and amount, each in the currency it was
// recorded in, and the buyer-payment due date(s). The dates come from
// recoveriesFor (which calls the canonical realisation rule): this file adds no
// date or amount arithmetic of its own (T-04-24). For a shipment inside the
// 14 Nov 2025 to 4 Jun 2026 window both dates are shown, labelled, with the
// existing realisation note in an info Banner, and never the word Overdue until
// an AD-confirmed date is recorded. Below that, the Post-shipment finance tool:
// the ITFS note, the ECGC link and, for a filing ICEGATE accepted, the TReDS
// request. The handlers live in Shipments.tsx and are unchanged.
// Zero-token: ds tokens, Badge, Num and Money only.
// ============================================================================

import type { ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DateText, Money, Num } from '@/components/ds/Num'
import { normaliseStatus, recordLabel, REALISATION_NOTE } from '@/components/ds/brc-view-model'
import { statusTone } from '@/components/ds/status-tone'
import { PENDING } from '@/lib/glyphs'
import { ECGC_BODY, ECGC_LINK_TEXT, ECGC_URL, ITFS_BODY, ITFS_SOON } from './finance-text'
import { RECORD_LOAD_ERROR, type RecordKind } from './records'
import { recoveriesFor, type BuyerPaymentLine } from './recoveries'
import { ToolPanel } from './ToolPanel'
import type { ShipmentTools } from './tools'
import type { ShipmentRecords } from './useShipmentRecords'
import type { Shipment } from '@/types'

export interface RealisationStageProps {
  shipment: Shipment
  records: Pick<ShipmentRecords, 'row' | 'invoices' | 'brc'>
  /** Absent where the page is shown without its tools: then only the BRC rows show. */
  tools?: ShipmentTools
  toolOpen: (id: string) => boolean
  onToggleTool: (id: string, open: boolean) => void
  onRetry: (kind: RecordKind) => void
}

const BRC_STATUS_WORD: Record<string, string> = {
  pending: 'Pending', realized: 'Realised', partial: 'Partial', waived: 'Waived',
}

function Muted({ children }: { children: ReactNode }) {
  return <span style={{ color: ds.colors.textMuted }}>{children}</span>
}

function Line({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm }}>{children}</div>
}

/**
 * The buyer-payment lines for this shipment, from the one function that owns the rule.
 * Null while the shipment row or the BRC list is not read, so nothing is guessed.
 */
function buyerLines(records: RealisationStageProps['records']): BuyerPaymentLine[] | null {
  const { row, invoices, brc } = records
  if (row.state !== 'ready' || row.data === null || brc.state !== 'ready') return null
  // With no BRC record the line is worked out from the shipment and its invoice, so the invoices must be read.
  if (brc.data.length === 0 && invoices.state !== 'ready') return null
  return recoveriesFor({
    row: row.data, figures: null, invoices: invoices.state === 'ready' ? invoices.data : [], igst: [], brc: brc.data,
  }).buyerPayment
}

function DueLine({ line }: { line: BuyerPaymentLine }) {
  const { due, dates } = line
  if (!due) return <Muted>No data yet</Muted>
  // Inside the window, with no AD-confirmed date: both dates, labelled (Q4).
  const showBoth = line.unsettled && due.dueSource === 'computed' && dates.alternateDue !== null
  return (
    <Line>
      {showBoth ? (
        <>
          <span>{`${due.months} months: `}<DateText value={dates.computedDue} /></span>
          <span>{`${due.rule.unsettledAltMonths} months: `}<DateText value={dates.alternateDue} /></span>
        </>
      ) : (
        <span>{'Payment due '}<DateText value={dates.dueDate} /></span>
      )}
      {line.badge && <Badge variant={line.badge.tone} wrap>{line.badge.text}</Badge>}
    </Line>
  )
}

function BrcRows({ records, onRetry }: Pick<RealisationStageProps, 'records' | 'onRetry'>) {
  const { brc } = records
  if (brc.state === 'loading') return <Num>{PENDING}</Num>
  if (brc.state === 'failed') {
    return (
      <Line>
        <span style={{ color: ds.colors.text }}>{RECORD_LOAD_ERROR.brc}</span>
        <Button variant="ghost" size="sm" onClick={() => onRetry('brc')}>Retry loading</Button>
      </Line>
    )
  }
  const lines = buyerLines(records)
  const lineOf = (id: string | null) => lines?.find((l) => l.recordId === id) ?? null
  if (brc.data.length === 0) {
    const shipmentLine = lineOf(null)
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
        <span style={{ color: ds.colors.text }}>No BRC record.</span>
        {shipmentLine && <DueLine line={shipmentLine} />}
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      {brc.data.map((r) => {
        const status = normaliseStatus(r.status)
        const line = lineOf(r.id)
        return (
          <div key={r.id} data-brc={r.id} style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
            <Line>
              <strong style={{ fontWeight: ds.fontWeight.strong, overflowWrap: 'anywhere' }}>{recordLabel(r) ?? 'BRC record'}</strong>
              <Badge variant={statusTone(status)}>{BRC_STATUS_WORD[status] ?? status}</Badge>
              {r.realized_amount !== null ? (
                <>
                  <Muted>Realised</Muted>
                  <Money amount={r.realized_amount} currency={r.realized_currency ?? r.invoice_currency} />
                  {r.realization_date && <span>{'on '}<DateText value={r.realization_date} /></span>}
                </>
              ) : (
                <>
                  <Muted>Invoiced</Muted>
                  <Money amount={r.invoice_amount} currency={r.invoice_currency} />
                </>
              )}
            </Line>
            {/* A realised record has no due date to wait for. */}
            {status !== 'realized' && line && <DueLine line={line} />}
          </div>
        )
      })}
    </div>
  )
}

function TredsBlock({ treds }: { treds: ShipmentTools['treds'] }) {
  const recorded = treds.result
  return (
    <div
      style={{
        display: 'flex', flexDirection: 'column', gap: ds.spacing.sm, padding: ds.spacing.md,
        background: ds.colors.status.done.banner, border: `1px solid ${ds.colors.status.done.border}`,
        borderRadius: ds.radius.base, color: ds.colors.status.done.text,
      }}
    >
      <strong style={{ fontWeight: ds.fontWeight.strong }}>Prepare TReDS Financing Request</strong>
      <span>{"Your shipment is submitted to Customs. Generate a TReDS request to submit via your bank's RXIL or Invoicemart portal."}</span>
      {!recorded ? (
        <div>
          <Button variant="secondary" onClick={treds.submit} disabled={treds.loading}>
            {treds.loading ? 'Preparing…' : 'Generate TReDS Request'}
          </Button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
          <div><Badge variant="info">Request Recorded</Badge></div>
          <span>{`FU: ${String(recorded.reference_id ?? '')}`}</span>
          {typeof recorded.message === 'string' && recorded.message && <span>{recorded.message}</span>}
        </div>
      )}
    </div>
  )
}

function FinanceBody({ tools }: { tools: ShipmentTools }) {
  // Only a filing ICEGATE accepted can be financed; a draft has no reference to finance.
  const accepted = tools.filing.result?.status === 'submitted'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
        <strong style={{ fontWeight: ds.fontWeight.strong }}>Export invoice financing</strong>
        <span style={{ color: ds.colors.textMuted }}>{ITFS_BODY}</span>
        <span
          style={{
            padding: ds.spacing.sm, borderRadius: ds.radius.base, background: ds.colors.surfaceMuted,
            color: ds.colors.textMuted, fontSize: ds.fontSize.caption,
          }}
        >
          {ITFS_SOON}
        </span>
      </div>
      {accepted && <TredsBlock treds={tools.treds} />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
        <strong style={{ fontWeight: ds.fontWeight.strong }}>ECGC export cover</strong>
        <span style={{ color: ds.colors.textMuted }}>{ECGC_BODY}</span>
        <a
          href={ECGC_URL} target="_blank" rel="noopener noreferrer"
          style={{ color: ds.colors.accent, fontWeight: ds.fontWeight.strong }}
        >
          {ECGC_LINK_TEXT}
        </a>
      </div>
    </div>
  )
}

export function RealisationStage({ records, tools, toolOpen, onToggleTool, onRetry }: RealisationStageProps) {
  const lines = buyerLines(records)
  // The note explains the unsettled period, so it shows where a date in that period is shown.
  const windowShown = !!lines && lines.some((l) => l.unsettled)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      <BrcRows records={records} onRetry={onRetry} />
      {windowShown && <Banner kind="info" text={REALISATION_NOTE} />}
      {tools && (
        <ToolPanel
          id="post-shipment-finance"
          name="post-shipment finance"
          title="Post-shipment finance"
          result={tools.filing.result?.status === 'submitted' ? 'TReDS request available' : 'ITFS, TReDS and ECGC cover'}
          open={toolOpen('post-shipment-finance')}
          onToggle={() => onToggleTool('post-shipment-finance', !toolOpen('post-shipment-finance'))}
        >
          <FinanceBody tools={tools} />
        </ToolPanel>
      )}
    </div>
  )
}
