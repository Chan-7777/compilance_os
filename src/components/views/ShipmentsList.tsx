// ============================================================================
// Shipments list (Release B-3.3, plan 02.4-04, D-24 / D-26)
//
// The list of shipments as a ds DataTable (a table above 640px, one card per
// shipment at 640px and under) with the shipment name as the opener of its own
// page (04-02). Nothing here uses a legacy theme token: ds tokens only.
// ============================================================================

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import { Banner } from '@/components/ds/Banner'
import { CountryChip } from '@/components/ds/Chip'
import { DateInput } from '@/components/ds/DateInput'
import { ConfirmDialog } from '@/components/ds/Dialog'
import { SelectField, TextField } from '@/components/ds/Field'
import { ReadOnlyScope } from '@/components/ds/plan'
import { useWriteLock } from '@/components/ds/read-only-context'
import { useDateGuard } from '@/components/ds/useDateGuard'
import { useRun } from '@/hooks/useRun'
import { localToday } from '@/lib/date'
import { DECLARATION_REASON, declarationEligibility, fyQuarter, readyToClose, sbRupeeValue } from '@/lib/edpms-closure'
import { openDeclaration } from '@/lib/edpms-declaration'
import { formatMoney } from '@/lib/money'
import { loadRealisedShipmentIds, validateStageDate, type StageWriter } from '@/lib/stage-write'
import { DataTable } from '@/components/ds/DataTable'
import type { CardSpec, DataColumn } from '@/components/ds/DataTable'
import { DateText, Num } from '@/components/ds/Num'
import { isCBAMScope, getCBAMSector } from '@/data/cbam-hs-codes'
import {
  RISK_TITLE, describeShipment, gateBadge, riskBand, sanctionsBadge,
  shipmentStatusLabel, shipmentStatusTone,
} from './ShipmentsList.helpers'
import type { CompanyProfile, Shipment } from '@/types'

const badgeRowStyle = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: ds.spacing.xs,
  alignItems: 'center',
} as const

function StatusBadge({ shipment }: { shipment: Shipment }) {
  return (
    <Badge variant={shipmentStatusTone(shipment.status)}>{shipmentStatusLabel(shipment.status)}</Badge>
  )
}

// A function, not a component: null must reach DataTable so it prints the no-value dash.
function checksCell(shipment: Shipment): ReactNode {
  const gate = gateBadge(shipment.gateStatus)
  const sanctions = sanctionsBadge(shipment.sanctionsRisk)
  const sector = shipment.hsCode && isCBAMScope(shipment.hsCode, shipment.country)
    ? getCBAMSector(shipment.hsCode)
    : null
  if (!gate && !sanctions && !sector) return null
  return (
    <div style={badgeRowStyle}>
      {gate && <Badge variant={gate.tone}>{gate.label}</Badge>}
      {sanctions && <Badge variant={sanctions.tone}>{sanctions.label}</Badge>}
      {sector && <Badge variant="neutral">{`CBAM: ${sector}`}</Badge>}
    </div>
  )
}

function RiskCell({ shipment, companyProfile }: { shipment: Shipment; companyProfile: CompanyProfile }): ReactNode {
  const { risk } = describeShipment(shipment, companyProfile)
  const band = riskBand(risk)
  return (
    <span style={{ ...badgeRowStyle, justifyContent: 'flex-end' }}>
      <Num title={RISK_TITLE}>{risk}</Num>
      {band && <Badge variant={band.tone}>{band.label}</Badge>}
    </span>
  )
}

function DestinationCell({ shipment, companyProfile }: { shipment: Shipment; companyProfile: CompanyProfile }) {
  const { countryName } = describeShipment(shipment, companyProfile)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.sm }}>
      <CountryChip code={shipment.country} name={countryName} />
      <span style={{ overflowWrap: 'anywhere' }}>{countryName}</span>
    </span>
  )
}

interface OpenerProps {
  shipment: Shipment
  onOpen: (id: string) => void
  /** Phone card title: one line, cut with an ellipsis (the full name is in the card's title text). */
  truncate?: boolean
}

// A real button: Enter and Space work. It opens the shipment's own page (04-02, D-06).
function Opener({ shipment, onOpen, truncate = false }: OpenerProps) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => onOpen(shipment.id)}
      style={{
        whiteSpace: 'normal',
        textAlign: 'left',
        overflowWrap: 'anywhere',
        padding: `${ds.spacing.xs} ${ds.spacing.sm}`,
        maxWidth: '100%',
        ...(truncate ? { minWidth: 0 } : null),
      }}
    >
      {truncate ? (
        <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {shipment.name}
        </span>
      ) : (
        shipment.name
      )}
    </Button>
  )
}

export interface ShipmentsListProps {
  /** Already in display order (sortShipmentsForList). */
  shipments: Shipment[]
  companyProfile: CompanyProfile
  /** Opens the shipment's own page. */
  onOpen: (id: string) => void
  /** Whose BRC records say what is realised. */
  companyId?: string | null
  /** Absent: the closure filters work, selecting and closing are greyed. */
  writer?: StageWriter
  /** A bulk close was saved: reload the shipments. */
  onClosed?: () => void
  /** The accountant's view is read-only, but the client's data-entry grant covers closure. */
  unlock?: boolean
}

type Filter = 'active' | 'ready' | 'closed'
const FILTERS: [Filter, string][] = [['active', 'Active'], ['ready', 'Ready to close'], ['closed', 'Closed']]
const EMPTY_TEXT: Record<Filter, string> = {
  active: 'No open shipments.', ready: 'No shipments are ready to close.', closed: 'No closed shipments.',
}

/** The shipment date is the SB date only when it came from the shipping bill. */
const sbDateOf = (s: Shipment) => (s.dateSource === 'shipping_bill' ? s.date : undefined)

function useRealised(companyId: string | null | undefined) {
  const [attempt, setAttempt] = useState(0)
  const [done, setDone] = useState<{ attempt: number; ids: ReadonlySet<string> | null } | null>(null)
  useEffect(() => {
    if (!companyId) return
    let live = true
    loadRealisedShipmentIds(companyId).then(
      (ids) => { if (live) setDone({ attempt, ids }) },
      () => { if (live) setDone({ attempt, ids: null }) },
    )
    return () => { live = false }
  }, [companyId, attempt])
  const current = done?.attempt === attempt ? done : null
  return {
    ids: current?.ids ?? null,
    failed: current !== null && current.ids === null,
    retry: useCallback(() => setAttempt((a) => a + 1), []),
  }
}

/** The date and optional reference asked before several bills are marked closed. */
function BulkCloseDialog({ count, onKeep, onConfirm }: {
  count: number
  onKeep: () => void
  onConfirm: (date: string, reference: string) => void
}) {
  const [date, setDate] = useState(localToday())
  const [reference, setReference] = useState('')
  const [invalid, setInvalid] = useState<string | null>(null)
  const { dateValidity, dateError, guard } = useDateGuard({ dateKeys: ['date'], idOf: () => 'bulk-closure-date' })
  return (
    <ConfirmDialog
      open
      title={`Mark ${count} closed?`}
      confirmLabel={`Mark ${count} closed`}
      keepLabel="Keep open"
      confirmVariant="primary"
      onKeep={onKeep}
      onConfirm={() => guard(() => {
        const error = validateStageDate(date, localToday(), 'closure')
        setInvalid(error)
        if (!error) onConfirm(date, reference.trim())
      })}
      body={
        <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
          <span>Mark them closed only after your bank has closed these entries in EDPMS.</span>
          <DateInput
            id="bulk-closure-date" label="Closure date" value={date}
            error={dateError('date') ?? invalid ?? undefined}
            onValidityChange={dateValidity('date')}
            onChange={(iso) => { setDate(iso); setInvalid(null) }}
          />
          <TextField id="bulk-closure-ref" label="Bank reference or note (optional)" maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>
      }
    />
  )
}

export function ShipmentsList({ shipments, companyProfile, onOpen, companyId, writer, onClosed, unlock }: ShipmentsListProps) {
  const [filter, setFilter] = useState<Filter>('active')
  const [quarter, setQuarter] = useState('')
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [asking, setAsking] = useState(false)
  const { busy, message, run } = useRun('Bulk EDPMS closure')
  const realised = useRealised(companyId)
  const writeLocked = useWriteLock()
  const greyed = !writer || (writeLocked && !unlock)

  const ready = shipments.filter((s) => readyToClose(s, !!realised.ids?.has(s.id)))
  const quarters = new Map(ready.flatMap((s) => {
    const date = sbDateOf(s)
    if (!date) return []
    const q = fyQuarter(date)
    return [[q.key, q.label] as const]
  }))
  const chosen = quarters.has(quarter) ? quarter : ''
  const inQuarter = chosen
    ? ready.filter((s) => { const date = sbDateOf(s); return !!date && fyQuarter(date).key === chosen })
    : ready
  const byFilter: Record<Filter, Shipment[]> = {
    active: shipments.filter((s) => !s.edpmsClosedOn),
    ready: inQuarter,
    closed: shipments.filter((s) => !!s.edpmsClosedOn),
  }
  const rows = byFilter[filter]
  const eligible = inQuarter.filter((s) => declarationEligibility(s, true) === 'eligible')
  // Only what is on screen is ever printed or closed.
  const selected = eligible.filter((s) => picked.has(s.id))
  const total = selected.reduce((sum, s) => sum + sbRupeeValue(s)!, 0)

  const toggle = (id: string) => setPicked((prev) => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })
  const print = () => openDeclaration(
    selected.map((s) => ({ number: s.shippingBillNo!.trim(), sbDate: sbDateOf(s), valueInr: sbRupeeValue(s)! })),
    companyProfile,
    { quarter: chosen ? quarters.get(chosen) : undefined },
  )
  const close = (date: string, reference: string) => {
    setAsking(false)
    void run(async () => {
      try {
        await writer!.save(selected.map((s) => s.id), {
          edpms_closed_on: date, edpms_closed_how: 'exporter_declaration', edpms_closure_ref: reference || null,
        })
      } catch (error) {
        console.error('bulk closure failed', error)
        throw new Error('Nothing was saved. Try again.')
      }
      setPicked(new Set())
      onClosed?.()
    }, `${selected.length} marked closed.`)
  }

  const pick = (s: Shipment) => {
    const reason = DECLARATION_REASON[declarationEligibility(s, true)]
    return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', minHeight: ds.layout.tap, minWidth: ds.layout.tap }}>
          <input
            type="checkbox"
            aria-label={`Select ${s.name}`}
            checked={!reason && picked.has(s.id)}
            disabled={greyed || !!reason}
            onChange={() => toggle(s.id)}
            style={{ accentColor: ds.colors.accent, width: 16, height: 16 }}
          />
        </label>
        {reason && <span style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{reason}</span>}
      </span>
    )
  }

  const columns: DataColumn<Shipment>[] = [
    {
      key: 'shipment',
      header: 'Shipment',
      minWidth: '200px',
      render: s => (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: ds.spacing.xs }}>
          <Opener shipment={s} onOpen={onOpen} />
          <span style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.regular, color: ds.colors.textMuted, paddingLeft: ds.spacing.sm }}>
            {describeShipment(s, companyProfile).productLabel}
          </span>
        </div>
      ),
    },
    { key: 'destination', header: 'Destination', render: s => <DestinationCell shipment={s} companyProfile={companyProfile} /> },
    { key: 'date', header: 'Date', nowrap: true, render: s => <DateText value={s.date} /> },
    { key: 'status', header: 'Status', nowrap: true, render: s => <StatusBadge shipment={s} /> },
    { key: 'checks', header: 'Checks', minWidth: '160px', render: checksCell },
    { key: 'risk', header: 'Destination risk', align: 'right', render: s => <RiskCell shipment={s} companyProfile={companyProfile} /> },
  ]

  const card: CardSpec<Shipment> = {
    title: s => <Opener shipment={s} onOpen={onOpen} truncate />,
    titleText: s => s.name,
    status: s => <StatusBadge shipment={s} />,
    lines: [
      { label: 'Product', render: s => describeShipment(s, companyProfile).productLabel },
      { label: 'Destination', render: s => <DestinationCell shipment={s} companyProfile={companyProfile} /> },
      { label: 'Date', render: s => <DateText value={s.date} /> },
      { label: 'Destination risk', render: s => <RiskCell shipment={s} companyProfile={companyProfile} /> },
      { label: 'Checks', render: checksCell },
    ],
  }

  if (filter === 'ready') {
    columns.unshift({ key: 'select', header: 'Declare', minWidth: '96px', render: pick })
    card.lines = [{ label: 'Declare', render: pick }, ...card.lines]
  }
  const waiting = filter === 'ready' && realised.ids === null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm }}>
        <legend style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>Show</legend>
        {FILTERS.map(([key, label]) => (
          <Button
            key={key} size="sm" variant="secondary" aria-pressed={filter === key} onClick={() => setFilter(key)}
            // Not a primary: the page's one primary stays Add shipment.
            style={filter === key ? { borderColor: ds.colors.accent, background: ds.colors.surfaceMuted, fontWeight: ds.fontWeight.strong } : undefined}
          >
            {key === 'ready' && realised.ids === null ? label : `${label} (${key === 'ready' ? ready.length : byFilter[key].length})`}
          </Button>
        ))}
      </fieldset>

      {waiting ? (
        realised.failed
          ? <Banner kind="error" text="Couldn't load BRC records." onRetry={realised.retry} retryLabel="Retry loading" />
          : <p style={{ margin: 0, color: ds.colors.textMuted }}>Loading BRC records…</p>
      ) : (
        <>
          {filter === 'ready' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: ds.spacing.sm }}>
              <SelectField id="closure-quarter" label="Quarter" value={chosen} onChange={(e) => setQuarter(e.target.value)}>
                <option value="">All quarters</option>
                {[...quarters].sort(([a], [b]) => a.localeCompare(b)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </SelectField>
              <ReadOnlyScope readOnly={greyed}>
                <Button variant="secondary" write disabled={eligible.length === 0} onClick={() => setPicked(new Set(eligible.map((s) => s.id)))}>
                  Select all eligible
                </Button>
                {selected.length > 0 && (
                  <>
                    <span style={{ color: ds.colors.text }}>{`${selected.length} selected, ${formatMoney(total, 'INR')} in total`}</span>
                    <Button variant="secondary" onClick={print}>Print declaration</Button>
                    <Button variant="primary" write loading={busy} onClick={() => setAsking(true)}>{`Mark ${selected.length} closed`}</Button>
                  </>
                )}
                {asking && <BulkCloseDialog count={selected.length} onKeep={() => setAsking(false)} onConfirm={close} />}
              </ReadOnlyScope>
            </div>
          )}
          {rows.length === 0
            ? <p style={{ margin: 0, color: ds.colors.textMuted }}>{EMPTY_TEXT[filter]}</p>
            : <DataTable label="Shipments" columns={columns} rows={rows} rowKey={s => s.id} card={card} />}
        </>
      )}
      {message && <Banner kind={message.kind} text={message.text} />}
    </div>
  )
}
