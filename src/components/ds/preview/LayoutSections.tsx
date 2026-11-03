import { CircleAlert, Plus } from 'lucide-react'
import { ds } from '@theme/ds'
import { formatMoney, formatMoneyCompact } from '@/lib/money'
import { Badge } from '../Badge'
import { Button } from '../Button'
import { DataChip } from '../Chip'
import { DataTable, type CardSpec, type DataColumn } from '../DataTable'
import { MERIDIAN } from '../demo-data'
import { DsIcon } from '../icons'
import { Money } from '../Num'
import { PageHeader } from '../PageHeader'
import { RecordCard } from '../RecordCard'
import { StatStrip, type StatItem } from '../StatStrip'
import { statusTone } from '../status-tone'
import { Caption, PreviewSection, Sub } from './parts'
import { BARE_LIST } from './styles'

// Sections 5 to 7 of the preview: page header, stat strip, table and phone cards.
// All values are Meridian dummy data.

export function PageHeaderSection() {
  return (
    <PreviewSection id="page-header" title="Page header">
      <Sub>With a status badge</Sub>
      <PageHeader
        title="BRC / FIRC"
        subtitle="Record each BRC or FIRC and see what is still waiting to be realised."
        badge={<Badge variant="neutral">Sample data</Badge>}
        action={<Button leftIcon={<DsIcon icon={Plus} size={16} />}>Add BRC / FIRC record</Button>}
      />
      <Sub>Without a badge</Sub>
      <PageHeader
        title="IGST Refunds"
        subtitle="Track IGST refunds from filing to credit."
        action={<Button>Add refund claim</Button>}
      />
      <Caption>
        On a phone the action drops under the description at full width. The 390px frame in the BRC / FIRC pilot
        section shows it.
      </Caption>
    </PreviewSection>
  )
}

const LOADED_STATS: StatItem[] = [
  {
    label: 'Total invoiced',
    values: [formatMoney(27650, 'EUR'), formatMoneyCompact(10340000, 'INR'), formatMoney(67700, 'USD')],
    sub: '7 invoices',
  },
  { label: 'Realised', values: [formatMoneyCompact(10340000, 'INR')], sub: '1 realised' },
  { label: 'Pending / partial', values: ['6'], sub: 'awaiting realisation' },
  {
    label: 'Past realisation deadline',
    values: ['2'],
    sub: (
      <span style={{ color: ds.colors.status.breach.text }}>
        <DsIcon icon={CircleAlert} size={16} /> action required
      </span>
    ),
  },
]

const WAITING_STATS: StatItem[] = LOADED_STATS.map(stat => ({ label: stat.label, values: [], waiting: true }))

export function StatStripSection() {
  return (
    <PreviewSection id="stat-strip" title="Stat strip">
      <Sub>With data: one line per currency, never added together</Sub>
      <StatStrip stats={LOADED_STATS} label="Stat strip with data" />
      <Sub>Waiting for data: a dash in every cell, never a zero</Sub>
      <StatStrip stats={WAITING_STATS} label="Stat strip waiting for data" />
      <Caption>Four across above 640px, two by two at 640px and under. The 390px frame in the pilot section shows it.</Caption>
    </PreviewSection>
  )
}

type Row = (typeof MERIDIAN.brc.records)[number]

const ROWS: Row[] = MERIDIAN.brc.records.slice(0, 3)

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  partial: 'Partial',
  realized: 'Realised',
}

function StatusBadge({ row }: { row: Row }) {
  return <Badge variant={statusTone(row.status)}>{STATUS_LABEL[row.status] ?? row.status}</Badge>
}

function idCell(row: Row) {
  return (
    <span className="ds-id" title={row.invoice_no}>
      {row.invoice_no}
    </span>
  )
}

const COLUMNS: DataColumn<Row>[] = [
  { key: 'type', header: 'Type', render: row => <DataChip>{row.document_type.toUpperCase()}</DataChip> },
  { key: 'invoice', header: 'Invoice no', render: idCell, nowrap: true },
  {
    key: 'amount',
    header: 'Invoice amount',
    align: 'right',
    nowrap: true,
    render: row => <Money amount={row.invoice_amount} currency={row.invoice_currency} />,
  },
  { key: 'status', header: 'Status', render: row => <StatusBadge row={row} /> },
]

const CARD: CardSpec<Row> = {
  title: idCell,
  titleText: row => row.invoice_no,
  status: row => <StatusBadge row={row} />,
  lines: [
    { label: 'Type', render: row => <DataChip>{row.document_type.toUpperCase()}</DataChip> },
    { label: 'Invoice amount', render: row => <Money amount={row.invoice_amount} currency={row.invoice_currency} /> },
  ],
}

export function TableSection() {
  return (
    <PreviewSection id="table" title="Table and phone cards">
      <Sub>The ledger (desktop and tablet) beside the same three rows as cards (phone)</Sub>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: ds.spacing.lg }}>
        <div style={{ flex: '1 1 480px', minWidth: 0 }}>
          <DataTable label="Meridian BRC / FIRC records" columns={COLUMNS} rows={ROWS} rowKey={row => row.id} card={CARD} />
        </div>
        <ul
          aria-label="Phone cards at 390px"
          className="ds-record-list"
          style={{ ...BARE_LIST, width: '390px', maxWidth: '100%', flex: '0 0 auto' }}
        >
          {ROWS.map(row => (
            <li key={row.id}>
              <RecordCard
                title={CARD.title(row)}
                titleText={CARD.titleText?.(row)}
                status={CARD.status?.(row)}
                lines={CARD.lines.map(line => ({ label: line.label, value: line.render(row) }))}
              />
            </li>
          ))}
        </ul>
      </div>
      <Caption>Under 640px the table itself turns into these cards, so a phone shows the cards twice here.</Caption>
    </PreviewSection>
  )
}
