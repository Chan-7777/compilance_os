// The accountant's view of one client (06-06, CA-05): the exporter's own screens,
// fed with the client's data and read only. Access is decided by row-level
// security; ReadOnlyScope and the props below only keep the screens from writing.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { PageShell } from '@/components/ds/PageShell'
import { Button } from '@/components/ds/Button'
import { StateLoading } from '@/components/ds/Skeleton'
import { ReadOnlyNote, ReadOnlyScope } from '@/components/ds/plan'
import { Banner } from '@/components/Banner'
import { ExporterHome } from '@/components/home/ExporterHome'
import { ShipmentPage } from '@/components/shipment/ShipmentPage'
import { ReviewPanel } from '@/components/review/ReviewPanel'
import type { ReviewItem } from '@/lib/ca-review'
import { ShipmentsList } from '@/components/views/ShipmentsList'
import { ShipmentForm, type ShipmentFormValues } from '@/components/views/ShipmentForm'
import { createClientShipment } from '@/lib/ca-write'
import type { AddShipmentFailure } from '@/lib/credits'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { CREDIT_PRICING } from '../../../supabase/functions/_shared/plans'
import type { LoadStatus } from '@/components/views/Dashboard'
import {
  BRCFIRCTracker, Checklist, EUComplianceForShipment, IGSTTracker, Invoices, LabelValidatorForShipment, LicenseTracker,
  RiskAnalysis, RoDTEPCalculator,
} from '@/components/views'
import { useChecklistProgress } from '@/hooks/useChecklistProgress'
import { fetchAlerts, fetchBatchRiskScore, fetchChecklist } from '@/lib/api'
import { sortShipmentsForList } from '@/lib/shipment-stage'
import { riskStatusFor } from '@/lib/risk-load'
import { CLIENT_SCREENS, clientPath, clientPathParts, isClientScreen, type ClientScreen } from '@/lib/routes'
import { getProductById } from '@/data'
import type { CompanyProfile, CountryCode, RiskResult, Shipment, ViewType } from '@/types'
import {
  loadClientContext, loadClientLink, loadClientProfile, loadClientShipments, type ClientLink,
} from './client-data'

const READ_ONLY = 'You are viewing as their accountant. Read only.'
const NOT_ALLOWED = 'The client has not allowed you to enter data.'
const FIRM_VIEWER = 'Only a firm owner or admin can enter data.'
const NO_ACCESS = "You don't have access to this client."

const LABELS: Record<ClientScreen, string> = {
  dashboard: 'Home', shipments: 'Shipments', invoices: 'Invoices', checklist: 'Checklist', risk: 'Risk & CBAM',
  rodtep: 'RoDTEP', 'eu-compliance': 'EU Compliance', 'label-validator': 'Label Checker', 'igst-tracker': 'IGST',
  'brc-firc': 'BRC/FIRC', 'license-tracker': 'AA & EPCG',
}

/** Screens that need what only the wider scope shares (D-02). */
const NEEDS_FULL_SCOPE: ReadonlySet<ClientScreen> = new Set([
  'igst-tracker', 'brc-firc', 'license-tracker', 'checklist', 'risk', 'eu-compliance', 'label-validator',
])

/** The recovery records a client can let their CA add and edit (D-04); all else is read only (D-05). */
const WRITABLE: ReadonlySet<ClientScreen> = new Set(['rodtep', 'igst-tracker', 'brc-firc', 'license-tracker'])

interface Load<T> { status: LoadStatus; data: T | null; error: string | null; retry: () => void }

/** One read, retried on demand. The caller keys the component by client, so data never crosses clients. */
function useLoad<T>(load: () => Promise<T>): Load<T> {
  const [attempt, setAttempt] = useState(0)
  const [done, setDone] = useState<{ attempt: number; data: T | null; error: string | null } | null>(null)
  useEffect(() => {
    let live = true
    load().then(
      data => { if (live) setDone({ attempt, data, error: null }) },
      (e: Error) => { if (live) setDone({ attempt, data: null, error: e.message }) },
    )
    return () => { live = false }
  }, [load, attempt])
  const retry = useCallback(() => setAttempt(a => a + 1), [])
  const current = done?.attempt === attempt ? done : null
  return {
    status: !current ? 'loading' : current.error ? 'failed' : 'ready',
    data: current?.data ?? null,
    error: current?.error ?? null,
    retry,
  }
}

interface Props {
  path: string
  onNavigatePath: (path: string) => void
  ftaMeta?: React.ComponentProps<typeof ShipmentPage>['ftaMeta']
  /** The signed-in user's role in their own firm. Only greys controls; the database decides. */
  myRole?: string
  /** The signed-in user's own firm, whose sign-offs these are. */
  myCompanyId?: string
  /** Whether credits are being charged, so the cost is shown. */
  billingOn?: boolean
  /** Opens the firm's own Buy credits screen. */
  onBuyCredits?: () => void
}

/** Why the screen's write controls are greyed, or null when this user may use them. */
function lockReason(screen: ClientScreen | null, link: ClientLink, myRole: string | undefined): string | null {
  if (screen === null || !WRITABLE.has(screen)) return READ_ONLY
  if (!link.can_write || (link.scope_version ?? 1) < 2) return NOT_ALLOWED
  return myRole === 'owner' || myRole === 'admin' ? null : FIRM_VIEWER
}

export function ClientView({ path, onNavigatePath, ftaMeta, myRole, myCompanyId, billingOn, onBuyCredits }: Props) {
  const parts = clientPathParts(path)
  // A template string, so the React compiler knows it is a value that cannot change under useCallback.
  const clientId = `${parts?.clientId ?? ''}`
  const load = useCallback(() => loadClientLink(clientId), [clientId])
  const link = useLoad(load)

  if (link.status === 'loading') return <PageShell><StateLoading /></PageShell>
  if (link.status === 'failed') {
    return <PageShell><Banner kind="error" text={link.error ?? ''} onRetry={link.retry} retryLabel="Retry loading" /></PageShell>
  }
  if (!link.data || !parts) return <PageShell><p>{NO_ACCESS}</p></PageShell>

  const go = (view: ViewType, shipmentId?: string) => {
    if (isClientScreen(view)) onNavigatePath(clientPath(clientId, view) + (shipmentId ? `?shipment=${encodeURIComponent(shipmentId)}` : ''))
  }

  const reason = lockReason(parts.screen, link.data, myRole)

  return (
    <ReadOnlyScope readOnly={reason !== null} reason={reason ?? undefined}>
      <div style={{ padding: `${ds.spacing.md} ${ds.spacing.lg} 0` }}>
        <p style={{ margin: `0 0 ${ds.spacing.sm}`, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>
          {link.data.client_label}
        </p>
        <ReadOnlyNote />
        <nav aria-label="Client screens" style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm }}>
          {CLIENT_SCREENS.map(screen => (
            <Button
              key={screen}
              size="sm"
              variant={parts.screen === screen ? 'primary' : 'ghost'}
              aria-current={parts.screen === screen ? 'page' : undefined}
              onClick={() => onNavigatePath(clientPath(clientId, screen))}
            >
              {LABELS[screen]}
            </Button>
          ))}
        </nav>
      </div>
      {parts.screen === null ? (
        <PageShell><p>This screen is not part of a client's view.</p></PageShell>
      ) : (
        <ClientScreenBody
          link={link.data} clientId={clientId} screen={parts.screen} shipmentId={parts.shipmentId}
          go={go} onNavigatePath={onNavigatePath} ftaMeta={ftaMeta} myRole={myRole} myCompanyId={myCompanyId}
          billingOn={billingOn} onBuyCredits={onBuyCredits}
        />
      )}
    </ReadOnlyScope>
  )
}

interface BodyProps {
  link: ClientLink
  clientId: string
  screen: ClientScreen
  shipmentId: string | null
  go: (view: ViewType) => void
  onNavigatePath: (path: string) => void
  ftaMeta: Props['ftaMeta']
  myRole?: string
  myCompanyId?: string
  billingOn?: boolean
  onBuyCredits?: () => void
}

function ClientScreenBody({ link, clientId, screen, shipmentId, go, onNavigatePath, ftaMeta, myRole, myCompanyId, billingOn, onBuyCredits }: BodyProps) {
  const full = (link.scope_version ?? 1) >= 2
  const notShared = full ? null : `Not shared yet. ${link.client_label} has not approved wider access.`

  const profileLoad = useLoad(useCallback(() => loadClientProfile(clientId), [clientId]))
  const shipmentsLoad = useLoad(useCallback(() => loadClientShipments(clientId), [clientId]))
  const contextLoad = useLoad(useCallback(
    () => (full ? loadClientContext(clientId) : Promise.resolve({ product: '', countries: [] as CountryCode[] })),
    [clientId, full],
  ))

  if (notShared && NEEDS_FULL_SCOPE.has(screen)) {
    return <PageShell><p>{notShared}</p></PageShell>
  }
  if (profileLoad.status === 'loading' || contextLoad.status === 'loading') return <PageShell><StateLoading /></PageShell>
  const broken = [profileLoad, contextLoad].find(l => l.status === 'failed')
  if (broken || !profileLoad.data || !contextLoad.data) {
    return <PageShell><Banner kind="error" text={broken?.error ?? ''} onRetry={broken?.retry} retryLabel="Retry loading" /></PageShell>
  }

  const profile: CompanyProfile = profileLoad.data
  const { product, countries } = contextLoad.data
  const label = getProductById(product)?.label ?? product
  const shipments: Shipment[] = shipmentsLoad.data ?? []
  // Onboarding's HS choice is not stored: the newest shipment with one, as App does after a reload.
  const hsCode = shipments.find(s => s.hsCode)?.hsCode ?? null
  const openShipment = (id: string | null) => onNavigatePath(clientPath(clientId, 'shipments', id))
  const review = (pick: (item: ReviewItem) => boolean) => (
    <ReviewPanel
      companyId={clientId} side="ca" pick={pick} role={myRole} firmId={myCompanyId}
      scope={link.scope_version ?? 1} clientLabel={link.client_label}
    />
  )
  const below = (node: ReactNode) => <div style={{ padding: `0 ${ds.spacing.lg}` }}>{node}</div>

  switch (screen) {
    case 'dashboard':
      return (
        <ClientHome
          clientId={clientId} product={product} label={label} countries={countries} size={profile.size}
          notShared={notShared} onOpenShipment={openShipment} onNavigate={go}
        />
      )
    case 'shipments':
      if (shipmentId) {
        return (
          <>
            {notShared && <PageShell><Banner kind="info" text={`IGST claims and BRC records show as not linked here. ${notShared}`} /></PageShell>}
            <ShipmentPage
              shipment={shipments.find(s => s.id === shipmentId) ?? null}
              loadStatus={shipmentsLoad.status}
              onRetryLoad={shipmentsLoad.retry}
              companyProfile={profile}
              companyId={clientId}
              onBack={() => openShipment(null)}
              onNavigate={go}
              ftaMeta={ftaMeta}
              readOnly
              review={review(i => i.shipmentId === shipmentId)}
            />
          </>
        )
      }
      return (
        <PageShell>
          <h1 style={{ margin: `0 0 ${ds.spacing.md}`, fontSize: ds.fontSize.display }}>Shipments</h1>
          {link.can_write && full && (myRole === 'owner' || myRole === 'admin') && (
            // The one thing a CA can add here, so the screen's read-only scope does not cover it.
            <ReadOnlyScope>
              <AddClientShipment
                clientId={clientId} product={product} countries={countries}
                billingOn={billingOn} onBuyCredits={onBuyCredits}
                onSaved={id => { shipmentsLoad.retry(); if (id) openShipment(id) }}
              />
            </ReadOnlyScope>
          )}
          {shipmentsLoad.status === 'loading' ? <StateLoading />
            : shipmentsLoad.status === 'failed'
              ? <Banner kind="error" text={shipmentsLoad.error ?? ''} onRetry={shipmentsLoad.retry} retryLabel="Retry loading" />
              : shipments.length === 0 ? <p>No shipments yet.</p>
                : <ShipmentsList shipments={sortShipmentsForList(shipments)} companyProfile={profile} onOpen={openShipment} />}
        </PageShell>
      )
    case 'invoices':
      return (
        <>
          <Invoices companyProfile={profile} companyId={clientId} />
          {full && below(review(i => i.type === 'invoice' && !i.shipmentId))}
        </>
      )
    case 'checklist':
      return (
        <>
          <ClientChecklist clientId={clientId} product={product} label={label} countries={countries} />
          {below(review(i => i.type === 'checklist'))}
        </>
      )
    case 'risk':
      return <ClientRisk clientId={clientId} product={product} label={label} countries={countries} profile={profile} hsCode={hsCode} />
    case 'rodtep':
      return (
        <RoDTEPCalculator
          companyProfile={profile} companyId={clientId} clientView
          onImported={() => {}} onGoHome={() => go('dashboard')} onGoShipments={() => go('shipments')}
        />
      )
    case 'eu-compliance':
      return <EUComplianceForShipment companyId={clientId} companyProfile={profile} onGoShipments={() => go('shipments')} />
    case 'label-validator':
      // allowSave is off: no shipments list is passed, so there is no "Save score in this browser".
      return <LabelValidatorForShipment companyId={clientId} allowSave={false} onGoShipments={() => go('shipments')} />
    case 'igst-tracker':
      return (
        <>
          <IGSTTracker companyId={clientId} canDelete={false} />
          {below(review(i => i.type === 'igst' && !i.shipmentId))}
        </>
      )
    case 'brc-firc':
      return (
        <>
          <BRCFIRCTracker companyId={clientId} canDelete={false} />
          {below(review(i => i.type === 'brc' && !i.shipmentId))}
        </>
      )
    case 'license-tracker':
      return <LicenseTracker companyId={clientId} canDelete={false} />
  }
}

function AddClientShipment({ clientId, product, countries, billingOn, onBuyCredits, onSaved }: {
  clientId: string
  product: string
  countries: CountryCode[]
  billingOn?: boolean
  onBuyCredits?: () => void
  onSaved: (id: string | null) => void
}) {
  const markets = countries.length ? countries : (Object.keys(REGULATORY_DB) as CountryCode[])
  const blank = (): ShipmentFormValues => ({
    name: '', product, description: '', country: countries[0] || '', date: '', hsCode: '', shipmentValue: '', buyerName: '',
  })
  const [values, setValues] = useState<ShipmentFormValues | null>(null)
  const [failure, setFailure] = useState<AddShipmentFailure | null>(null)
  // One id per submission, kept across retries so a lost reply cannot charge twice.
  const requestId = useRef('')
  const saving = useRef(false)
  const valid = !!(values?.name && values.product && values.country && values.date)

  const save = async () => {
    if (!values || !valid || saving.current) return
    saving.current = true
    setFailure(null)
    const result = await createClientShipment(clientId, {
      name: values.name, product: values.product, country: values.country, date: values.date,
      hsCode: values.hsCode || undefined,
      shipmentValue: values.shipmentValue ? parseFloat(values.shipmentValue) : undefined,
      buyerName: values.buyerName || undefined,
    }, requestId.current)
    saving.current = false
    if ('failure' in result) { setFailure(result.failure); return }
    setValues(null)
    onSaved(result.id)
  }

  const message = failure && { kind: 'error' as const, text: failure.text, ...(failure.buyCredits ? { retryLabel: 'Buy credits' } : {}) }
  const buy = failure?.buyCredits ? onBuyCredits : undefined

  return (
    <div style={{ marginBottom: ds.spacing.md }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm }}>
        <Button
          variant="primary" size="sm"
          onClick={() => { requestId.current = crypto.randomUUID(); setFailure(null); setValues(blank()) }}
        >
          Add shipment
        </Button>
        {billingOn && <span style={{ color: ds.colors.textMuted, fontSize: ds.fontSize.caption }}>
          Costs your firm {CREDIT_PRICING.cost.shipment} credits
        </span>}
      </div>
      {message && <Banner {...message} onRetry={buy} />}
      {values && (
        <ShipmentForm
          values={values}
          onChange={update => setValues(v => (v ? update(v) : v))}
          selectedCountries={markets}
          valid={valid}
          hasDraft={false}
          onDiscardDraft={() => {}}
          isProcessingOCR={false}
          isClassifying={false}
          suggestions={[]}
          onPickSuggestion={() => {}}
          sheetMessage={message}
          sheetMessageRetry={buy ?? null}
          onSave={() => void save()}
          onDiscard={() => setValues(null)}
        />
      )}
    </div>
  )
}

interface ClientData { clientId: string; product: string; label: string; countries: CountryCode[] }

function useRisk(product: string, countries: CountryCode[], size: CompanyProfile['size']) {
  const load = useCallback(
    async () => (product && countries.length ? (await fetchBatchRiskScore(product, countries, size)).results : []),
    [product, countries, size],
  )
  return useLoad<unknown[]>(load)
}

function ClientHome({ clientId, product, label, countries, size, notShared, onOpenShipment, onNavigate }: ClientData & {
  size: CompanyProfile['size']
  notShared: string | null
  onOpenShipment: (id: string) => void
  onNavigate: (view: ViewType) => void
}) {
  const risk = useRisk(product, countries, size)
  const alerts = useLoad(useCallback(
    async () => (countries.length ? (await fetchAlerts(countries, [product])).alerts ?? [] : []),
    [product, countries],
  ))
  type Home = React.ComponentProps<typeof ExporterHome>
  return (
    <ExporterHome
      clientView
      notShared={notShared}
      companyId={clientId}
      onOpenShipment={onOpenShipment}
      onNavigate={onNavigate}
      selectedProduct={label}
      selectedCountries={countries}
      riskResults={(risk.data ?? []) as Home['riskResults']}
      alerts={(alerts.data ?? []) as Home['alerts']}
      riskStatus={risk.status}
      alertsStatus={alerts.status}
      onRetryInsights={() => { risk.retry(); alerts.retry() }}
      settingsLoaded
    />
  )
}

function ClientRisk({ clientId, product, label, countries, profile, hsCode }: ClientData & {
  profile: CompanyProfile
  hsCode: string | null
}) {
  const risk = useRisk(product, countries, profile.size)
  return (
    <RiskAnalysis
      selectedProduct={label}
      hsCode={hsCode}
      riskResults={(risk.data ?? []) as Array<RiskResult & { country: CountryCode }>}
      companyProfile={profile}
      companyId={clientId}
      riskStatus={riskStatusFor(countries.length, risk.status, Boolean(product))}
      onRetryLoad={risk.retry}
      selectedMarketCount={countries.length}
    />
  )
}

function ClientChecklist({ clientId, product, label, countries }: ClientData) {
  const items = useLoad(useCallback(
    async () => (product && countries.length
      ? (await fetchChecklist(product, countries[0], undefined, undefined, countries)).items ?? []
      : []),
    [product, countries],
  ))
  const ticks = useChecklistProgress({
    companyId: clientId, countryCode: countries[0] || 'EU', product, enabled: true, readOnly: true,
  })
  type List = React.ComponentProps<typeof Checklist>
  let top: ReactNode = null
  if (ticks.loadState === 'failed') top = <Banner kind="error" text="Couldn't load their saved ticks." onRetry={ticks.reload} />
  else if (items.status === 'failed') top = <Banner kind="error" text="Couldn't load their checklist." onRetry={items.retry} />
  return (
    <>
      {top && <div style={{ padding: `${ds.spacing.md} ${ds.spacing.lg} 0` }}>{top}</div>}
      <Checklist
        selectedProduct={label}
        selectedCountries={countries}
        selectedHsCode={null}
        checklist={(items.data ?? []) as List['checklist']}
        checkedItems={ticks.checkedItems}
        onToggleItem={() => {}}
        onUpdateHsProduct={() => {}}
      />
    </>
  )
}
