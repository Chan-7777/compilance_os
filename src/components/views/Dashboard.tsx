// ============================================================================
// Compliance context: the last section of the exporter home (HOME-05)
// ============================================================================

import { Badge } from '@/components/Badge'
import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { CountryChip } from '@/components/ds/Chip'
import { formatDate } from '@/lib/date'
import { J } from '@/components/JargonTip'
import { colors, spacing, borderRadius, shadow, fontFamily } from '@theme/index'
import { PRODUCT_CATEGORIES } from '@/data/products'
import type { RiskResult, Alert, ViewType, CountryCode } from '@/types'

export type LoadStatus = 'loading' | 'ready' | 'failed'

export interface RodtepEstimate {
  amountInr: number
  turnoverMidpointInr: number
  ratePct: number
  hsCode: string
  /** True when the HS code came from the product category, not the user's own shipment or onboarding choice. */
  hsFromCategory: boolean
}

export interface ComplianceContextProps {
  selectedProduct: string
  selectedCountries: readonly CountryCode[] | CountryCode[]
  riskResults: RiskResult[]
  alerts: Alert[]
  onNavigate: (view: ViewType) => void
  /** False until user_settings has been read; before that the product and markets are in-code defaults. */
  settingsLoaded?: boolean
  /** True when the user_settings read failed: the product and markets are unknown, not the defaults. */
  settingsLoadFailed?: boolean
  /** Re-runs only the user_settings read. */
  onRetrySettingsLoad?: () => void
  riskStatus?: LoadStatus
  alertsStatus?: LoadStatus
  /** Re-runs the risk and alerts fetches. */
  onRetryInsights?: () => void
}

const CBAM_PRODUCTS = ['steel', 'chemicals', 'aluminium', 'cement', 'fertilizer', 'electricity']

const GlobeHandshakeIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/>
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
  </svg>
)
const ShieldIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
)
export function ComplianceContext({ selectedProduct, selectedCountries, riskResults, alerts, onNavigate, settingsLoaded = true, settingsLoadFailed = false, onRetrySettingsLoad, riskStatus = 'ready', alertsStatus = 'ready', onRetryInsights }: ComplianceContextProps) {
  // Risk is computed for the in-code default markets until user_settings loads, so it is not the user's yet.
  const riskLoading = riskStatus === 'loading' || !settingsLoaded
  const riskFailed = riskStatus === 'failed'
  const alertsLoading = alertsStatus === 'loading' || !settingsLoaded
  const alertsFailed = alertsStatus === 'failed'
  const alertList = alertsStatus === 'ready' && settingsLoaded ? alerts : []

  const overallRisk = !riskLoading && !riskFailed && riskResults.length > 0 ? {
    score: Math.round(riskResults.reduce((s, r) => s + r.score, 0) / riskResults.length),
    level: (() => {
      const avg = riskResults.reduce((s, r) => s + r.score, 0) / riskResults.length
      return avg >= 60 ? 'high' : avg >= 30 ? 'medium' : 'low'
    })() as 'high' | 'medium' | 'low',
  } : null

  const criticalAlerts = alertList.filter(a => a.severity === 'critical')
  const productId = PRODUCT_CATEGORIES.find(p => p.label === selectedProduct)?.id || selectedProduct
  // Before user_settings loads, the product and markets are in-code defaults, not the user's choice.
  const showCBAM = settingsLoaded && selectedCountries.includes('EU') && CBAM_PRODUCTS.includes(productId)
  const activeFTACount = settingsLoaded ? selectedCountries.filter(c => ['UAE', 'Japan', 'Australia'].includes(c)).length : 0

  // Derive the single most important action for this user right now
  const priorityAction: { label: string; detail: string; cta: string; view: ViewType; color: string; bg: string } | null = (() => {
    if (criticalAlerts.length > 0) {
      const top = criticalAlerts[0]
      return {
        label: `${top.countryName}: ${top.message.length > 80 ? top.message.slice(0, 80) + '…' : top.message}`,
        detail: 'Regulatory alert — action required before your next shipment',
        cta: 'View alert →',
        view: 'alerts',
        color: colors.surfaces.dangerText,
        bg: colors.surfaces.dangerBg,
      }
    }
    if (showCBAM) {
      return {
        label: 'Your EU export now has a carbon levy',
        detail: 'The EU charges a carbon tax on your product type from Jan 2026. You need emission data from suppliers.',
        cta: 'Set up CBAM compliance →',
        view: 'risk',
        color: colors.surfaces.warningText,
        bg: colors.surfaces.warningBg,
      }
    }
    if (overallRisk?.level === 'high') {
      return {
        label: 'High compliance risk detected',
        detail: 'Your shipment profile has gaps that could cause delays or penalties at customs.',
        cta: 'See what needs fixing →',
        view: 'risk',
        color: colors.surfaces.dangerText,
        bg: colors.surfaces.dangerBg,
      }
    }
    return {
      label: 'Your compliance checklist is ready',
      detail: 'Review what documents and certifications you need for your next shipment.',
      cta: 'Open checklist →',
      view: 'checklist',
      color: colors.surfaces.successText,
      bg: colors.surfaces.successBg,
    }
  })()

  const bigNum: React.CSSProperties = {
    fontSize: '2.25rem', fontWeight: 700, fontFamily: fontFamily.mono, lineHeight: 1.1,
  }

  const tileLabelStyle: React.CSSProperties = {
    fontSize: '0.72rem', fontWeight: 600, color: colors.textMuted,
    textTransform: 'uppercase' as const, letterSpacing: '0.5px',
  }

  return (
    <div>
      <p style={{ color: colors.textMuted, fontSize: '0.875rem', margin: 0, marginBottom: spacing.md }}>
        {settingsLoaded
          ? <>{selectedProduct} · {selectedCountries.length} market{selectedCountries.length !== 1 ? 's' : ''}</>
          : '–'}
      </p>

      {settingsLoadFailed && (
        <Banner kind="error" text="Couldn't load your product and markets." onRetry={onRetrySettingsLoad} />
      )}

      {/* Empty state */}
      {settingsLoaded && (selectedCountries.length === 0 || !selectedProduct) && (
        <EmptyState
          title="Welcome to ComplianceOS"
          description="Set up your profile to see your personalised risk score, compliance checklist, and trade deal savings."
          actionLabel="Get started"
          onAction={() => onNavigate('settings')}
        />
      )}

      {selectedCountries.length > 0 && selectedProduct && (
        <>
          {/* ── Section 1: What to do right now ── */}
          {priorityAction && (
            <div style={{
              padding: spacing.lg,
              backgroundColor: priorityAction.bg,
              borderRadius: borderRadius.lg,
              border: `1px solid ${priorityAction.color}33`,
              borderLeft: `4px solid ${priorityAction.color}`,
              marginBottom: spacing.lg,
            }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.5px', color: priorityAction.color, marginBottom: spacing.xs }}>
                Action needed
              </div>
              <div style={{ fontSize: '1rem', fontWeight: 600, color: colors.text, marginBottom: spacing.xs }}>
                {priorityAction.label}
              </div>
              <div style={{ fontSize: '0.8rem', color: colors.textMuted, marginBottom: spacing.md, lineHeight: 1.5 }}>
                {priorityAction.detail}
              </div>
              <button
                onClick={() => onNavigate(priorityAction.view)}
                style={{
                  padding: '8px 20px', backgroundColor: priorityAction.color, color: colors.white,
                  border: 'none', borderRadius: borderRadius.md, fontSize: '0.875rem',
                  fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                  transition: 'opacity 0.15s ease, transform 0.15s ease',
                }}
                onMouseEnter={e => { e.currentTarget.style.opacity = '0.88' }}
                onMouseLeave={e => { e.currentTarget.style.opacity = '1' }}
              >
                {priorityAction.cta}
              </button>
            </div>
          )}

          {riskFailed && (
            <Banner kind="error" text="Couldn't load risk scores." onRetry={onRetryInsights} />
          )}
          {alertsFailed && (
            <Banner kind="error" text="Couldn't load regulatory updates." onRetry={onRetryInsights} />
          )}

          {/* ── Section 2: Your savings at a glance ── */}
          <div style={{
            display: 'flex', gap: spacing.md, flexWrap: 'wrap' as const,
            marginBottom: spacing.xl,
          }}>
            {/* Trade deals tile */}
            <div
              style={{
                flex: '1 1 180px', padding: spacing.lg,
                backgroundColor: colors.white, borderRadius: borderRadius.lg,
                border: `1px solid ${colors.border}`,
                borderTop: `2px solid ${colors.accent}`,
                boxShadow: shadow.sm,
                transition: 'box-shadow 0.2s ease, transform 0.2s ease',
              }}
             
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
                <span style={tileLabelStyle}><J term="FTA">Trade deals</J> available</span>
                <span style={{ color: activeFTACount > 0 ? colors.accent : colors.textSubtle }}><GlobeHandshakeIcon /></span>
              </div>
              <div style={{ ...bigNum, color: activeFTACount > 0 ? colors.status.success : colors.textMuted }}>
                {!settingsLoaded ? '–' : activeFTACount > 0 ? activeFTACount : '—'}
              </div>
              <div style={{ fontSize: '0.75rem', color: colors.textMuted, marginTop: spacing.xs }}>
                {!settingsLoaded ? '' : activeFTACount > 0 ? 'for your selected markets' : 'No FTAs for current markets'}
              </div>
            </div>

            {/* Risk tile */}
            <div
              style={{
                flex: '1 1 180px', padding: spacing.lg,
                backgroundColor: colors.white, borderRadius: borderRadius.lg,
                border: `1px solid ${colors.border}`,
                borderTop: `2px solid ${overallRisk?.level === 'high' ? colors.risk.high : overallRisk?.level === 'medium' ? colors.risk.medium : overallRisk?.level === 'low' ? colors.risk.low : colors.border}`,
                boxShadow: shadow.sm,
                transition: 'box-shadow 0.2s ease, transform 0.2s ease',
              }}
             
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
                <span style={tileLabelStyle}>Compliance risk</span>
                <span style={{ color: overallRisk?.level === 'high' ? colors.risk.high : overallRisk?.level === 'medium' ? colors.risk.medium : overallRisk?.level === 'low' ? colors.risk.low : colors.textSubtle }}><ShieldIcon /></span>
              </div>
              <div style={{
                ...bigNum,
                color: overallRisk?.level === 'high' ? colors.risk.high
                  : overallRisk?.level === 'medium' ? colors.risk.medium
                  : overallRisk?.level === 'low' ? colors.risk.low
                  : colors.textMuted,
              }}>
                {riskLoading || riskFailed ? '–' : overallRisk ? overallRisk.level.toUpperCase() : '—'}
              </div>
              <div style={{ fontSize: '0.75rem', color: colors.textMuted, marginTop: spacing.xs }}>
                {riskLoading || riskFailed ? '' : overallRisk ? `Score ${overallRisk.score}/100` : 'Run risk analysis'}
              </div>
            </div>
          </div>

          {/* ── Section 3: Recent regulatory updates ── */}
          {alertsLoading && (
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: colors.text, margin: 0, marginBottom: spacing.md }}>
                Recent regulatory updates
              </h3>
              <div style={{ color: colors.textMuted, fontSize: '0.875rem' }}>–</div>
            </div>
          )}
          {alertList.length > 0 && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 600, color: colors.text, margin: 0 }}>
                  Recent regulatory updates
                </h3>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('alerts')}>View all →</Button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' as const, gap: spacing.sm }}>
                {alertList.slice(0, 4).map(alert => (
                  <div
                    key={alert.id}
                    style={{
                      display: 'flex', alignItems: 'center', gap: spacing.sm,
                      padding: `${spacing.sm} ${spacing.md}`,
                      backgroundColor: colors.white,
                      border: `1px solid ${colors.border}`,
                      borderLeft: `3px solid ${alert.severity === 'critical' ? colors.severity.critical : alert.severity === 'warning' ? colors.severity.warning : colors.severity.info}`,
                      borderRadius: borderRadius.md,
                      boxShadow: shadow.sm,
                      fontSize: '0.875rem',
                      cursor: 'pointer',
                      transition: 'box-shadow 0.15s ease, background-color 0.15s ease',
                    }}
                    onClick={() => onNavigate('alerts')}
                    role="button" tabIndex={0}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') onNavigate('alerts') }}
                    onMouseEnter={e => { e.currentTarget.style.backgroundColor = colors.surfaceHover }}
                    onMouseLeave={e => { e.currentTarget.style.backgroundColor = colors.white }}
                  >
                    <span style={{ flexShrink: 0 }}><CountryChip code={alert.country} name={alert.countryName} /></span>
                    <Badge
                      variant={alert.severity === 'critical' ? 'danger-soft' : alert.severity === 'warning' ? 'warning-soft' : 'info-soft'}
                      size="sm"
                    >
                      {alert.severity === 'critical' ? 'Urgent' : alert.severity === 'warning' ? 'Review' : 'Info'}
                    </Badge>
                    <span style={{ flex: 1, color: colors.text, fontSize: '0.8rem' }}>{alert.message}</span>
                    <span style={{ color: colors.textMuted, fontSize: '0.72rem', flexShrink: 0 }}>{formatDate(alert.date)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
