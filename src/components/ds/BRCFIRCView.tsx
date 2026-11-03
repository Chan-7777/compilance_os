import { useMemo, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Plus } from 'lucide-react'
import { ds } from '@theme/ds'
import { BASIS_SOURCE_LABEL, type RealisationDue } from '@/lib/brc'
import { formatDate } from '@/lib/date'
import { NO_VALUE } from '@/lib/glyphs'
import { Badge } from './Badge'
import { Banner } from './Banner'
import { Button } from './Button'
import { DataChip } from './Chip'
import { DataTable, type CardSpec, type DataColumn } from './DataTable'
import { DsIcon } from './icons'
import { DateText, Money, Num } from './Num'
import { PageHeader } from './PageHeader'
import { PageShell } from './PageShell'
import { StatStrip, type StatItem } from './StatStrip'
import { statusTone } from './status-tone'
import {
  REALISATION_NOTE,
  RESTRICTED_NOTE,
  brcStats,
  deadlineBadge,
  deadlineFor,
  normaliseStatus,
  recordLabel,
  type BRCRecord,
  type BRCRecordInput,
  type BRCShipment,
  type BRCStatus,
  type Deadline,
  type StatSub,
} from './brc-view-model'

// The BRC / FIRC screen as a pure-props view (Release B-1 pilot, D-14). It owns
// UI state only; the data, the load status and the async writes arrive as props
// so the same view renders Meridian dummy data in ?demo=brc and, in Release B-2,
// the live tracker's records. It imports no database client, API module or
// views-folder file (D-13). Every control that changes data carries `write`, so
// Phase 7 can wrap the view in a read-only scope without editing it (DS-09).

export interface BRCFIRCViewProps {
  status: 'no-company' | 'loading' | 'error' | 'ready'
  records: BRCRecord[]
  shipments: BRCShipment[]
  shipmentsStatus: 'loading' | 'error' | 'ready'
  /** The day deadlines are measured from; today when absent. */
  asOf?: string
  onRetryLoad: () => void
  onSave: (input: BRCRecordInput, editId: string | null) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
}

const DESCRIPTION = 'Record each BRC or FIRC and see what is still waiting to be realised.'
const ADD_LABEL = 'Add BRC / FIRC record'

const STATUS_LABEL: Record<BRCStatus, string> = {
  pending: 'Pending',
  partial: 'Partial',
  realized: 'Realised',
  overdue: 'Pending',
}

const DUE_SOURCE_NOTE: Record<RealisationDue['dueSource'], string | null> = {
  computed: null,
  ad_extended: 'extended by AD bank',
  ad_confirmed: 'confirmed by AD bank',
}

const CAPTION: React.CSSProperties = {
  marginTop: ds.spacing.xs,
  fontSize: ds.fontSize.caption,
  color: ds.colors.textMuted,
}

function subNode(sub: StatSub | undefined): ReactNode {
  if (!sub) return undefined
  if (!sub.tone) return sub.text
  const good = sub.tone === 'success'
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: ds.spacing.xs,
        color: good ? ds.colors.status.done.text : ds.colors.status.breach.text,
      }}
    >
      <DsIcon icon={good ? CircleCheck : CircleAlert} size={16} />
      {sub.text}
    </span>
  )
}

/** Two candidate dates may wrap at "or"; each date keeps its own spaces non-breaking. */
function RealiseByDates({ due }: { due: RealisationDue }) {
  const twoDates = due.needsAdConfirmation && due.dueSource === 'computed' && due.alternateDue
  if (!twoDates || !due.alternateDue) return <DateText value={due.dueDate} />
  const noBreak = (iso: string) => formatDate(iso).replace(/ /g, ' ')
  return (
    <span style={{ fontFamily: ds.fontFamily.num, fontVariantNumeric: 'tabular-nums' }}>
      {`${noBreak(due.alternateDue)} or ${noBreak(due.computedDue)}`}
    </span>
  )
}

function realiseBy(d: Deadline | undefined): ReactNode {
  if (!d || !d.due) return null
  const badge = deadlineBadge(d.state)
  const basis = [BASIS_SOURCE_LABEL[d.due.basisSource], DUE_SOURCE_NOTE[d.due.dueSource]]
    .filter(Boolean)
    .join(' · ')
  return (
    <div>
      <div>
        <RealiseByDates due={d.due} />
      </div>
      <div style={CAPTION}>{basis}</div>
      {badge && (
        <div style={{ marginTop: ds.spacing.xs }}>
          <Badge variant={badge.tone} wrap={badge.text.length > 30}>
            {badge.text}
          </Badge>
        </div>
      )}
    </div>
  )
}

function realisedAmount(r: BRCRecord): ReactNode {
  return (
    <div>
      <Money amount={r.realized_amount} currency={r.realized_currency ?? 'INR'} />
      {r.realization_date && (
        <div style={CAPTION}>
          <DateText value={r.realization_date} />
        </div>
      )}
    </div>
  )
}

function bankAndCode(r: BRCRecord): ReactNode {
  if (!r.bank_name && !r.ad_code) return null
  return (
    <>
      {r.bank_name && <div>{r.bank_name}</div>}
      {r.ad_code && (
        <div style={CAPTION}>
          <Num>{r.ad_code}</Num>
        </div>
      )}
    </>
  )
}

function statusBadge(r: BRCRecord): ReactNode {
  return <Badge variant={statusTone(r.status)}>{STATUS_LABEL[r.status]}</Badge>
}

function typeChip(r: BRCRecord): ReactNode {
  return <DataChip>{r.document_type === 'firc' ? 'FIRC' : 'BRC'}</DataChip>
}

export function BRCFIRCView({
  records,
  shipments,
  shipmentsStatus,
  asOf,
}: BRCFIRCViewProps) {
  // Overdue is computed, never typed: a row saved as 'overdue' counts as pending.
  const rows = useMemo(
    () => records.map(r => (r.status === 'overdue' ? { ...r, status: normaliseStatus(r.status) } : r)),
    [records],
  )
  const deadlines = useMemo(
    () => new Map(rows.map(r => [r.id, deadlineFor(r, shipments, asOf)])),
    [rows, shipments, asOf],
  )

  const stats: StatItem[] = brcStats(
    rows,
    shipments,
    { loading: false, shipmentsLoading: shipmentsStatus === 'loading' },
    asOf,
  ).map(s => ({ label: s.label, values: s.values, waiting: s.waiting, sub: subNode(s.sub) }))

  const restricted = rows.some(r => deadlines.get(r.id)?.state.status === 'advance_or_lc_only')

  const rowActions = (): ReactNode => (
    <>
      <Button variant="ghost" size="sm" write>
        Edit
      </Button>
      <Button variant="ghost" size="sm" write>
        Delete
      </Button>
    </>
  )

  const columns: DataColumn<BRCRecord>[] = [
    { key: 'type', header: 'Type', render: typeChip },
    {
      key: 'invoice_no',
      header: 'Invoice no',
      nowrap: true,
      render: r => {
        const label = recordLabel(r)
        return label ? (
          <span className="ds-id" title={label} style={{ maxWidth: '180px' }}>
            {label}
          </span>
        ) : null
      },
    },
    { key: 'invoice_date', header: 'Invoice date', nowrap: true, render: r => <DateText value={r.invoice_date} /> },
    {
      key: 'invoice_amount',
      header: 'Invoice amount',
      align: 'right',
      nowrap: true,
      render: r => <Money amount={r.invoice_amount} currency={r.invoice_currency} />,
    },
    { key: 'realise_by', header: 'Realise by', minWidth: '110px', render: r => realiseBy(deadlines.get(r.id)) },
    { key: 'bank', header: 'Bank / AD code', render: bankAndCode },
    { key: 'realised', header: 'Realised amount', align: 'right', nowrap: true, render: realisedAmount },
    { key: 'status', header: 'Status', nowrap: true, render: statusBadge },
    { key: 'actions', header: 'Actions', nowrap: true, render: rowActions },
  ]

  const card: CardSpec<BRCRecord> = {
    title: r => recordLabel(r) ?? NO_VALUE,
    titleText: r => recordLabel(r) ?? '',
    status: statusBadge,
    lines: [
      { label: 'Type', render: typeChip },
      { label: 'Invoice date', render: r => <DateText value={r.invoice_date} /> },
      { label: 'Invoice amount', render: r => <Money amount={r.invoice_amount} currency={r.invoice_currency} /> },
      { label: 'Realise by', render: r => realiseBy(deadlines.get(r.id)) },
      { label: 'Realised amount', render: realisedAmount },
      { label: 'Bank / AD code', render: bankAndCode },
    ],
    actions: rowActions,
  }

  return (
    <PageShell>
      <PageHeader
        title="BRC / FIRC"
        subtitle={DESCRIPTION}
        action={
          <Button variant="primary" write leftIcon={<DsIcon icon={Plus} size={16} />}>
            {ADD_LABEL}
          </Button>
        }
      />
      <div style={{ marginBottom: ds.spacing.lg }}>
        <StatStrip stats={stats} label="BRC / FIRC totals" />
      </div>
      <DataTable
        label="BRC / FIRC records"
        columns={columns}
        rows={rows}
        rowKey={r => r.id}
        card={card}
      />
      <div style={{ marginTop: ds.spacing.md }}>
        <Banner kind="info" text={restricted ? `${REALISATION_NOTE} ${RESTRICTED_NOTE}` : REALISATION_NOTE} />
      </div>
    </PageShell>
  )
}
