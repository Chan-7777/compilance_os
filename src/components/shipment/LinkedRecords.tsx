// ============================================================================
// LinkedRecords (Phase 4, plan 04-05, SHIP-04, D-10)
//
// "Records for this shipment": the shipment's own invoice(s), shipping bill,
// IGST claim(s), BRC record(s) and RoDTEP line together. Each row has its own
// loading (en dash), failed (sentence and Retry loading) and ready state; a
// failed read never reads "Not linked". Records attach by shipment_id only;
// the Link action lists the company's unlinked records and links one in a click.
// Zero-token: status colours come from Badge and the status-tone map only.
// ============================================================================

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link2 } from 'lucide-react'
import { ds } from '@theme/ds'
import type { ViewType } from '@/types'
import { Badge } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import { DsIcon } from '@/components/ds/icons'
import { DateText, Money, Num } from '@/components/ds/Num'
import { deadlineBadge, recordLabel } from '@/components/ds/brc-view-model'
import { invoiceStatusTone, statusTone } from '@/components/ds/status-tone'
import { invoiceTotals } from '@/lib/invoice-documents'
import { IGST_NOT_FILED_LABEL, IGST_STATUS_LABEL, isNotFiledYet } from '@/lib/igst-figures'
import { PENDING } from '@/lib/glyphs'
import { plural } from '@/lib/plural'
import type { RunResult } from '@/hooks/useRun'
import { Figure } from './Figure'
import { LinkCandidates } from './LinkCandidates'
import { KIND_WORD } from './link-words'
import { allLoaded, ready } from './loadable'
import { isOfflineShipmentId, RECORD_LOAD_ERROR, type LinkCandidate, type LinkKind, type RecordKind } from './records'
import { recoveriesFor } from './recoveries'
import type { ShipmentRecords } from './useShipmentRecords'

const RODTEP_STATUS: Record<string, string> = {
  unclaimed: 'Unclaimed', filed: 'Filed', credited: 'Credited', rejected: 'Rejected',
}

export interface LinkedRecordsProps {
  /** No Link buttons (the accountant's client view). */
  readOnly?: boolean
  shipmentId: string
  companyId: string | null
  records: Pick<ShipmentRecords, 'row' | 'figures' | 'invoices' | 'igst' | 'brc'>
  onRetry: (kind: RecordKind) => void
  /** Opens another screen; a tool screen gets the shipment to open on (/rodtep?shipment=ID). */
  onNavigate: (view: ViewType, shipmentId?: string) => void
  /** Links one candidate; the page owns the write, its message and the reload. */
  onLink: (kind: LinkKind, candidate: LinkCandidate) => Promise<RunResult>
  busy: boolean
}

function Row({ label, kind, children }: { label: string; kind: string; children: ReactNode }) {
  return (
    <div
      data-record={kind}
      style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: ds.spacing.md,
        minHeight: ds.layout.tap, padding: `${ds.spacing.sm} 0`, borderTop: `1px solid ${ds.colors.divider}`,
      }}
    >
      <span style={{ flex: '0 0 120px', color: ds.colors.textMuted }}>{label}</span>
      <div style={{ flex: '1 1 240px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
        {children}
      </div>
    </div>
  )
}

function Line({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm }}>{children}</div>
}

function Muted({ children }: { children: ReactNode }) {
  return <span style={{ color: ds.colors.textMuted }}>{children}</span>
}

export function LinkedRecords({ shipmentId, companyId, records, onRetry, onNavigate, onLink, busy, readOnly = false }: LinkedRecordsProps) {
  const [open, setOpen] = useState<LinkKind | null>(null)
  const [focusNext, setFocusNext] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
  const offline = isOfflineShipmentId(shipmentId)
  const { row, figures, invoices, igst, brc } = records

  const anyLoading = [invoices, igst, brc].some((l) => l.state === 'loading')
  useEffect(() => {
    if (!focusNext || anyLoading) return
    const next = sectionRef.current?.querySelector<HTMLElement>('[data-link-control]')
    ;(next ?? sectionRef.current?.querySelector<HTMLElement>('h2'))?.focus()
    // The flag is reset once the focus has moved: that is the whole job of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFocusNext(false)
  }, [focusNext, anyLoading])

  const link = async (kind: LinkKind, candidate: LinkCandidate) => {
    const result = await onLink(kind, candidate)
    if (result === 'ok') { setOpen(null); setFocusNext(true) }
  }

  const failedLine = (kind: RecordKind) => (
    <Line>
      <span style={{ color: ds.colors.text }}>{RECORD_LOAD_ERROR[kind]}</span>
      <Button variant="ghost" size="sm" onClick={() => onRetry(kind)}>Retry loading</Button>
    </Line>
  )

  const notLinked = (kind: LinkKind) => (
    <>
      <Line>
        <Muted>Not linked</Muted>
        {!readOnly && <Button
          variant="ghost" size="sm" write data-link-control="" disabled={offline}
          leftIcon={<DsIcon icon={Link2} size={16} />}
          aria-expanded={open === kind}
          onClick={() => setOpen(open === kind ? null : kind)}
        >
          {`Link ${KIND_WORD[kind].one}`}
        </Button>}
      </Line>
      {open === kind && (
        <LinkCandidates
          kind={kind} companyId={companyId} offline={offline} busy={busy}
          onLink={(c) => { void link(kind, c) }} onNavigate={onNavigate}
        />
      )}
    </>
  )

  const goto = (view: ViewType, text: string, toolShipmentId?: string) => (
    <Button variant="ghost" size="sm" onClick={() => (toolShipmentId ? onNavigate(view, toolShipmentId) : onNavigate(view))}>{text}</Button>
  )

  // Invoice
  let invoiceBody: ReactNode
  if (invoices.state === 'loading') invoiceBody = <Num>{PENDING}</Num>
  else if (invoices.state === 'failed') invoiceBody = failedLine('invoices')
  else if (invoices.data.length === 0) invoiceBody = notLinked('invoices')
  else {
    invoiceBody = (
      <>
        {invoices.data.length > 1 && <Muted>{plural(invoices.data.length, 'invoice')}</Muted>}
        {invoices.data.map((doc) => {
          const inv = doc.invoice
          const total = doc.lines.length > 0 ? invoiceTotals(doc).amount : null
          return (
            <Line key={inv.id}>
              {goto('invoices', inv.invoiceNumber ?? 'Draft invoice')}
              <Muted>{inv.kind === 'proforma' ? 'Proforma' : 'Commercial'}</Muted>
              <Badge variant={invoiceStatusTone(inv.status)}>
                {inv.status === 'draft' ? 'Draft' : inv.status === 'issued' ? 'Issued' : 'Cancelled'}
              </Badge>
              <Figure value={ready(total)} currency={inv.currency} />
            </Line>
          )
        })}
      </>
    )
  }

  // Shipping bill
  let billBody: ReactNode
  if (row.state === 'loading') billBody = <Num>{PENDING}</Num>
  else if (row.state === 'failed') billBody = failedLine('row')
  else if (row.data?.shipping_bill_no) {
    billBody = (
      <Line>
        {goto('rodtep', row.data.shipping_bill_no, shipmentId)}
        {row.data.date_source === 'shipping_bill'
          ? <DateText value={row.data.date} />
          : <Muted>SB date not recorded</Muted>}
      </Line>
    )
  } else {
    billBody = (
      <Line>
        <Muted>No shipping bill recorded</Muted>
        {goto('rodtep', 'Import shipping bill', shipmentId)}
      </Line>
    )
  }

  // IGST claims: each claim's figure comes from the one canonical rule via recoveriesFor.
  let igstBody: ReactNode
  if (igst.state === 'loading') igstBody = <Num>{PENDING}</Num>
  else if (igst.state === 'failed') igstBody = failedLine('igst')
  else if (igst.data.length === 0) igstBody = notLinked('igst')
  else {
    const figureOf = new Map<string, number | null>()
    if (row.state === 'ready' && row.data) {
      for (const r of recoveriesFor({ row: row.data, figures: null, invoices: [], igst: igst.data, brc: [] }).igst) {
        figureOf.set(r.id, r.amountInr)
      }
    }
    // An auto row with no ARN is a placeholder, never "Filed" (D-03).
    igstBody = (
      <>
        {igst.data.length > 1 && <Muted>{plural(igst.data.length, 'IGST claim')}</Muted>}
        {igst.data.map((c) => (
          <Line key={c.id}>
            {goto('igst-tracker', c.shipping_bill_no ?? c.arn_no ?? 'IGST claim')}
            {isNotFiledYet(c)
              ? <Badge variant="neutral">{IGST_NOT_FILED_LABEL}</Badge>
              : <Badge variant={statusTone(c.refund_status)}>{IGST_STATUS_LABEL[c.refund_status]}</Badge>}
            <Figure
              value={row.state === 'ready' ? ready(figureOf.get(c.id) ?? null) : row.state === 'failed' ? { state: 'failed' } : { state: 'loading' }}
              currency="INR"
              onRetry={row.state === 'failed' ? () => onRetry('row') : undefined}
            />
          </Line>
        ))}
      </>
    )
  }

  // BRC records
  let brcBody: ReactNode
  if (brc.state === 'loading') brcBody = <Num>{PENDING}</Num>
  else if (brc.state === 'failed') brcBody = failedLine('brc')
  else if (brc.data.length === 0) brcBody = notLinked('brc')
  else {
    // Each record's invoiced figure and deadline come from the same function the
    // Recoveries card uses, so the two never disagree (an amount-less auto row
    // takes the invoice total, else reads No data yet).
    const lineOf = new Map<string, ReturnType<typeof recoveriesFor>['buyerPayment'][number]>()
    if (row.state === 'ready' && row.data && invoices.state === 'ready') {
      for (const l of recoveriesFor({ row: row.data, figures: null, invoices: invoices.data, igst: [], brc: brc.data }).buyerPayment) {
        if (l.recordId) lineOf.set(l.recordId, l)
      }
    }
    brcBody = (
      <>
        {brc.data.length > 1 && <Muted>{plural(brc.data.length, 'BRC record')}</Muted>}
        {brc.data.map((r) => {
          const l = lineOf.get(r.id)
          const invoiced = l ? l.invoiced : { amount: r.invoice_amount, currency: r.invoice_currency }
          const badge = l ? deadlineBadge(l.state) : null
          const showBoth = !!l && l.unsettled && l.due?.dueSource === 'computed' && l.dates.alternateDue !== null
          return (
            <Line key={r.id}>
              {goto('brc-firc', recordLabel(r) ?? 'BRC record')}
              <Badge variant={statusTone(r.status)}>{r.status.replace(/_/g, ' ')}</Badge>
              {r.realized_amount !== null
                ? <><Muted>Realised</Muted><Money amount={r.realized_amount} currency={r.realized_currency ?? r.invoice_currency} /></>
                : <><Muted>Invoiced</Muted><Figure value={ready(invoiced.amount)} currency={invoiced.currency} /></>}
              {r.realized_amount === null && l?.due && (
                showBoth ? (
                  <>
                    <span style={{ color: ds.colors.text }}>{`${l.due.months} months: `}<DateText value={l.dates.computedDue} /></span>
                    <span style={{ color: ds.colors.text }}>{`${l.due.rule.unsettledAltMonths} months: `}<DateText value={l.dates.alternateDue} /></span>
                  </>
                ) : (
                  <span style={{ color: ds.colors.text }}>{'Due '}<DateText value={l.dates.dueDate} /></span>
                )
              )}
              {r.realized_amount === null && badge && <Badge variant={badge.tone} wrap>{badge.text}</Badge>}
            </Line>
          )
        })}
      </>
    )
  }

  // RoDTEP line: no link action; "No data yet" until a shipping bill gives it a claim (Q15).
  const rodtepSource = allLoaded(row, figures)
  let rodtepBody: ReactNode
  if (rodtepSource.state === 'loading') rodtepBody = <Num>{PENDING}</Num>
  else if (rodtepSource.state === 'failed') {
    rodtepBody = (
      <Line>
        <span style={{ color: ds.colors.text }}>Couldn&apos;t load.</span>
        <Button variant="ghost" size="sm" onClick={() => onRetry(row.state === 'failed' ? 'row' : 'figures')}>Retry loading</Button>
      </Line>
    )
  } else {
    const [shipmentRow, lineFigures] = rodtepSource.data
    const rodtep = shipmentRow
      ? recoveriesFor({ row: shipmentRow, figures: lineFigures, invoices: [], igst: [], brc: [] }).rodtep
      : null
    rodtepBody = !rodtep || rodtep.kind === 'no_data'
      ? <Muted>No data yet</Muted>
      : (
        <Line>
          {shipmentRow?.shipping_bill_no && <Num>{shipmentRow.shipping_bill_no}</Num>}
          <Badge variant={statusTone(rodtep.status)}>{RODTEP_STATUS[rodtep.status] ?? rodtep.status}</Badge>
          <Figure value={ready(rodtep.amountInr)} currency="INR" />
        </Line>
      )
  }

  return (
    <section ref={sectionRef} aria-labelledby="records-heading" style={{ marginBottom: ds.spacing.lg }}>
      <h2
        id="records-heading" tabIndex={-1}
        style={{ margin: `0 0 ${ds.spacing.sm}`, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, color: ds.colors.text, outline: 'none' }}
      >
        Records for this shipment
      </h2>
      <div style={{ color: ds.colors.text, borderBottom: `1px solid ${ds.colors.divider}` }}>
        <Row label="Invoice" kind="invoices">{invoiceBody}</Row>
        <Row label="Shipping bill" kind="shipping-bill">{billBody}</Row>
        <Row label="IGST claim" kind="igst">{igstBody}</Row>
        <Row label="BRC record" kind="brc">{brcBody}</Row>
        <Row label="RoDTEP line" kind="rodtep">{rodtepBody}</Row>
      </div>
    </section>
  )
}
