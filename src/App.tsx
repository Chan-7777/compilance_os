// ============================================================================
// ComplianceOS - Main Application
// Phase 2: API-first architecture — all data fetched from FastAPI backend
// ============================================================================

import { ReadOnlyNote, ReadOnlyScope } from '@/components/ds/plan'
import { BrowserRouter, Navigate, matchPath, useLocation, useNavigate } from 'react-router'
import { useState, useMemo, useCallback, useTransition, useEffect, useRef, lazy, Suspense } from 'react'
import { getFTAMeta } from '@/data/fta'
import { Sidebar } from '@/components/Sidebar'
import { NotFound } from '@/components/NotFound'
import { LockedScreen } from '@/components/LockedScreen'
import { isFeatureLocked, lockedViews } from '@/lib/feature-access'
import { HOME_PATH, clientPathParts, isPublicLocation, pathFor, toolPath, viewForPath } from '@/lib/routes'
import { acceptInvite, captureInviteToken, clearInviteToken } from '@/lib/team'
import { ClientView } from '@/components/ca/ClientView'
import { CAHome } from '@/components/ca/CAHome'
import { ReviewPanel } from '@/components/review/ReviewPanel'
import type { ReviewItem } from '@/lib/ca-review'
import { toCompanyProfile, toShipment, withLineHs } from '@/components/ca/client-data'
import { LandingPage } from '@/components/LandingPage'
import { Spinner } from '@/components/Spinner'
import { Onboarding } from '@/components/Onboarding'
import { ProblemSelector } from '@/components/ProblemSelector'
import { TopBar } from '@/components/TopBar'
import { PAGE_HEADER_VIEWS } from '@/components/page-header-views'
import { pageTitle, NOT_FOUND_TITLE } from '@/components/page-titles'
import { Banner, type SaveState } from '@/components/Banner'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { ExporterHome } from '@/components/home/ExporterHome'
import { useMobile } from '@/hooks/useMobile'
import { useChecklistProgress } from '@/hooks/useChecklistProgress'
import { useAccountRole } from '@/hooks/useAccountRole'
import { RolePrompt } from '@/components/RolePrompt'
import { navFor, navViewsInOrder } from '@/components/nav-config'
import type { OnboardingDetails } from '@/components/Onboarding'
import {
  RiskAnalysis,
  Checklist,
  Alerts,
  FTADealsForShipment,
  Shipments,
  LabelValidatorForShipment,
  EUComplianceForShipment,
  Invoices,
  Masters,
  RoDTEPCalculator,
  DocumentReviewForShipment,
  ContractReviewForShipment,
  PublicCBAMChecker,
  IGSTTracker,
  BRCFIRCTracker,
  LicenseTracker,
  Upgrade,
} from '@/components/views'
// Loaded on demand: Settings carries the ~1,000-row DGFT port list.
const Settings = lazy(() => import('@/components/views/Settings').then(m => ({ default: m.Settings })))
import { getProductById } from '@/data'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { classifyAlerts } from '@/lib/alert-match'
import { openShipments, shipmentCategories } from '@/lib/shipment-groups'
import { fetchBatchRiskScore, fetchChecklist, generateAIChecklist, fetchAlerts, fetchRodtepRateDetailed, fetchShipmentLineFigures, loadFTAAgreements } from '@/lib/api'
import {
  creditRefusal, isAlreadySaved, newRequestKey, onCreditRefusal, useCredits, usePaymentReturnPoll,
  type AddShipmentFailure, type CreditRefusal,
} from '@/lib/credits'
import { riskStatusFor } from '@/lib/risk-load'
import { colors, spacing } from '@theme/index'
import { ds } from '@theme/ds'
import type { LoadStatus, RodtepEstimate } from '@/components/views/Dashboard'
import type {
  ViewType,
  CountryCode,
  CompanyProfile,
  Shipment,
  GateStatus,
  Alert,
  AlertSeverity,
  RiskResult,
} from '@/types'

// Check if Supabase is configured
const SUPABASE_ENABLED = !!(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
)

// Default company profile (used when Supabase is not configured)
const DEFAULT_PROFILE: CompanyProfile = {
  name: 'My Company',
  size: 'small',
}

const PAYWALL_ENFORCED = import.meta.env.VITE_ENFORCE_PAYWALL === 'true'

const HIGH_TURNOVER_BANDS = new Set(['₹25–100 Crore', '₹100 Crore+'])
const isHighTurnover = (range?: string) => !!range && HIGH_TURNOVER_BANDS.has(range)

function AppShell() {
  const auth = useAuth()
  const isMobile = useMobile()
  // The one read of what the account has bought. Billing off or signed out makes no call.
  const credits = useCredits(PAYWALL_ENFORCED && !!auth.user)

  // An invite link (/invite#TOKEN): the token is kept through sign-up or sign-in, then the person
  // joins the company BEFORE onboarding. Refusals are shown plainly and the token is dropped (07-12).
  const [inviteToken, setInviteToken] = useState<string | null>(() => captureInviteToken(window.location.pathname, window.location.hash))
  const [inviteError, setInviteError] = useState<string | null>(null)
  useEffect(() => {
    if (!inviteToken || !auth.user || !auth.profile) return
    let cancelled = false
    void acceptInvite(inviteToken).then(res => {
      if (cancelled) return
      clearInviteToken()
      setInviteToken(null)
      if (res.ok) {
        // A full load picks up the new company and role everywhere.
        window.location.replace(HOME_PATH)
      } else {
        setInviteError(res.text)
        window.history.replaceState({}, '', HOME_PATH)
      }
    })
    return () => { cancelled = true }
  }, [inviteToken, auth.user, auth.profile])

  // -------------------------------------------------------------------------
  // Application State
  // -------------------------------------------------------------------------

  // The address bar is the one source of the current screen (D-01); null means no screen has that path.
  const location = useLocation()
  const navigate = useNavigate()
  const currentView: ViewType | null = viewForPath(location.pathname)
  // The shipment id is read from the raw path: viewForPath lower-cases, ids keep their case.
  const openShipmentId = matchPath('/shipments/:id', location.pathname)?.params.id ?? null
  const [, startTransition] = useTransition()
  // The address at which the phone drawer was opened; open only while it is still the address, so any
  // address change (a click, Back) closes it without an effect.
  const [drawerOpenedAt, setDrawerOpenedAt] = useState<string | null>(null)
  const sidebarOpen = drawerOpenedAt === location.pathname
  const setSidebarOpen = useCallback((open: boolean) => setDrawerOpenedAt(open ? location.pathname : null), [location.pathname])

  // Show onboarding to first-time users (no stored product/market selection)
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false)
  // Show problem selector once per login session for users who have completed onboarding
  const [showProblemSelector, setShowProblemSelector] = useState<boolean>(false)
  // Guard against re-running onboarding logic on auth token refreshes (tab switches)
  const settingsLoadedRef = useRef(false)

  const [selectedProduct, setSelectedProduct] = useState<string>('steel')
  const [selectedHsCode, setSelectedHsCode] = useState<string | null>(null)
  const [selectedHsProductName, setSelectedHsProductName] = useState<string | null>(null)
  const [selectedCountries, setSelectedCountries] = useState<CountryCode[]>(['EU', 'UAE'])
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile>(DEFAULT_PROFILE)
  // Checklist ticks: loaded per company, saved with one awaited upsert at a time.
  const {
    checkedItems,
    toggle: toggleChecklistItem,
    saveState: checklistSaveState,
    loadState: checklistLoadState,
    retrySave: retryChecklistSave,
    reload: reloadChecklist,
  } = useChecklistProgress({
    companyId: auth.profile?.company_id ?? null,
    countryCode: selectedCountries[0] || 'EU',
    product: selectedProduct,
    enabled: SUPABASE_ENABLED && !!auth.profile,
  })
  const [activeAlertFilter, setActiveAlertFilter] = useState<'all' | AlertSeverity>('all')

  const [shipments, setShipments] = useState<Shipment[]>([])
  // Tri-state so the Dashboard never reads "not loaded yet" or "load failed" as "no shipments".
  const [shipmentsStatus, setShipmentsStatus] = useState<LoadStatus>(SUPABASE_ENABLED ? 'loading' : 'ready')
  // Tri-state for the user_settings read. Until it is 'ready', product and markets are
  // in-code defaults, not the user's choice; 'failed' is told to the user with Retry.
  const [settingsStatus, setSettingsStatus] = useState<LoadStatus>(SUPABASE_ENABLED ? 'loading' : 'ready')
  const settingsLoaded = settingsStatus === 'ready'
  const shipmentsRequestRef = useRef(0)
  const settingsRequestRef = useRef(0)
  // The HS code actually in play: onboarding's choice if it is still in memory,
  // otherwise the most recent shipment on file.
  const activeHsCode = useMemo(
    () => selectedHsCode || shipments.find(sh => sh.hsCode)?.hsCode || null,
    [selectedHsCode, shipments]
  )

  // Turnover-band guess with its basis, or the reason there is none. Secondary to the unclaimed figure.
  const [rodtepEstimateState, setRodtepEstimateState] = useState<{ estimate: RodtepEstimate | null; note: string | null }>({ estimate: null, note: null })
  const rodtepEstimate = rodtepEstimateState.estimate
  const rodtepEstimateNote = rodtepEstimateState.note
  const [ftaMeta, setFtaMeta] = useState(getFTAMeta())

  // -------------------------------------------------------------------------
  // API-fetched data (replaces static utils from Phase 1)
  // -------------------------------------------------------------------------

  const [riskResults, setRiskResults] = useState<any[]>([])
  const [checklist, setChecklist] = useState<any[]>([])
  // Items the user asked the AI for (1 credit): kept for that HS code and market only.
  const [aiChecklist, setAiChecklist] = useState<{ key: string; items: any[] } | null>(null)
  // The last refusal raised below the screens, shown with its next step.
  const [refusal, setRefusal] = useState<CreditRefusal | null>(null)
  useEffect(() => onCreditRefusal(setRefusal), [])
  // One client_request_id per Add Shipment submission, reused while the same form is retried.
  const addRequestRef = useRef<{ fingerprint: string; key: string } | null>(null)
  const [feedAlerts, setFeedAlerts] = useState<Alert[]>([])
  // Risk and alerts load status is derived from which request last finished: a result
  // counts only if it answers the request now in flight, so a change of product,
  // markets or Retry reads 'loading' until the new answer lands (no stale list shown as fact).
  const [insightsReloadKey, setInsightsReloadKey] = useState(0)
  const onRetryInsights = useCallback(() => setInsightsReloadKey(k => k + 1), [])
  const riskRequestKey = `${selectedProduct}|${selectedCountries.join(',')}|${companyProfile.size}|${insightsReloadKey}`
  // Alerts are fetched for the chosen markets, the open shipments' destinations and India,
  // then classified once against the shipments (D-09, D-11). With no market at all, fetch everything.
  const open = openShipments(shipments)
  const marketKey = [...new Set<string>([...selectedCountries, ...open.map(s => s.country)])].sort().join(',')
  const categoryKey = [...new Set(open.flatMap(shipmentCategories))].sort().join(',')
  const alertsRequestKey = `${categoryKey}|${marketKey}|${insightsReloadKey}`
  const [riskDone, setRiskDone] = useState<{ key: string; failed: boolean } | null>(null)
  const [alertsDone, setAlertsDone] = useState<{ key: string; failed: boolean } | null>(null)
  const riskStatus: LoadStatus = riskDone?.key === riskRequestKey ? (riskDone.failed ? 'failed' : 'ready') : 'loading'
  const feedStatus: LoadStatus = alertsDone?.key === alertsRequestKey ? (alertsDone.failed ? 'failed' : 'ready') : 'loading'
  const alertsStatus: LoadStatus = shipmentsStatus === 'ready' ? feedStatus : shipmentsStatus
  // Without the shipments nothing can be called FYI, so the plain feed shows until they are read.
  const alerts = useMemo(
    () => shipmentsStatus === 'ready' ? classifyAlerts(feedAlerts, shipments) : feedAlerts,
    [feedAlerts, shipments, shipmentsStatus],
  )

  // Pending accountant (CA) access requests, for the badge on Settings.
  // Only owners/admins can answer them (list_incoming_ca_links returns
  // nothing to anyone else).
  // The account role picks the menu and home (CA-03, D-13). It is not a permission: access stays with
  // row-level security. A CA account manages no accountants of its own; a 'both' account still does.
  const account = useAccountRole(auth.profile, SUPABASE_ENABLED && Boolean(auth.profile))
  const { isCaMode, canManageAccountants, saveRole, setMode } = account
  const [pendingCaRequests, setPendingCaRequests] = useState(0)
  const refreshPendingCaRequests = useCallback(async () => {
    if (!canManageAccountants || !auth.profile?.company_id) { setPendingCaRequests(0); return }
    const { data, error } = await supabase.rpc('list_incoming_ca_links')
    // A failed read leaves the badge as it was; the Settings tab shows the error.
    if (error || !data) return
    setPendingCaRequests((data as Array<{ status: string }>).filter(l => l.status === 'pending').length)
  }, [canManageAccountants, auth.profile?.company_id])
  useEffect(() => { refreshPendingCaRequests() }, [refreshPendingCaRequests])

  // Product info (UI labels only — stays client-side)
  const productInfo = useMemo(() => {
    const product = getProductById(selectedProduct)
    return product || { id: selectedProduct, label: selectedProduct, icon: '', hsPrefix: [] }
  }, [selectedProduct])

  // After Razorpay redirects back with ?payment=success the app only asks the
  // server for the balance (every 3 s, up to 60 s). The address never grants or
  // shows anything as paid by itself.
  const [paymentReturn] = useState(() => new URLSearchParams(window.location.search).get('payment') === 'success')
  const paymentStatus = usePaymentReturnPoll(paymentReturn && Boolean(auth.user))
  // Credits arrived: read what the account has bought again so the recovery screens open at once.
  const refreshCredits = credits.refresh
  useEffect(() => {
    if (paymentStatus === 'received') refreshCredits()
  }, [paymentStatus, refreshCredits])
  useEffect(() => {
    if (paymentReturn && auth.user) {
      supabase.auth.refreshSession().then(() => {
        // Remove the query param so a refresh doesn't start the check again
        window.history.replaceState({}, '', window.location.pathname)
      })
    }
  }, [paymentReturn, auth.user])

  // Fetch risk scores from API
  useEffect(() => {
    if (!selectedProduct || selectedCountries.length === 0 || !auth.user) {
      setRiskResults([])
      return
    }

    let cancelled = false

    fetchBatchRiskScore(selectedProduct, selectedCountries, companyProfile.size)
      .then(data => {
        if (!cancelled) {
          setRiskResults(data.results)
          setRiskDone({ key: riskRequestKey, failed: false })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRiskResults([])
          setRiskDone({ key: riskRequestKey, failed: true })
        }
      })

    return () => { cancelled = true }
  }, [selectedProduct, selectedCountries, companyProfile.size, auth.user, riskRequestKey])

  // Fetch checklist from API (local data only: the AI is asked only from the button)
  const checklistAiKey = `${selectedHsCode ?? ''}|${selectedCountries.join(',')}`
  useEffect(() => {
    if (!selectedProduct || selectedCountries.length === 0 || !auth.user) {
      setChecklist([])
      return
    }

    let cancelled = false

    fetchChecklist(
      selectedProduct,
      selectedCountries[0],
      selectedHsCode ?? undefined,
      selectedHsProductName ?? undefined,
      selectedCountries,
      aiChecklist && aiChecklist.key === checklistAiKey ? aiChecklist.items : [],
    )
      .then(data => {
        if (!cancelled) setChecklist(data.items || [])
      })
      .catch(() => {
        if (!cancelled) setChecklist([])
      })

    return () => { cancelled = true }
  }, [selectedProduct, selectedCountries, selectedHsCode, selectedHsProductName, auth.user, aiChecklist, checklistAiKey])

  // Fetch alerts from API
  useEffect(() => {
    if (!auth.user) {
      setFeedAlerts([])
      return
    }

    let cancelled = false
    const markets = marketKey ? [...new Set([...marketKey.split(','), 'IN'])] : []

    fetchAlerts(markets, categoryKey ? categoryKey.split(',') : [])
      .then(data => {
        if (!cancelled) {
          setFeedAlerts(data.alerts || [])
          setAlertsDone({ key: alertsRequestKey, failed: false })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFeedAlerts([])
          setAlertsDone({ key: alertsRequestKey, failed: true })
        }
      })

    return () => { cancelled = true }
  }, [marketKey, categoryKey, auth.user, alertsRequestKey])

  // Compute RoDTEP ₹ entitlement estimate for dashboard
  useEffect(() => {
    const TURNOVER_MIDPOINTS: Record<string, number> = {
      '< ₹1 Crore': 5_000_000,
      '₹1–5 Crore': 30_000_000,
      '₹5–25 Crore': 150_000_000,
      '₹25–100 Crore': 625_000_000,
      '₹100 Crore+': 2_000_000_000,
    }
    const midpoint = companyProfile.turnoverRange ? TURNOVER_MIDPOINTS[companyProfile.turnoverRange] : null
    // Onboarding's HS code lives only in memory, so after a reload fall back to
    // the most recent shipment on file before the product's generic prefix.
    const hsFromCategory = !activeHsCode
    const hsCode = activeHsCode || (productInfo.hsPrefix?.[0] ?? null)
    if (!midpoint || !hsCode) { setRodtepEstimateState({ estimate: null, note: null }); return }
    let cancelled = false
    fetchRodtepRateDetailed(hsCode).then(r => {
      if (cancelled) return
      // 'default' is the 0.5% fallback for an HS code absent from the schedule:
      // not a rate anyone is owed, so no estimate is built from it.
      if (r.matchType === 'default') {
        setRodtepEstimateState({ estimate: null, note: `No RoDTEP rate on file for HS ${hsCode}.` })
      } else if (!(r.rate > 0)) {
        setRodtepEstimateState({ estimate: null, note: `RoDTEP for HS ${hsCode} is not a percentage of value, so no estimate is shown.` })
      } else {
        setRodtepEstimateState({
          estimate: { amountInr: midpoint * (r.rate / 100), turnoverMidpointInr: midpoint, ratePct: r.rate, hsCode, hsFromCategory },
          note: null,
        })
      }
    }).catch(() => { if (!cancelled) setRodtepEstimateState({ estimate: null, note: null }) })
    return () => { cancelled = true }
  }, [activeHsCode, companyProfile.turnoverRange, productInfo.hsPrefix])

  // -------------------------------------------------------------------------
  // Load persisted data from Supabase when authenticated
  // -------------------------------------------------------------------------

  // Show onboarding only when the company has not completed it.
  //
  // The old condition was `auth.user && !auth.profile`, which is a profile-load
  // failure, not a completion state. In exactly that state persistProfile and
  // persistSettings return early, so every answer was discarded. user_settings
  // cannot substitute either: selected_product is NOT NULL DEFAULT 'steel' and
  // the signup trigger inserts a row, so every company looks pre-configured.
  //
  // Depends on primitives, not on auth.user or auth.profile identity. Supabase
  // hands out a new user object on token refresh and tab focus, and re-running
  // then against a profile fetched before onboarding reopened the form.
  const onboardingCompletedRef = useRef(false)
  const profileCompanyId = auth.profile?.company_id
  const companyLoaded = !!auth.profile?.company
  const onboardedAt = (auth.profile?.company as { onboarded_at?: string | null } | null | undefined)?.onboarded_at
  useEffect(() => {
    if (!SUPABASE_ENABLED || auth.loading || !profileCompanyId) return
    // A missing company join is unknown, not "never onboarded".
    if (!companyLoaded) return
    // Finished this session; the cached profile still carries the old null.
    if (onboardingCompletedRef.current) return
    setShowOnboarding(!onboardedAt)
  }, [auth.loading, profileCompanyId, companyLoaded, onboardedAt])

  // Shipments for the signed-in company. Reads both data and error: a failed query
  // is 'failed' (the Dashboard offers Retry), never an empty account. A newer call
  // makes an older response stale, so a slow first answer cannot overwrite a retry.
  const shipmentsCompanyId = auth.profile?.company_id ?? null
  const loadShipments = useCallback(async () => {
    const requestId = ++shipmentsRequestRef.current
    if (!shipmentsCompanyId) {
      // A profile with no company has no shipments: that is "none", not "still loading".
      setShipments([])
      setShipmentsStatus('ready')
      return
    }
    setShipmentsStatus('loading')
    const { data, error } = await supabase
      .from('shipments')
      .select('*')
      .eq('company_id', shipmentsCompanyId)
      .order('created_at', { ascending: false })
    if (requestId !== shipmentsRequestRef.current) return
    if (error) {
      console.error('Failed to load shipments:', error.message)
      setShipmentsStatus('failed')
      return
    }
    setShipments((data ?? []).map(toShipment))
    setShipmentsStatus('ready')

    // Shipments with an issued commercial invoice: HS code of the
    // highest-value line and every distinct line HS for the gate check.
    void fetchShipmentLineFigures((data ?? []).map((s: any) => ({ id: s.id, date: s.date }))).then(fig => {
      if (requestId !== shipmentsRequestRef.current) return
      if (fig.size === 0) return
      setShipments(prev => withLineHs(prev, fig))
    }, () => { /* invoice lines unavailable: single-HS figures stand */ })
  }, [shipmentsCompanyId])

  // The saved product and markets for the signed-in company. PGRST116 (no row) means
  // "no saved settings"; any other error, or a rejected request, is a failed load:
  // it is shown with Retry, and it never applies the localStorage backup or upserts,
  // so a read failure cannot overwrite the user's saved row. A newer call makes an
  // older answer stale, so a slow first answer cannot overwrite a retry.
  const settingsCompanyId = auth.profile?.company_id ?? null
  const settingsUserId = auth.profile?.id ?? null
  const settingsRole = auth.profile?.role ?? null
  const loadSettings = useCallback(async () => {
    if (!settingsCompanyId) {
      // A profile with no company has nothing saved and nothing to save to.
      settingsRequestRef.current += 1
      setSettingsStatus('ready')
      return
    }
    const requestId = ++settingsRequestRef.current
    setSettingsStatus('loading')
    let data: { selected_product?: string | null; selected_countries?: unknown } | null = null
    let error: { code?: string; message?: string } | null = null
    try {
      const res = await supabase
        .from('user_settings')
        .select('*')
        .eq('company_id', settingsCompanyId)
        .single()
      data = res.data
      error = res.error
    } catch (e) {
      if (requestId !== settingsRequestRef.current) return
      console.error('Failed to load product and markets:', e)
      setSettingsStatus('failed')
      return
    }
    if (requestId !== settingsRequestRef.current) return
    if (error && error.code !== 'PGRST116') {
      console.error('Failed to load product and markets:', error.message)
      setSettingsStatus('failed')
      return
    }
    setSettingsStatus('ready')
    const userId = settingsUserId
    if (data && data.selected_product) {
      setSelectedProduct(data.selected_product)
      setSelectedCountries(data.selected_countries as CountryCode[])
      // Backfill the onboarding-done flag so Effect 1 never shows onboarding
      // again on a new browser or after localStorage is cleared.
      localStorage.setItem(`cos_ob_${userId}`, '1')
      // Clean up any stale localStorage backup now that Supabase has the data
      localStorage.removeItem(`cos_sel_${userId}`)
      // The problem selector is shown once, right after onboarding. A
      // returning user goes straight to the dashboard on any browser.
    } else {
      // No saved settings in Supabase — check localStorage backup written during
      // onboarding (happens when auth.profile wasn't loaded yet, so persistSettings
      // returned early without saving to Supabase)
      const savedSel = localStorage.getItem(`cos_sel_${userId}`)
      if (savedSel) {
        try {
          const { product: p, countries: c } = JSON.parse(savedSel) as { product: string; countries: CountryCode[] }
          setSelectedProduct(p)
          setSelectedCountries(c)
          // Profile is now loaded — save to Supabase and clean up the backup.
          // A viewer cannot write (07-08): leave the backup alone and do not try.
          if (settingsRole !== 'viewer') void Promise.resolve(
            supabase
              .from('user_settings')
              .upsert({ company_id: settingsCompanyId, selected_product: p, selected_countries: c }, { onConflict: 'company_id' })
          ).then(() => localStorage.removeItem(`cos_sel_${userId}`), () => {})
        } catch {
          // Corrupt backup. Whether to onboard is decided by companies.onboarded_at.
        }
      } else {
        // No saved settings. Whether to onboard is decided by companies.onboarded_at.
      }
    }
  }, [settingsCompanyId, settingsUserId, settingsRole])

  useEffect(() => {
    if (!SUPABASE_ENABLED || !auth.profile) return
    // Skip re-loading on token refreshes (e.g. browser tab switches) — settings
    // are already in state and re-running this would re-trigger onboarding.
    if (settingsLoadedRef.current) return
    settingsLoadedRef.current = true

    // Load company profile
    if (auth.profile.company) {
      const c = auth.profile.company as any
      setCompanyProfile(toCompanyProfile(c))
    }

    // Load user settings (selected product/countries)
    void loadSettings()

    void loadShipments()

    // Trade agreement status: database first, built-in table as fallback.
    void loadFTAAgreements().then(meta => setFtaMeta(meta))
  }, [auth.profile, loadShipments, loadSettings])

  // -------------------------------------------------------------------------
  // Persist changes to Supabase
  // -------------------------------------------------------------------------

  // Resolves true only when the database returns the written row.
  const persistSettings = useCallback(
    async (product: string, countries: CountryCode[]): Promise<boolean> => {
      if (!SUPABASE_ENABLED || !auth.profile) return false
      const { data: savedRows, error: saveError } = await supabase
        .from('user_settings')
        .upsert(
          {
            company_id: auth.profile.company_id,
            selected_product: product,
            selected_countries: countries,
          },
          { onConflict: 'company_id' }
        )
        .select('company_id')
      if (saveError || !savedRows?.length) {
        console.error('Product and markets were not saved:', saveError?.message ?? 'no row written; check the user_settings policies')
        return false
      }
      return true
    },
    [auth.profile]
  )

  // Resolves true only when the database confirms a changed row; the Settings
  // screen shows "Saved" from this and nothing else.
  const persistProfile = useCallback(
    async (profile: CompanyProfile, markOnboarded = false, caFields?: { account_role?: string; ca_membership_no?: string | null }): Promise<boolean> => {
      if (!SUPABASE_ENABLED || !auth.profile) return false
      const { data: savedRows, error: saveError } = await supabase
        .from('companies')
        .update({
          ...(markOnboarded && { onboarded_at: new Date().toISOString() }),
          ...caFields,
          trade_role: profile.tradeRole ?? null,
          name: profile.name,
          size: profile.size,
          iec: profile.iec,
          gstin: profile.gstin,
          address: profile.address,
          city: profile.city,
          state: profile.state,
          pin: profile.pin,
          state_code: profile.stateCode,
          port_of_loading: profile.portOfLoading,
          designation: profile.designation,
          whatsapp: profile.whatsapp,
          turnover_range: profile.turnoverRange,
          years_exporting: profile.yearsExporting,
          known_regulations: profile.knownRegulations,
          compliance_confidence: profile.complianceConfidence,
          past_compliance_issues: profile.pastComplianceIssues,
          pain_points: profile.painPoints,
        })
        .eq('id', auth.profile.company_id)
        .select('id')
      // Row-level security drops an update with no error when no UPDATE policy
      // matches, so check that a row actually changed.
      if (saveError || !savedRows?.length) {
        console.error('Company profile was not saved:', saveError?.message ?? 'no row updated; check the companies UPDATE policy')
        return false
      }
      return true
    },
    [auth.profile]
  )

  // -------------------------------------------------------------------------
  // Event Handlers
  // -------------------------------------------------------------------------

  const handleOnboardingComplete = useCallback(
    (product: string, countries: CountryCode[], companyDetails?: OnboardingDetails, hsCode?: string, hsProductName?: string) => {
      const accountRole = companyDetails?.accountRole
      const caFields = accountRole && {
        account_role: accountRole,
        ...(accountRole !== 'exporter' && { ca_membership_no: companyDetails?.caMembershipNo ?? null }),
      }
      if (accountRole) saveRole(accountRole)
      // A CA or CHA answers no product or market questions: save the firm and open the CA home.
      if (accountRole === 'ca') {
        onboardingCompletedRef.current = true
        setShowOnboarding(false)
        if (auth.user?.id) localStorage.setItem(`cos_ob_${auth.user.id}`, '1')
        setCompanyProfile(prev => {
          const updated = { ...prev, name: companyDetails?.name || prev.name }
          persistProfile(updated, true, caFields)
          return updated
        })
        startTransition(() => navigate(pathFor('ca-dashboard')))
        return
      }
      setSelectedProduct(product)
      setSelectedCountries(countries)
      if (hsCode) setSelectedHsCode(hsCode)
      if (hsProductName) setSelectedHsProductName(hsProductName)
      onboardingCompletedRef.current = true
      setShowOnboarding(false)
      persistSettings(product, countries)
      // Mark onboarding done in localStorage so it won't reappear if profile row is missing.
      // Also save the selection as a backup — if auth.profile wasn't loaded yet when
      // persistSettings ran (e.g. slow DB trigger), Effect 2 will restore + re-save it.
      if (auth.user?.id) {
        localStorage.setItem(`cos_ob_${auth.user.id}`, '1')
        localStorage.setItem(`cos_sel_${auth.user.id}`, JSON.stringify({ product, countries }))
      }
      if (companyDetails) {
        setCompanyProfile(prev => {
          const updated = {
            ...prev,
            ...(companyDetails.tradeRole && { tradeRole: companyDetails.tradeRole }),
            ...(companyDetails.name && { name: companyDetails.name }),
            ...(companyDetails.iec && { iec: companyDetails.iec }),
            ...(companyDetails.gstin && { gstin: companyDetails.gstin }),
            ...(companyDetails.city && { city: companyDetails.city }),
            ...(companyDetails.designation && { designation: companyDetails.designation }),
            ...(companyDetails.whatsapp && { whatsapp: companyDetails.whatsapp }),
            ...(companyDetails.turnoverRange && { turnoverRange: companyDetails.turnoverRange }),
            ...(companyDetails.yearsExporting && { yearsExporting: companyDetails.yearsExporting }),
            ...(companyDetails.knownRegulations && { knownRegulations: companyDetails.knownRegulations }),
            ...(companyDetails.complianceConfidence !== undefined && { complianceConfidence: companyDetails.complianceConfidence }),
            ...(companyDetails.pastComplianceIssues && { pastComplianceIssues: companyDetails.pastComplianceIssues }),
            ...(companyDetails.painPoints && { painPoints: companyDetails.painPoints }),
          }
          persistProfile(updated, true, caFields)
          return updated
        })
      } else {
        // No details captured, but the form was still completed. Mark it so the
        // user is not asked again.
        setCompanyProfile(prev => {
          persistProfile(prev, true)
          return prev
        })
      }
      if (countries.includes('EU') && isHighTurnover(companyDetails?.turnoverRange)) {
        startTransition(() => navigate(pathFor('eu-compliance')))
      } else {
        setShowProblemSelector(true)
      }
    },
    [persistSettings, persistProfile, auth.user, startTransition, navigate, saveRole]
  )

  const handleProblemSelect = useCallback(
    (view: ViewType) => {
      if (auth.profile) {
        localStorage.setItem(`cos_problem_seen_${auth.profile.company_id}`, '1')
      }
      setShowProblemSelector(false)
      startTransition(() => navigate(pathFor(view)))
    },
    [auth.profile, startTransition, navigate]
  )

  const handleProblemSkip = useCallback(() => {
    if (auth.profile) {
      localStorage.setItem(`cos_problem_seen_${auth.profile.company_id}`, '1')
    }
    setShowProblemSelector(false)
  }, [auth.profile])

  const handleNavigate = useCallback(
    (view: ViewType, shipmentId?: string) => {
      const target = toolPath(view, shipmentId)
      startTransition(() => {
        // A repeat click on the open screen replaces the entry, so Back is not polluted.
        navigate(target, { replace: target === location.pathname + location.search })
      })
    },
    [startTransition, navigate, location.pathname, location.search]
  )

  const handleModeChange = useCallback(
    (mode: 'exporter' | 'ca') => {
      setMode(mode)
      handleNavigate(mode === 'ca' ? 'ca-dashboard' : 'dashboard')
    },
    [setMode, handleNavigate]
  )

  const handleAddShipment = useCallback(
    async (shipment: Omit<Shipment, 'id' | 'status' | 'riskScore'>): Promise<AddShipmentFailure | void> => {
      if (SUPABASE_ENABLED && auth.profile) {
        const insertData: any = {
          company_id: auth.profile.company_id,
          name: shipment.name,
          product: shipment.product,
          country: shipment.country,
          date: shipment.date,
        }
        // One id per submission: a retry of the same form cannot add, or charge for, a second row.
        const fingerprint = JSON.stringify(shipment)
        if (addRequestRef.current?.fingerprint !== fingerprint) addRequestRef.current = { fingerprint, key: newRequestKey() }
        insertData.client_request_id = addRequestRef.current.key
        if (shipment.hsCode) insertData.hs_code = shipment.hsCode
        if (shipment.shipmentValue) {
          insertData.shipment_value = shipment.shipmentValue
          // The form takes the value in INR. Without this the column default
          // ('USD') was stored and every rupee figure read as dollars.
          insertData.value_currency = 'INR'
        }
        if (shipment.buyerName) insertData.buyer_name = shipment.buyerName

        // Cache the RoDTEP rate at insert time so the recovery tracker and CA
        // dashboard see this shipment immediately (they filter on rodtep_rate).
        if (shipment.hsCode) {
          try {
            const r = await fetchRodtepRateDetailed(shipment.hsCode, shipment.date)
            insertData.rodtep_rate = r.rate
            insertData.rodtep_match_type = r.matchType
          } catch { /* rate lookup failure must not block the insert */ }
        }

        const { data, error } = await supabase
          .from('shipments')
          .insert(insertData)
          .select()
          .single()

        if (error && (creditRefusal(error)?.alreadySaved || isAlreadySaved(error))) {
          // The earlier try was saved: show the list as the database has it, no error.
          addRequestRef.current = null
          await loadShipments()
          return
        }
        if (error || !data) {
          // Never show a row the database did not accept: the form stays open
          // with the reason.
          console.error('Shipment insert failed', error)
          return creditRefusal(error) ?? { text: "Couldn't save the shipment. Try again.", buyCredits: false }
        }
        addRequestRef.current = null

        if (data) {
          setShipments(prev => [
            {
              id: data.id,
              name: data.name,
              product: data.product,
              country: data.country,
              date: data.date,
              status: data.status,
              riskScore: data.risk_score,
              hsCode: data.hs_code,
              shipmentValue: data.shipment_value ? parseFloat(data.shipment_value) : undefined,
              valueCurrency: data.value_currency ?? undefined,
              gateStatus: data.gate_status,
              buyerName: data.buyer_name,
              sanctionsRisk: data.sanctions_risk ?? undefined,
            },
            ...prev,
          ])

          // Auto-screen buyer against OFAC sanctions in the background
          if (shipment.buyerName && shipment.buyerName.trim().length > 2) {
            supabase.functions
              .invoke('sanctions-check', { body: { name: shipment.buyerName } })
              .then(({ data: sData }) => {
                if (!sData?.risk_level) return
                const risk = sData.risk_level as 'clear' | 'flag' | 'block'
                // Persist to DB
                supabase
                  .from('shipments')
                  .update({ sanctions_risk: risk })
                  .eq('id', data.id)
                  .then(() => {})
                // Update local state immediately
                setShipments(prev =>
                  prev.map(s => s.id === data.id ? { ...s, sanctionsRisk: risk } : s)
                )
              })
              .catch(() => {})
          }
        }
      } else {
        const newShipment: Shipment = {
          ...shipment,
          id: `ship-${Date.now()}`,
          status: 'pending',
        }
        setShipments(prev => [newShipment, ...prev])
      }
    },
    [auth.profile, loadShipments]
  )

  const handleGenerateChecklist = useCallback(async (requestKey: string) => {
    if (!selectedHsCode) return
    const items = await generateAIChecklist(
      selectedHsCode, selectedHsProductName ?? selectedHsCode, selectedCountries, requestKey,
    )
    setAiChecklist({ key: checklistAiKey, items })
  }, [selectedHsCode, selectedHsProductName, selectedCountries, checklistAiKey])

  const handleSelectShipment = useCallback((_shipmentId: string) => {
    // Expand shipment detail — handled in Shipments view
  }, [])

  // Stores a Pre-Shipment Compliance Gate result on the shipment (Release A-6).
  // Writes only gate_status, on one id, under the user's own RLS scope
  // (company_shipments_update). Row-level security drops an update that matches
  // no policy without an error, so check that a row actually changed.
  const handleGateResult = useCallback(async (id: string, status: GateStatus): Promise<boolean> => {
    if (id.startsWith('local-') || id.startsWith('ship-')) {
      // Never reached the database (offline fallback / demo mode): keep it on screen only.
      setShipments(prev => prev.map(s => s.id === id ? { ...s, gateStatus: status } : s))
      return true
    }
    try {
      const { data, error } = await supabase
        .from('shipments')
        .update({ gate_status: status })
        .eq('id', id)
        .select('id')
      if (error || !data?.length) {
        console.error('Gate result was not saved:', error?.message ?? 'no row updated; check the shipments UPDATE policy')
        return false
      }
    } catch (err) {
      console.error('Gate result was not saved:', err)
      return false
    }
    setShipments(prev => prev.map(s => s.id === id ? { ...s, gateStatus: status } : s))
    return true
  }, [])

  const persistDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Company profile save state for Settings. Every edit and every Retry takes a
  // new sequence number; a result is applied only if its number is still the
  // latest, so a slow older request can never overwrite a newer one's state.
  const [profileSaveState, setProfileSaveState] = useState<SaveState>('idle')
  const profileSaveSeqRef = useRef(0)
  const latestProfileRef = useRef<CompanyProfile | null>(null)

  const runProfileSave = useCallback(
    async (profile: CompanyProfile, seq: number) => {
      let saved = false
      try {
        saved = await persistProfile(profile)
      } catch (err) {
        console.error('Company profile was not saved:', err)
      }
      if (seq === profileSaveSeqRef.current) setProfileSaveState(saved ? 'saved' : 'failed')
    },
    [persistProfile]
  )

  const handleUpdateProfile = useCallback(
    (profile: CompanyProfile) => {
      setCompanyProfile(profile)
      if (!SUPABASE_ENABLED) return
      latestProfileRef.current = profile
      const seq = ++profileSaveSeqRef.current
      setProfileSaveState('saving')
      if (persistDebounceRef.current) clearTimeout(persistDebounceRef.current)
      persistDebounceRef.current = setTimeout(() => { void runProfileSave(profile, seq) }, 600)
    },
    [runProfileSave]
  )

  const retryProfileSave = useCallback(() => {
    const profile = latestProfileRef.current
    if (!profile) return
    if (persistDebounceRef.current) clearTimeout(persistDebounceRef.current)
    const seq = ++profileSaveSeqRef.current
    setProfileSaveState('saving')
    void runProfileSave(profile, seq)
  }, [runProfileSave])

  // Product / target-market save state for Settings, same sequence guard as the
  // company profile: only the newest request may set the state.
  const [settingsSaveState, setSettingsSaveState] = useState<SaveState>('idle')
  const settingsSaveSeqRef = useRef(0)
  const latestSelectionRef = useRef<{ product: string; countries: CountryCode[] } | null>(null)

  const saveSettings = useCallback(
    (product: string, countries: CountryCode[]) => {
      if (!SUPABASE_ENABLED) return
      // A read that failed or is still in flight leaves the in-code defaults in place;
      // saving from them would overwrite the user's saved row (CR-01).
      if (settingsStatus !== 'ready') return
      // A viewer cannot change product or markets (07-08); no write and no error.
      if (auth.profile?.role === 'viewer') return
      latestSelectionRef.current = { product, countries }
      const seq = ++settingsSaveSeqRef.current
      setSettingsSaveState('saving')
      void (async () => {
        let saved = false
        try {
          saved = await persistSettings(product, countries)
        } catch (err) {
          console.error('Product and markets were not saved:', err)
        }
        if (seq === settingsSaveSeqRef.current) setSettingsSaveState(saved ? 'saved' : 'failed')
      })()
    },
    [persistSettings, settingsStatus, auth.profile?.role]
  )

  const retrySettingsSave = useCallback(() => {
    const selection = latestSelectionRef.current
    if (selection) saveSettings(selection.product, selection.countries)
  }, [saveSettings])

  const handleSelectProduct = useCallback(
    (productId: string) => {
      if (settingsStatus !== 'ready') return
      setSelectedProduct(productId)
      saveSettings(productId, selectedCountries)
    },
    [selectedCountries, saveSettings, settingsStatus]
  )

  const handleToggleCountry = useCallback(
    (country: CountryCode) => {
      if (settingsStatus !== 'ready') return
      const updated = selectedCountries.includes(country)
        ? selectedCountries.filter(c => c !== country)
        : [...selectedCountries, country]
      setSelectedCountries(updated)
      saveSettings(selectedProduct, updated)
    },
    [selectedProduct, selectedCountries, saveSettings, settingsStatus]
  )

  // -------------------------------------------------------------------------
  // Keyboard Shortcuts
  // -------------------------------------------------------------------------

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      const viewKeys: Record<string, ViewType> = {
        '1': 'dashboard',
        '2': 'risk',
        '3': 'checklist',
        '4': 'alerts',
        '5': 'fta',
        '6': 'shipments',
      }

      if (viewKeys[e.key]) {
        e.preventDefault()
        handleNavigate(viewKeys[e.key])
      } else if (e.key === ',' || (e.key === 's' && e.metaKey)) {
        if (e.key === 's') e.preventDefault()
        handleNavigate('settings')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleNavigate])

  // -------------------------------------------------------------------------
  // Auth Gate — show login if Supabase is configured but user is not authed
  // -------------------------------------------------------------------------

  // Public pages bypass auth gate
  if (isPublicLocation(location.pathname, location.search)) {
    return <PublicCBAMChecker />
  }

  if (SUPABASE_ENABLED) {
    if (auth.loading || (inviteToken && auth.user)) {
      return (
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            minHeight: '100vh',
            backgroundColor: colors.background,
          }}
        >
          <Spinner />
        </div>
      )
    }

    if (!auth.user) {
      return <LandingPage onSignIn={auth.signIn} onSignUp={auth.signUp} notice={inviteToken ? 'Sign in or create an account with the invited email to join' : undefined} />
    }
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  // Plan enforcement is off unless VITE_ENFORCE_PAYWALL=true. Razorpay is not
  // configured, so every gate led to an upgrade page whose checkout returns 503.
  // With the flag unset, all features and the CA Dashboard are open to everyone.
  // Recovery screens lock only when the server has answered and says nothing was bought. While the
  // answer is loading, or the read failed, they stay open so a paying user never sees a lock; the
  // database refuses recovery writes either way (07-07).
  const recoveryUnlocked = credits.loading || credits.data === null || credits.data.recovery_unlocked === true
  // One map decides which screens are locked (D-09); the Sidebar marks them and the screen
  // switch shows a locked card at the screen's own URL.
  const accessContext = { recoveryUnlocked, paywallEnforced: PAYWALL_ENFORCED }
  const sidebarLocked = lockedViews(accessContext)
  const viewIsLocked = currentView !== null && isFeatureLocked(currentView, accessContext)

  // A client's screens are not limited by either plan (D-01); row-level security still decides access.
  const clientParts = currentView === 'ca-dashboard' ? clientPathParts(location.pathname) : null

  const renderView = () => {
    if (clientParts) {
      return <ClientView key={clientParts.clientId} path={location.pathname} onNavigatePath={p => navigate(p)} ftaMeta={ftaMeta} myRole={auth.profile?.role} myCompanyId={auth.profile?.company_id ?? undefined} billingOn={PAYWALL_ENFORCED} onBuyCredits={() => handleNavigate('upgrade')} />
    }
    // What the accountants said, under the screen it is about. Nothing shows without review data.
    const ownReview = (pick: (item: ReviewItem) => boolean) => auth.profile?.company_id && (
      <div style={{ padding: `0 ${ds.spacing.lg}` }}>
        <ReviewPanel companyId={auth.profile.company_id} side="exporter" role={auth.profile.role} pick={pick} />
      </div>
    )
    if (currentView === null) return <NotFound onHome={() => handleNavigate('dashboard')} />
    if (viewIsLocked) return <LockedScreen view={currentView} onUpgrade={() => handleNavigate('upgrade')} />
    switch (currentView) {
      case 'dashboard':
        return (
          <ExporterHome
            companyId={auth.profile?.company_id ?? null}
            onOpenShipment={id => navigate(`/shipments/${encodeURIComponent(id)}`)}
            selectedProduct={productInfo.label}
            selectedCountries={selectedCountries}
            riskResults={riskResults}
            alerts={alerts}
            onNavigate={handleNavigate}
            settingsLoaded={settingsLoaded}
            settingsLoadFailed={settingsStatus === 'failed'}
            onRetrySettingsLoad={loadSettings}
            riskStatus={riskStatus}
            alertsStatus={alertsStatus}
            onRetryInsights={onRetryInsights}
            rodtepEstimate={rodtepEstimate}
            rodtepEstimateNote={rodtepEstimateNote}
          />
        )
      case 'risk':
        return (
          <RiskAnalysis
            selectedProduct={productInfo.label}
            hsCode={activeHsCode}
            riskResults={riskResults as Array<RiskResult & { country: CountryCode }>}
            companyProfile={companyProfile}
            companyId={auth.profile?.company_id ?? null}
            riskStatus={riskStatusFor(selectedCountries.length, riskStatus, Boolean(selectedProduct))}
            onRetryLoad={onRetryInsights}
            selectedMarketCount={selectedCountries.length}
          />
        )
      case 'checklist':
        return (
          <>
            {(checklistSaveState === 'failed' || checklistLoadState === 'failed') && (
              <div style={{ padding: `${spacing.md} ${spacing.lg} 0` }}>
                {checklistLoadState === 'failed' && (
                  <Banner kind="error" text="Couldn't load your saved ticks." onRetry={reloadChecklist} />
                )}
                {checklistSaveState === 'failed' && (
                  <Banner kind="error" text="Couldn't save your last change." onRetry={retryChecklistSave} />
                )}
              </div>
            )}
            <Checklist
              selectedProduct={selectedHsProductName ? `${selectedHsProductName} (${selectedHsCode})` : productInfo.label}
              selectedCountries={selectedCountries}
              selectedHsCode={selectedHsCode}
              checklist={checklist}
              checkedItems={checkedItems}
              onToggleItem={id => toggleChecklistItem(String(id))}
              onUpdateHsProduct={(hsCode, hsName) => {
                setSelectedHsCode(hsCode ?? null)
                setSelectedHsProductName(hsName ?? null)
              }}
              onOpenSettings={() => handleNavigate('settings')}
              onGenerateAi={handleGenerateChecklist}
              aiGenerated={aiChecklist?.key === checklistAiKey}
            />
            {ownReview(i => i.type === 'checklist')}
          </>
        )
      case 'alerts':
        return (
          <Alerts
            alerts={alerts}
            activeFilter={activeAlertFilter}
            onFilterChange={setActiveAlertFilter}
            onOpenSettings={() => handleNavigate('settings')}
            noOpenShipments={shipmentsStatus === 'ready' && open.length === 0}
          />
        )
      case 'fta':
        return (
          <FTADealsForShipment
            companyId={auth.profile?.company_id ?? null}
            onGoShipments={() => handleNavigate('shipments')}
            ftaMeta={ftaMeta}
          />
        )
      case 'shipments':
        return (
          <Shipments
            myRole={auth.profile?.role}
            shipments={shipments}
            selectedProduct={selectedProduct}
            selectedCountries={selectedCountries}
            companyProfile={companyProfile}
            checkedItems={checkedItems}
            onAddShipment={handleAddShipment}
            onSelectShipment={handleSelectShipment}
            onGateResult={handleGateResult}
            loadStatus={shipmentsStatus}
            onRetryLoad={() => { void loadShipments() }}
            openShipmentId={openShipmentId}
            onOpenShipment={id => navigate(id ? `/shipments/${encodeURIComponent(id)}` : pathFor('shipments'))}
            onNavigate={handleNavigate}
            companyId={auth.profile?.company_id ?? null}
            lockedViews={sidebarLocked}
            onUpgrade={() => handleNavigate('upgrade')}
            ftaMeta={ftaMeta}
          />
        )
      case 'settings':
        return (
          <Suspense fallback={<Spinner />}>
          <Settings
            companyProfile={companyProfile}
            selectedProduct={selectedProduct}
            selectedCountries={selectedCountries}
            onUpdateProfile={handleUpdateProfile}
            profileSaveState={profileSaveState}
            onRetryProfileSave={retryProfileSave}
            settingsSaveState={settingsSaveState}
            onRetrySettingsSave={retrySettingsSave}
            settingsLoaded={settingsLoaded}
            settingsLoadFailed={settingsStatus === 'failed'}
            onRetrySettingsLoad={loadSettings}
            onSelectProduct={handleSelectProduct}
            onToggleCountry={handleToggleCountry}
            onNavigateToDashboard={() => handleNavigate('dashboard')}
            canManageAccountants={canManageAccountants}
            onAccountantAccessChange={refreshPendingCaRequests}
            team={auth.profile ? {
              myId: auth.profile.id,
              myRole: auth.profile.role,
              billingOn: PAYWALL_ENFORCED,
              everBought: credits.data?.ever_bought,
              onBuyCredits: () => handleNavigate('upgrade'),
            } : undefined}
            accountRole={account.role && auth.profile && (auth.profile.role === 'owner' || auth.profile.role === 'admin')
              ? { companyId: auth.profile.company_id, role: account.role, onSaved: saveRole }
              : undefined}
          />
          </Suspense>
        )
      case 'label-validator':
        return (
          <LabelValidatorForShipment
            companyId={auth.profile?.company_id ?? null}
            onGoShipments={() => handleNavigate('shipments')}
          />
        )
      case 'eu-compliance':
        return (
          <EUComplianceForShipment
            companyId={auth.profile?.company_id ?? null}
            companyProfile={companyProfile}
            onGoShipments={() => handleNavigate('shipments')}
          />
        )
      case 'invoices':
        return (
          <>
            <Invoices
              companyProfile={companyProfile}
              companyId={auth.profile?.company_id ?? null}
            />
            {ownReview(i => i.type === 'invoice')}
          </>
        )
      case 'masters':
        return (
          <Masters companyId={auth.profile?.company_id ?? null} />
        )
      case 'rodtep':
        return (
          <RoDTEPCalculator
            companyProfile={companyProfile}
            companyId={auth.profile?.company_id ?? null}
            onImported={() => { void loadShipments() }}
            onGoHome={() => handleNavigate('dashboard')}
            onGoShipments={() => handleNavigate('shipments')}
            recoveryLocked={PAYWALL_ENFORCED && !recoveryUnlocked}
            onBuyCredits={() => handleNavigate('upgrade')}
          />
        )
      case 'doc-review':
        return (
          <DocumentReviewForShipment
            companyId={auth.profile?.company_id ?? null}
            companyProfile={companyProfile}
            onGoShipments={() => handleNavigate('shipments')}
          />
        )
      case 'ca-dashboard':
        // Not gated by the role: a first-time accountant has no link yet and must reach the request form
        // (D-06 first-request gap, owner to confirm). Reading a client's data still needs an accepted link
        // under row-level security.
        return <CAHome companyId={auth.profile?.company_id ?? null} onNavigatePath={p => navigate(p)} onLinksChange={account.refreshCaLinks} canManageLinks={auth.profile?.role !== 'viewer'} />
      case 'igst-tracker':
        return (
          <>
            <IGSTTracker companyId={auth.profile?.company_id ?? null} />
            {ownReview(i => i.type === 'igst')}
          </>
        )
      case 'brc-firc':
        return (
          <>
            <BRCFIRCTracker companyId={auth.profile?.company_id ?? null} />
            {ownReview(i => i.type === 'brc')}
          </>
        )
      case 'license-tracker':
        return <LicenseTracker companyId={auth.profile?.company_id ?? null} />
      case 'contract-review':
        return (
          <ContractReviewForShipment
            companyId={auth.profile?.company_id ?? null}
            onGoShipments={() => handleNavigate('shipments')}
          />
        )
      case 'upgrade':
        return (
          <Upgrade onNavigate={handleNavigate} teamRole={auth.profile?.role} />
        )
      default:
        return null
    }
  }

  // The bare root goes to the Dashboard. Target = constant + current query/hash only (T-03-02).
  if (location.pathname === '/') {
    return <Navigate to={{ pathname: HOME_PATH, search: location.search, hash: location.hash }} replace />
  }

  // In CA mode the exporter screens are not offered: their addresses open the CA home.
  const nav = navFor(isCaMode ? 'ca' : 'exporter')
  if (isCaMode && currentView !== null && !navViewsInOrder(nav.sections, nav.pinned).includes(currentView)) {
    return <Navigate to={pathFor('ca-dashboard')} replace />
  }

  // Asked once of an owner or admin whose onboarded company has no role yet (D-14). Strictly
  // null: a profile without the column at all is not asked.
  const askRole = SUPABASE_ENABLED && !showOnboarding && !showProblemSelector && account.role === null &&
    auth.profile?.company?.account_role === null && Boolean(onboardedAt) && canManageAccountants

  const content = renderView()
  // The page owns its h1 (and the top bar drops its title) for Not found, a locked screen and any
  // screen that renders the ds PageHeader (one h1, D-21).
  const pageOwnsTitle = currentView === null || viewIsLocked || clientParts !== null || PAGE_HEADER_VIEWS.has(currentView)

  return (
    <div
      style={{ display: 'flex', minHeight: '100vh', backgroundColor: colors.background }}
      data-testid="app-container"
    >
      {/* Onboarding overlay for first-time users */}
      {showOnboarding && (
        <Onboarding onComplete={handleOnboardingComplete} />
      )}

      {/* Problem selector — shown once per session after onboarding or on first login */}
      {!showOnboarding && showProblemSelector && (
        <ProblemSelector onSelect={handleProblemSelect} onSkip={handleProblemSkip} />
      )}

      {askRole && auth.profile && (
        <RolePrompt companyId={auth.profile.company_id} holdsCaLinks={account.legacyCaLinks} onSaved={account.saveRole} />
      )}

      <TopBar
        title={currentView ?? ''}
        titleVisible={!pageOwnsTitle}
        isMobile={isMobile}
        onMenuToggle={() => setSidebarOpen(!sidebarOpen)}
        userName={auth.user?.email || companyProfile.name || 'User'}
        userEmail={auth.user?.email ?? undefined}
        onSignOut={() => auth.signOut()}
      />

      {/* Mobile overlay backdrop */}
      {isMobile && sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: 'fixed', inset: 0,
            backgroundColor: `${ds.colors.scrim}80`,
            zIndex: 150,
          }}
        />
      )}

      <Sidebar
        currentView={currentView}
        onNavigate={handleNavigate}
        alertCount={alerts.filter(a => a.severity === 'critical').length}
        isMobile={isMobile}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onLogout={() => auth.signOut()}
        euEnabled={selectedCountries.includes('EU')}
        caEnabled={account.legacyCaLinks}
        sections={nav.sections}
        pinned={nav.pinned}
        mode={account.mode}
        onModeChange={account.role === 'both' ? handleModeChange : undefined}
        lockedViews={sidebarLocked}
        settingsBadge={pendingCaRequests}
      />
      <main
        style={{ flex: 1, marginLeft: isMobile ? 0 : '232px', marginTop: '56px', overflow: 'auto', overflowX: 'hidden', paddingBottom: '24px', maxWidth: '100vw' }}
        data-testid="main-content"
      >
        <>
          {(paymentStatus === 'received' || paymentStatus === 'pending') && (
            <div style={{ padding: `${spacing.md} ${spacing.lg} 0` }}>
              <Banner
                kind={paymentStatus === 'received' ? 'ok' : 'info'}
                text={paymentStatus === 'received' ? 'Payment received - credits added' : 'Payment is being confirmed; credits will appear shortly'}
              />
            </div>
          )}
          {inviteError && (
            <div style={{ padding: `${spacing.md} ${spacing.lg} 0` }}>
              <Banner kind="error" text={inviteError} onRetry={() => setInviteError(null)} retryLabel="Dismiss" />
            </div>
          )}
          {refusal && refusal.text && (
            <div style={{ padding: `${spacing.md} ${spacing.lg} 0` }}>
              <Banner
                kind="error"
                text={refusal.text}
                onRetry={refusal.buyCredits ? () => { setRefusal(null); handleNavigate('upgrade') } : refusal.settings ? () => { setRefusal(null); handleNavigate('settings') } : () => setRefusal(null)}
                retryLabel={refusal.buyCredits ? 'Buy credits' : refusal.settings ? 'Settings' : 'Dismiss'}
              />
            </div>
          )}
          <ReadOnlyScope readOnly={auth.profile?.role === 'viewer'}>
            {auth.profile?.role === 'viewer' && <div style={{ padding: `${spacing.md} ${spacing.lg} 0` }}><ReadOnlyNote /></div>}
            <ErrorBoundary key={currentView ?? 'not-found'} label={currentView ?? 'not-found'} title={currentView === null ? NOT_FOUND_TITLE : pageOwnsTitle ? pageTitle(currentView) : undefined}>
              {content}
            </ErrorBoundary>
          </ReadOnlyScope>
          <div style={{ padding: '12px 24px 0', fontSize: ds.fontSize.caption, color: colors.textMuted, borderTop: `1px solid ${colors.border}`, marginTop: '24px' }}>
            ComplianceOS provides informational guidance only — not legal, tax, or trade advice. Always consult a qualified professional.
          </div>
        </>
      </main>
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}

export default App
