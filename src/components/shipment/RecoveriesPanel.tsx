// ============================================================================
// RecoveriesPanel (Phase 4, plan 04-06, SHIP-03, D-11)
//
// What is owed on this one shipment, from where, and by when: RoDTEP, IGST
// refund and buyer payment as separate rows. Each group reads only its own
// sources, so one failed read never blanks another group. Every amount is in
// the currency it was recorded in; nothing is summed or converted (Q5), there
// is no outstanding figure, and missing data reads "No data yet", never zero.
// The dates and badges come from recoveriesFor (which calls the canonical
// realisation functions); the panel adds no arithmetic and no rule of its own.
// Zero-token: status colours come from Badge and the status-tone map only.
// ============================================================================

import type { ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { DateText } from '@/components/ds/Num'
import { deadlineBadge, recordLabel } from '@/components/ds/brc-view-model'
import { statusTone } from '@/components/ds/status-tone'
import { localToday } from '@/lib/date'
import { IGST_NOT_FILED_LABEL, IGST_STATUS_LABEL } from '@/lib/igst-figures'
import { Figure, FIGURE_NO_DATA } from './Figure'
import { allLoaded, FAILED, LOADING, ready, type Loadable } from './loadable'
import type { RecordKind } from './records'
import { igstFor, recoveriesFor, type BuyerPaymentLine } from './recoveries'
import type { ShipmentRecords } from './useShipmentRecords'

const RODTEP_STATUS: Record<string, string> = {
  unclaimed: 'Unclaimed', filed: 'Filed', credited: 'Credited', rejected: 'Rejected',
}

const BUYER_STATUS: Record<string, string> = {
  pending: 'Pending', realized: 'Realised', partial: 'Partial', waived: 'Waived',
}

export interface RecoveriesPanelProps {
  records: Pick<ShipmentRecords, 'row' | 'figures' | 'invoices' | 'igst' | 'brc'>
  /** Reloads one source; called once for each failed source of the group whose Retry loading was pressed. */
  onRetry: (kind: RecordKind) => void
  /** The local calendar day (YYYY-MM-DD); defaults to today. */
  today?: string
}

function Caption({ children }: { children: ReactNode }) {
  return (
    <span style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.regular, color: ds.colors.textMuted }}>
      {children}
    </span>
  )
}

function Row({ kind, name, children }: { kind: string; name: string; children: ReactNode }) {
  return (
    <div
      data-recovery={kind}
      style={{
        display: 'flex', flexDirection: 'column', gap: ds.spacing.xs,
        padding: `${ds.spacing.sm} ${ds.spacing.md}`, background: ds.colors.surface,
      }}
    >
      <span style={{ fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>{name}</span>
      {children}
    </div>
  )
}

function Captions({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: `${ds.spacing.xs} ${ds.spacing.sm}` }}>
      {children}
    </div>
  )
}

function NoData() {
  return <span style={{ color: ds.colors.textMuted }}>{FIGURE_NO_DATA}</span>
}

/** The loading or failed face of a group: the en dash, or the sentence with Retry loading. */
function Unready({ state, onRetry }: { state: 'loading' | 'failed'; onRetry: () => void }) {
  return <Figure value={state === 'loading' ? LOADING : FAILED} currency={null} onRetry={onRetry} />
}

function statusWord(status: string | null): string {
  const key = (status ?? 'pending').toLowerCase()
  return BUYER_STATUS[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ')
}

function BuyerLine({
  line, source, label,
}: { line: BuyerPaymentLine; source: string; label: string | null }) {
  const { due, dates } = line
  // The one deadline badge for the realisation state (EP-03); the same function recoveriesFor used.
  const badge = deadlineBadge(line.state)
  const showBoth = line.unsettled && due?.dueSource === 'computed' && dates.alternateDue !== null
  const status = line.recordStatus ?? 'pending'
  return (
    <Row kind="buyer" name={label ? `Buyer payment, ${label}` : 'Buyer payment'}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: ds.spacing.sm }}>
        <Caption>Invoiced</Caption>
        <Figure value={ready(line.invoiced.amount)} currency={line.invoiced.currency} />
      </div>
      {line.realised && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: ds.spacing.sm }}>
          <Caption>Realised</Caption>
          <Figure value={ready(line.realised.amount)} currency={line.realised.currency} />
        </div>
      )}
      <Captions>
        <Caption>{`Source: ${source}`}</Caption>
        <Badge variant={statusTone(status)}>{statusWord(status)}</Badge>
      </Captions>
      <Captions>
        {!due && <NoData />}
        {due && showBoth && (
          <>
            <span style={{ color: ds.colors.text }}>
              {`${due.months} months: `}<DateText value={dates.computedDue} />
            </span>
            <span style={{ color: ds.colors.text }}>
              {`${due.rule.unsettledAltMonths} months: `}<DateText value={dates.alternateDue} />
            </span>
          </>
        )}
        {due && !showBoth && (
          <span style={{ color: ds.colors.text }}>
            {'Due '}<DateText value={dates.dueDate} />
          </span>
        )}
        {badge && <Badge variant={badge.tone} wrap>{badge.text}</Badge>}
      </Captions>
    </Row>
  )
}

export function RecoveriesPanel({ records, onRetry, today = localToday() }: RecoveriesPanelProps) {
  const { row, figures, invoices, igst, brc } = records
  const retryFailed = (sources: Array<[RecordKind, Loadable<unknown>]>) => () => {
    for (const [kind, l] of sources) if (l.state === 'failed') onRetry(kind)
  }

  // ---- RoDTEP: the shipment row and its line figures only
  const rodtepSource = allLoaded(row, figures)
  let rodtepBody: ReactNode
  if (rodtepSource.state !== 'ready') {
    rodtepBody = (
      <Unready state={rodtepSource.state} onRetry={retryFailed([['row', row], ['figures', figures]])} />
    )
  } else {
    const [shipmentRow, lineFigures] = rodtepSource.data
    const rodtep = shipmentRow
      ? recoveriesFor({ row: shipmentRow, figures: lineFigures, invoices: [], igst: [], brc: [] }, today).rodtep
      : null
    if (!shipmentRow || !rodtep || rodtep.kind === 'no_data') {
      rodtepBody = <NoData />
    } else {
      rodtepBody = (
        <>
          <Figure value={ready(rodtep.amountInr)} currency="INR" />
          {rodtep.amountInr !== null && (
            <Caption>
              {rodtep.estimate.linesComplete === false
                ? 'Estimate. Some lines have no rate, so this is a minimum.'
                : 'Estimate'}
            </Caption>
          )}
          <Captions>
            <Caption>{`Source: Shipping bill ${shipmentRow.shipping_bill_no}`}</Caption>
            <Badge variant={statusTone(rodtep.status)}>{RODTEP_STATUS[rodtep.status] ?? rodtep.status}</Badge>
          </Captions>
          {rodtep.deadline.kind !== 'none' && (
            <Captions>
              {rodtep.deadline.kind === 'estimate'
                ? <span title={rodtep.deadline.title} style={{ color: ds.colors.text }}>{rodtep.deadline.text}</span>
                : <span style={{ color: ds.colors.text }}>{rodtep.deadline.note}</span>}
            </Captions>
          )}
        </>
      )
    }
  }

  // ---- IGST refund: the claims only (no shipment row needed)
  let igstBody: ReactNode
  if (igst.state !== 'ready') {
    igstBody = (
      <Row kind="igst" name="IGST refund">
        <Unready state={igst.state} onRetry={retryFailed([['igst', igst]])} />
      </Row>
    )
  } else if (igst.data.length === 0) {
    igstBody = (
      <Row kind="igst" name="IGST refund"><NoData /></Row>
    )
  } else {
    const claimOf = new Map(igst.data.map((c) => [c.id, c]))
    igstBody = igstFor(igst.data).map((r) => {
      const claim = claimOf.get(r.id)
      return (
        <Row key={r.id} kind="igst" name="IGST refund">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: ds.spacing.sm }}>
            <Caption>{r.basis === 'refund' ? 'Refund amount' : 'IGST paid'}</Caption>
            <Figure value={ready(r.amountInr)} currency="INR" />
          </div>
          <Captions>
            <Caption>{`Source: ${claim?.shipping_bill_no ? `Shipping bill ${claim.shipping_bill_no}` : claim?.arn_no ? `ARN ${claim.arn_no}` : 'IGST claim'}`}</Caption>
            {r.notFiledYet
              ? <Badge variant="neutral">{IGST_NOT_FILED_LABEL}</Badge>
              : <Badge variant={statusTone(r.status)}>{IGST_STATUS_LABEL[r.status]}</Badge>}
          </Captions>
          <Captions>
            {r.creditedDate
              ? <span style={{ color: ds.colors.text }}>{'Credited '}<DateText value={r.creditedDate} /></span>
              : <NoData />}
          </Captions>
        </Row>
      )
    })
  }

  // ---- Buyer payment: the shipment row, its invoices and its BRC records only
  const buyerSource = allLoaded(row, invoices, brc)
  let buyerBody: ReactNode
  if (buyerSource.state !== 'ready') {
    buyerBody = (
      <Row kind="buyer" name="Buyer payment">
        <Unready
          state={buyerSource.state}
          onRetry={retryFailed([['row', row], ['invoices', invoices], ['brc', brc]])}
        />
      </Row>
    )
  } else if (row.state !== 'ready' || row.data === null || invoices.state !== 'ready' || brc.state !== 'ready') {
    buyerBody = (
      <Row kind="buyer" name="Buyer payment"><NoData /></Row>
    )
  } else {
    const lines = recoveriesFor(
      { row: row.data, figures: null, invoices: invoices.data, igst: [], brc: brc.data }, today,
    ).buyerPayment
    const invoiceNumber = invoices.data.find((d) => d.invoice.status !== 'cancelled')?.invoice.invoiceNumber ?? null
    buyerBody = lines.map((line, i) => {
      const record = line.recordId ? brc.data.find((r) => r.id === line.recordId) : undefined
      const source = line.source === 'brc'
        ? `BRC record${record && recordLabel(record) ? ` ${recordLabel(record)}` : ''}`
        : invoiceNumber ? `Invoice ${invoiceNumber}` : 'Shipment date'
      const label = lines.length > 1 && record ? recordLabel(record) : null
      return <BuyerLine key={line.recordId ?? `shipment-${i}`} line={line} source={source} label={label} />
    })
  }

  return (
    <section aria-labelledby="recoveries-heading" style={{ color: ds.colors.text }}>
      <h2
        id="recoveries-heading"
        style={{ margin: `0 0 ${ds.spacing.sm}`, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}
      >
        Recoveries
      </h2>
      <div
        style={{
          display: 'grid', gap: '1px', background: ds.colors.divider,
          border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, overflow: 'hidden',
        }}
      >
        <Row kind="rodtep" name="RoDTEP">{rodtepBody}</Row>
        {igstBody}
        {buyerBody}
      </div>
    </section>
  )
}
