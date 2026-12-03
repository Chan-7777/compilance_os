// ============================================================================
// Trade deals: the agreements list and the export schemes list as ds tables.
// ============================================================================

import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { CountryChip } from '@/components/ds/Chip'
import { DataTable, type CardSpec, type DataColumn } from '@/components/ds/DataTable'
import { EmptyState } from '@/components/ds/EmptyState'
import { ScreenHeading } from '@/components/ds/embedded'
import { DateText } from '@/components/ds/Num'
import { ftaStatusTone, schemeStatusTone } from '@/components/ds/status-tone'
import { NO_VALUE } from '@/lib/glyphs'
import type { CountryCode } from '@/types'
import { statusLabel, type CountryInfo, type ExportScheme, type FTAAgreement } from './FTASchemes.helpers'

const headingStyle: React.CSSProperties = {
  margin: `0 0 ${ds.spacing.md}`,
  fontSize: ds.fontSize.heading,
  fontWeight: ds.fontWeight.strong,
  lineHeight: ds.lineHeight.tight,
  color: ds.colors.text,
}

const mutedText: React.CSSProperties = { color: ds.colors.textMuted }

interface AgreementRow {
  code: string
  fta: FTAAgreement
}

interface FTAAgreementsTableProps {
  selectedCountries: CountryCode[]
  agreements: FTAAgreement[]
  countries: Record<string, CountryInfo>
}

export function FTAAgreementsTable({ selectedCountries, agreements, countries }: FTAAgreementsTableProps) {
  const byCountry: Record<string, FTAAgreement> = {}
  for (const a of agreements) byCountry[a.country_code] = a
  const rows: AgreementRow[] = selectedCountries
    .filter(code => byCountry[code])
    .map(code => ({ code, fta: byCountry[code] }))

  const marketName = (row: AgreementRow) => countries[row.code]?.name ?? row.code
  const market = (row: AgreementRow) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.sm }}>
      <CountryChip code={row.code} name={countries[row.code]?.name} />
      <span>{marketName(row)}</span>
    </span>
  )
  const statuses = (row: AgreementRow) => (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: ds.spacing.xs }}>
      <Badge variant={ftaStatusTone(row.fta.status)}>{statusLabel(row.fta.status)}</Badge>
      {row.fta.preferential_tariff && <Badge variant="success">Preferential tariff</Badge>}
    </span>
  )
  const effective = (row: AgreementRow) =>
    row.fta.effective_date ? <DateText value={row.fta.effective_date} /> : NO_VALUE
  const notes = (row: AgreementRow) => <span style={mutedText}>{row.fta.notes ?? NO_VALUE}</span>

  const columns: DataColumn<AgreementRow>[] = [
    { key: 'market', header: 'Market', minWidth: '200px', render: market },
    { key: 'agreement', header: 'Agreement', render: row => row.fta.name },
    { key: 'status', header: 'Status', render: statuses },
    { key: 'effective', header: 'Effective', nowrap: true, render: effective },
    { key: 'notes', header: 'Notes', minWidth: '240px', render: notes },
  ]

  const card: CardSpec<AgreementRow> = {
    title: market,
    titleText: marketName,
    status: statuses,
    lines: [
      { label: 'Agreement', render: row => row.fta.name },
      { label: 'Effective', render: effective },
      { label: 'Notes', render: notes },
    ],
  }

  return (
    <section aria-labelledby="fta-agreements-heading" style={{ marginBottom: ds.spacing.xl }}>
      <ScreenHeading level={2} id="fta-agreements-heading" style={headingStyle}>Free trade agreements</ScreenHeading>
      {rows.length === 0 ? (
        <EmptyState
          headingLevel={3}
          title="No agreements on file"
          description="None of the selected markets has a trade agreement on file."
        />
      ) : (
        <DataTable label="Free trade agreements" columns={columns} rows={rows} rowKey={row => row.code} card={card} />
      )}
    </section>
  )
}

interface ExportSchemesTableProps {
  schemes: ExportScheme[]
}

export function ExportSchemesTable({ schemes }: ExportSchemesTableProps) {
  const status = (scheme: ExportScheme) => (
    <Badge variant={schemeStatusTone(scheme.status, Boolean(scheme.replacedBy))}>{scheme.status}</Badge>
  )
  const description = (scheme: ExportScheme) => <span style={mutedText}>{scheme.description}</span>

  const columns: DataColumn<ExportScheme>[] = [
    {
      key: 'scheme',
      header: 'Scheme',
      minWidth: '200px',
      render: scheme => <span style={{ fontWeight: ds.fontWeight.strong }}>{scheme.name}</span>,
    },
    { key: 'status', header: 'Status', render: status },
    { key: 'description', header: 'What it is', render: description },
  ]

  const card: CardSpec<ExportScheme> = {
    title: scheme => scheme.name,
    titleText: scheme => scheme.name,
    status,
    lines: [{ label: 'Description', render: description }],
  }

  return (
    <section aria-labelledby="fta-schemes-heading" style={{ marginBottom: ds.spacing.xl }}>
      <ScreenHeading level={2} id="fta-schemes-heading" style={headingStyle}>Indian export schemes and benefits</ScreenHeading>
      {schemes.length === 0 ? (
        <EmptyState
          headingLevel={3}
          title="No export schemes on file"
          description="No export schemes were returned for your account."
        />
      ) : (
        <DataTable label="Indian export schemes" columns={columns} rows={schemes} rowKey={scheme => scheme.name} card={card} />
      )}
    </section>
  )
}
