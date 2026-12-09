// The accountant's home (06-09, CA-04): clients by what needs attention. Each
// client is read on its own, at most four at a time, never one query over all
// clients (PostgREST cuts a result at 1000 rows without saying so). Not gated
// by any plan (D-01).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { PageShell } from '@/components/ds/PageShell'
import { PageHeader } from '@/components/ds/PageHeader'
import { Button } from '@/components/ds/Button'
import { Badge } from '@/components/ds/Badge'
import { Num } from '@/components/ds/Num'
import { DataTable, type DataColumn } from '@/components/ds/DataTable'
import { EmptyState } from '@/components/ds/EmptyState'
import { StateLoading } from '@/components/ds/Skeleton'
import { Banner } from '@/components/Banner'
import { PAGE_TITLES } from '@/components/page-titles'
import { FAILED, LOADING, ready, type Loadable } from '@/components/shipment/loadable'
import { loadHomeBrc, loadHomeInvoices, loadHomeShipments } from '@/components/home/home-data'
import { loadReviewData, NO_REVIEW } from '@/lib/ca-review'
import { clientPath } from '@/lib/routes'
import { formatMoneyCompact } from '@/lib/money'
import { NO_VALUE } from '@/lib/glyphs'
import { localToday } from '@/lib/date'
import { supabase } from '@/lib/supabase'
import { clientAttention, filterCounts, matching, type AttentionFilter, type ClientAttention } from './ca-home'
import { LinkList, RequestAccess, type CaLink, type LinkedClient } from './CaLinks'

const IN_FLIGHT = 4
const LINKS_ERROR = 'Could not load your clients. Reload the page to try again.'
const NOT_SHARED = 'Not shared yet'
const PENDING = '–'

const FILTERS: { key: AttentionFilter; label: string }[] = [
  { key: 'sign_off', label: 'Docs to sign off' },
  { key: 'failed', label: 'Failed checks' },
  { key: 'deadlines', label: 'Deadlines within 30 days' },
  { key: 'overdue', label: 'Overdue receivables' },
]

type ClientData = LinkedClient & { attention: ClientAttention }

async function loadClient(clientId: string, scope: number, firmId: string): Promise<ClientData> {
  const full = scope >= 2
  const [company, shipments, invoices, brc, review] = await Promise.all([
    supabase.from('companies').select('id, name').eq('id', clientId).single(),
    loadHomeShipments(clientId),
    full ? loadHomeInvoices(clientId) : [],
    full ? loadHomeBrc(clientId) : [],
    full ? loadReviewData(clientId, 'ca') : { review: NO_REVIEW, items: [] },
  ])
  if (company.error || !company.data) throw new Error('company load failed')
  const { name } = company.data as { name: string }
  return {
    name,
    activeShipments: shipments.rows.filter(s => ['pending', 'preparing', 'in_progress'].includes(s.status ?? '')).length,
    lastShipment: shipments.rows.map(s => s.date).filter(Boolean).sort().at(-1) ?? null,
    attention: clientAttention({ scope, shipments, invoices, brc, review }, firmId, localToday()),
  }
}

/** Runs the tasks given to it, at most `max` at once. */
function limiter(max: number) {
  const waiting: (() => Promise<void>)[] = []
  let running = 0
  const next = () => {
    if (running >= max || !waiting.length) return
    running++
    void waiting.shift()!().finally(() => { running--; next() })
  }
  return (task: () => Promise<void>) => { waiting.push(task); next() }
}

const rupees = (n: number) => (n === 0 ? NO_VALUE : formatMoneyCompact(n, 'INR', { maximumFractionDigits: 0 }))

interface Row {
  id: string
  label: string | null
  data: Loadable<ClientData>
}

interface Props {
  companyId: string | null
  onNavigatePath: (path: string) => void
  onLinksChange?: () => void
  /** False for a viewer: no Request access form and no Remove (PLAN-13). */
  canManageLinks?: boolean
}

export function CAHome({ companyId, onNavigatePath, onLinksChange, canManageLinks = true }: Props) {
  const [links, setLinks] = useState<Loadable<CaLink[]>>(LOADING)
  const [clients, setClients] = useState<ReadonlyMap<string, Loadable<ClientData>>>(new Map())
  const [filter, setFilter] = useState<AttentionFilter | null>(null)
  const [queue] = useState(() => limiter(IN_FLIGHT))
  /** The newest request for each client; an older answer is dropped. */
  const latest = useRef(new Map<string, number>())

  const fetchClient = useCallback((clientId: string, scope: number) => {
    if (!companyId) return
    const seq = (latest.current.get(clientId) ?? 0) + 1
    latest.current.set(clientId, seq)
    const put = (value: Loadable<ClientData>) => {
      if (latest.current.get(clientId) === seq) setClients(m => new Map(m).set(clientId, value))
    }
    put(LOADING)
    queue(() => loadClient(clientId, scope, companyId).then(
      data => put(ready(data)),
      e => { console.error('ca home: client load failed', e); put(FAILED) },
    ))
  }, [companyId, queue])

  // State is set only once the answer is in.
  const loadLinks = useCallback(() => supabase.rpc('list_ca_links').then(({ data, error }) => {
    // A failed read shows an error, never "No clients" or a zero.
    if (error || !data) { setLinks(FAILED); return }
    const all = data as CaLink[]
    setLinks(ready(all))
    for (const l of all) {
      if (l.status === 'accepted' && l.client_company_id) fetchClient(l.client_company_id, l.scope_version ?? 1)
    }
  }), [fetchClient])

  useEffect(() => {
    if (companyId) void loadLinks()
  }, [companyId, loadLinks])

  const header = <PageHeader title={PAGE_TITLES['ca-dashboard']} subtitle="Your clients, by what needs attention." />

  if (!companyId) {
    return <PageShell>{header}<p>Sign in and complete your company profile to see your clients.</p></PageShell>
  }

  const all = links.state === 'ready' ? links.data : []
  const accepted = all.filter(l => l.status === 'accepted' && l.client_company_id)
  const rows: Row[] = accepted.map(l => ({
    id: l.client_company_id!, label: l.client_label, data: clients.get(l.client_company_id!) ?? LOADING,
  }))
  const loaded = new Map(rows.flatMap(r => (r.data.state === 'ready' ? [[r.id, r.data.data] as const] : [])))
  const counts = filterCounts(rows.map(r => (r.data.state === 'ready' ? r.data.data.attention : null)))
  const shown = filter === null
    ? rows
    : rows.filter(r => r.data.state === 'ready' && matching(r.data.data.attention, filter).length > 0)
  // A total with a client missing would read as the whole figure.
  const everyLoaded = rows.length > 0 && loaded.size === rows.length

  const name = (r: Row) => r.label || (r.data.state === 'ready' ? r.data.data.name : 'Client')

  const cell = (r: Row, render: (a: ClientAttention) => ReactNode) =>
    r.data.state === 'ready' ? render(r.data.data.attention) : PENDING

  const shipments = (r: Row) => r.data.state === 'failed' ? (
    <span>
      Couldn't load.{' '}
      <Button variant="ghost" size="sm" onClick={() => {
        fetchClient(r.id, accepted.find(l => l.client_company_id === r.id)?.scope_version ?? 1)
      }}>Retry</Button>
    </span>
  ) : cell(r, a => <Num>{a.shipmentCount}</Num>)

  const signOffs = (r: Row) => cell(r, a =>
    a.toSignOff === 'not_shared' ? NOT_SHARED : a.toSignOff.length ? <Num>{a.toSignOff.length}</Num> : 'None')
  const checks = (r: Row) => cell(r, a =>
    a.failedChecks.length ? <Badge variant="danger">{`${a.failedChecks.length} blocked`}</Badge> : 'None')
  const deadline = (r: Row) => cell(r, a => {
    const next = a.nextDeadline
    if (next === 'not_shared') return NOT_SHARED
    if (!next) return 'None'
    return `${next.label}: ${next.days === 0 ? 'due today' : `${next.days} ${next.days === 1 ? 'day' : 'days'}`}`
  })
  const rodtep = (r: Row) => cell(r, a => <Num>{rupees(a.unclaimedRodtepInr)}</Num>)

  const open = (r: Row) => (
    <Button variant="ghost" size="sm" aria-label={`Open ${name(r)}`} onClick={() => onNavigatePath(clientPath(r.id, 'dashboard'))}>
      Open
    </Button>
  )

  const matches = (r: Row) => {
    if (filter === null || r.data.state !== 'ready') return null
    const items = matching(r.data.data.attention, filter)
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        {items.slice(0, 3).map(i => (
          <Button key={i.key} variant="ghost" size="sm" onClick={() => onNavigatePath(clientPath(r.id, i.screen, i.shipmentId))}>
            {i.label}
          </Button>
        ))}
        {items.length > 3 && <span style={{ fontSize: ds.fontSize.caption }}>and {items.length - 3} more</span>}
      </div>
    )
  }

  const columns: DataColumn<Row>[] = [
    { key: 'client', header: 'Client', minWidth: '180px', render: r => <>{name(r)}{matches(r)}</> },
    { key: 'shipments', header: 'Shipments', render: shipments },
    { key: 'signoff', header: 'To sign off', render: signOffs },
    { key: 'checks', header: 'Failed checks', render: checks },
    { key: 'deadline', header: 'Next deadline', render: deadline },
    { key: 'rodtep', header: 'Unclaimed RoDTEP', align: 'right', nowrap: true, render: rodtep },
    { key: 'open', header: '', align: 'right', render: open },
  ]

  const filterButton = (key: AttentionFilter | null, label: string, count: number) => (
    <Button key={label} size="sm" variant={filter === key ? 'primary' : 'secondary'} aria-pressed={filter === key}
      onClick={() => setFilter(key)}>
      {`${label} ${count}`}
    </Button>
  )

  return (
    <PageShell>
      {header}
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.lg }}>
        {links.state === 'failed' ? (
          <Banner kind="error" text={LINKS_ERROR} />
        ) : links.state === 'loading' ? (
          <StateLoading />
        ) : rows.length === 0 ? (
          <EmptyState title="No clients linked yet"
            description="Request access below. A client appears here once they accept." />
        ) : (
          <div>
            <div role="group" aria-label="Show" style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm }}>
              {filterButton(null, 'All', counts.all)}
              {FILTERS.map(f => filterButton(f.key, f.label, counts[f.key]))}
              <Button size="sm" variant="secondary" disabled>Open EDPMS · Not recorded yet</Button>
            </div>
            <p style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
              ComplianceOS does not record EDPMS closure yet.
              {everyLoaded && ` Total unclaimed RoDTEP: ${rupees([...loaded.values()].reduce((s, c) => s + c.attention.unclaimedRodtepInr, 0))}`}
            </p>
            {shown.length === 0 ? (
              <p>No client matches this filter.</p>
            ) : (
              <DataTable
                label="Clients"
                columns={columns}
                rows={shown}
                rowKey={r => r.id}
                card={{
                  title: name,
                  lines: [
                    { label: 'Shipments', render: shipments },
                    { label: 'To sign off', render: signOffs },
                    { label: 'Failed checks', render: checks },
                    { label: 'Next deadline', render: deadline },
                    { label: 'Unclaimed RoDTEP', render: rodtep },
                  ],
                  actions: r => <>{matches(r)}{open(r)}</>,
                }}
              />
            )}
          </div>
        )}

        {canManageLinks && <RequestAccess onSent={() => { void loadLinks(); onLinksChange?.() }} />}
        <LinkList
          canRemove={canManageLinks}
          links={all}
          clients={loaded}
          onRemoved={id => {
            setLinks(ready(all.filter(l => l.id !== id)))
            onLinksChange?.()
          }}
        />
      </div>
    </PageShell>
  )
}
