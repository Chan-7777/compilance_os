// ============================================================================
// Alerts View - Regulatory alerts with filtering
// ============================================================================

import { useState, useEffect, useRef } from 'react'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { EmptyState } from '@/components/EmptyState'
import { CountryChip } from '@/components/ds/Chip'
import { colors, spacing, borderRadius } from '@theme/index'
import { fetchNotificationSettings, sendWhatsAppAlert } from '@/lib/api'
import type { NotificationSettings } from '@/lib/api'
import type { Alert, AlertSeverity } from '@/types'

const DISMISSED_KEY = 'cos_dismissed_alerts'
const PAGE_SIZE = 20

export interface AlertsProps {
  alerts: Alert[]
  activeFilter: 'all' | AlertSeverity
  onFilterChange: (filter: 'all' | AlertSeverity) => void
}

const filterOptions: Array<{ id: 'all' | AlertSeverity; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'critical', label: 'Urgent' },
  { id: 'warning', label: 'Review soon' },
  { id: 'info', label: 'FYI' },
]

function loadDismissed(): number[] {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY)
    return raw ? (JSON.parse(raw) as number[]) : []
  } catch {
    return []
  }
}

function saveDismissed(ids: number[]): void {
  localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids))
}

function getDeadlineCountdown(dateStr: string): { label: string; color: string } | null {
  try {
    const deadline = new Date(dateStr)
    if (isNaN(deadline.getTime())) return null
    const now = new Date()
    const diffMs = deadline.getTime() - now.getTime()
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24))
    if (diffDays < 0) {
      return { label: `${Math.abs(diffDays)}d overdue`, color: colors.risk.high }
    }
    const label = diffDays === 0 ? 'Due today' : diffDays === 1 ? '1 day left' : `${diffDays} days left`
    if (diffDays <= 7) return { label, color: colors.risk.high }
    if (diffDays <= 30) return { label, color: colors.risk.medium }
    return { label, color: colors.textMuted }
  } catch {
    return null
  }
}

export function Alerts({ alerts, activeFilter, onFilterChange }: AlertsProps) {
  const isMobile = useMobile()
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [dismissedIds, setDismissedIds] = useState<number[]>(() => loadDismissed())
  const [showDismissed, setShowDismissed] = useState(false)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  // WhatsApp delivery state
  const [notifSettings, setNotifSettings] = useState<NotificationSettings | null>(null)
  const [waSending, setWaSending] = useState<Set<number>>(new Set())
  const [waSent, setWaSent] = useState<Set<number>>(new Set())
  const autoSentRef = useRef(false)

  useEffect(() => {
    fetchNotificationSettings()
      .then(s => setNotifSettings(s))
      .catch(() => { /* not configured — hide WA buttons */ })
  }, [])

  // Auto-send critical alerts once per session when WA alerts are enabled
  useEffect(() => {
    if (!notifSettings?.whatsapp_alerts || !notifSettings.whatsapp_number || autoSentRef.current) return
    autoSentRef.current = true
    const criticals = alerts.filter(a => a.severity === 'critical')
    criticals.forEach(alert => {
      sendWhatsAppAlert({
        to: notifSettings.whatsapp_number!,
        severity: alert.severity,
        country: alert.countryName,
        message: alert.message,
        date: alert.date,
        alertKey: `${alert.type}:${alert.country}:${alert.date}`,
      }).then(result => {
        // A simulated send never reached WhatsApp, so don't mark it as sent.
        if (!result?.simulated) setWaSent(prev => new Set(prev).add(alert.id))
      }).catch(() => { /* silent — don't interrupt the view */ })
    })
  }, [notifSettings, alerts])

  const handleSendToWhatsApp = async (alert: Alert) => {
    if (!notifSettings?.whatsapp_number) return
    setWaSending(prev => new Set(prev).add(alert.id))
    try {
      const result = await sendWhatsAppAlert({
        to: notifSettings.whatsapp_number,
        severity: alert.severity,
        country: alert.countryName,
        message: alert.message,
        date: alert.date,
        alertKey: `${alert.type}:${alert.country}:${alert.date}`,
      })
      // Sandbox mode logs the message instead of sending it. Showing "sent"
      // there would be a lie the user has no way to check.
      if (!result?.simulated) setWaSent(prev => new Set(prev).add(alert.id))
    } catch {
      // silently ignore — WA send is optional
    } finally {
      setWaSending(prev => { const s = new Set(prev); s.delete(alert.id); return s })
    }
  }

  // Sync dismissedIds to localStorage whenever they change
  useEffect(() => {
    saveDismissed(dismissedIds)
  }, [dismissedIds])

  const dismissAlert = (id: number, e: React.MouseEvent) => {
    e.stopPropagation()
    setDismissedIds(prev => [...prev, id])
    if (expandedId === id) setExpandedId(null)
  }

  const markAllRead = () => {
    const allIds = alerts.map(a => a.id)
    setDismissedIds(allIds)
    setExpandedId(null)
  }

  // Count alerts by severity (all, including dismissed)
  const counts = {
    critical: alerts.filter(a => a.severity === 'critical').length,
    warning: alerts.filter(a => a.severity === 'warning').length,
    info: alerts.filter(a => a.severity === 'info').length,
  }

  // Filter by severity and search
  const filteredAlerts =
    activeFilter === 'all' ? alerts : alerts.filter(a => a.severity === activeFilter)
  const searchedAlerts = searchQuery
    ? filteredAlerts.filter(a =>
      a.message.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.countryName.toLowerCase().includes(searchQuery.toLowerCase())
    )
    : filteredAlerts
  const sortedAlerts = [...searchedAlerts].sort((a, b) => {
    const severityOrder = { critical: 0, warning: 1, info: 2 }
    return severityOrder[a.severity] - severityOrder[b.severity]
  })

  // Split into active vs dismissed
  const activeAlerts = sortedAlerts.filter(a => !dismissedIds.includes(a.id))
  const dismissedAlerts = sortedAlerts.filter(a => dismissedIds.includes(a.id))
  const dismissedCount = dismissedAlerts.length

  // Paginate active alerts
  const visibleAlerts = activeAlerts.slice(0, visibleCount)
  const totalActive = activeAlerts.length
  const showPagination = totalActive > PAGE_SIZE

  const containerStyle: React.CSSProperties = {
    padding: spacing.lg,
    minWidth: 0,
  }

  const headerStyle: React.CSSProperties = {
    marginBottom: spacing.xl,
  }

  const titleRowStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: isMobile ? 'column' : 'row',
    alignItems: isMobile ? 'flex-start' : 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  }

  const titleStyle: React.CSSProperties = {
    fontSize: '1.5rem',
    fontWeight: 700,
    margin: 0,
    color: colors.text,
  }

  const countsStyle: React.CSSProperties = {
    display: 'flex',
    gap: spacing.lg,
    marginBottom: spacing.lg,
    flexWrap: 'wrap',
  }

  const countItemStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.xs,
  }

  const filterBarStyle: React.CSSProperties = {
    display: 'flex',
    gap: spacing.xs,
    marginBottom: spacing.lg,
    padding: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    width: 'fit-content',
    maxWidth: '100%',
    flexWrap: 'wrap',
    boxSizing: 'border-box',
  }

  const alertListStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.md,
  }

  const alertCardStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.white,
    border: `1px solid ${colors.border}`,
    borderRadius: borderRadius.lg,
    minWidth: 0,
    maxWidth: '100%',
    boxSizing: 'border-box',
  }

  const alertIconStyle: React.CSSProperties = {
    fontSize: '1.5rem',
  }

  const alertContentStyle: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
  }

  const alertHeaderStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
    flexWrap: 'wrap',
    minWidth: 0,
  }

  const alertTypeStyle: React.CSSProperties = {
    fontSize: '0.75rem',
    color: colors.textMuted,
    textTransform: 'capitalize',
  }

  const alertMessageStyle: React.CSSProperties = {
    fontSize: '0.875rem',
    color: colors.text,
    marginBottom: spacing.xs,
    overflowWrap: 'anywhere',
  }

  const emptyStyle: React.CSSProperties = {
    textAlign: 'center',
    padding: spacing['2xl'],
    color: colors.textMuted,
  }

  const getSeverityVariant = (severity: AlertSeverity) => {
    switch (severity) {
      case 'critical':
        return 'danger' as const
      case 'warning':
        return 'warning' as const
      default:
        return 'info' as const
    }
  }

  const getSeverityLabel = (severity: AlertSeverity) => {
    switch (severity) {
      case 'critical':
        return 'Urgent'
      case 'warning':
        return 'Review soon'
      default:
        return 'FYI'
    }
  }

  const getImpactText = (severity: AlertSeverity) => {
    switch (severity) {
      case 'critical':
        return 'This affects your next shipment — act now to avoid delays or fines at customs.'
      case 'warning':
        return 'Review within 30 days — this may affect future shipments.'
      default:
        return 'For your awareness — monitor for changes.'
    }
  }

  const formatAlertType = (type: string) => {
    return type.replace(/_/g, ' ')
  }

  const renderAlertCard = (alert: Alert, isDismissed = false) => {
    const isExpanded = expandedId === alert.id
    const countdown = alert.type === 'deadline' ? getDeadlineCountdown(alert.date) : null

    return (
      <div
        key={alert.id}
        style={{
          ...alertCardStyle,
          cursor: 'pointer',
          flexDirection: 'column',
          borderColor: isExpanded ? colors.primary : colors.border,
          opacity: isDismissed ? 0.55 : 1,
        }}
        data-testid="alert-card"
        onClick={() => setExpandedId(isExpanded ? null : alert.id)}
        role="button"
        tabIndex={0}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            setExpandedId(isExpanded ? null : alert.id)
          }
        }}
        aria-expanded={isExpanded}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: spacing.md, width: '100%', minWidth: 0 }}>
          <span style={alertIconStyle}><CountryChip code={alert.country} name={alert.countryName} /></span>
          <div style={alertContentStyle}>
            <div style={alertHeaderStyle}>
              <span style={{ fontWeight: 600 }}>{alert.countryName}</span>
              <Badge
                variant={getSeverityVariant(alert.severity)}
                size="sm"
                data-testid={`severity-${alert.severity}`}
              >
                {getSeverityLabel(alert.severity)}
              </Badge>
            </div>
            {/* Plain-language impact text — always visible, shown first */}
            <div style={{
              fontSize: '0.8rem',
              color: alert.severity === 'critical' ? colors.risk.high : alert.severity === 'warning' ? colors.risk.medium : colors.textMuted,
              fontWeight: 500,
              marginBottom: spacing.xs,
              lineHeight: 1.4,
              overflowWrap: 'anywhere',
            }}>
              {getImpactText(alert.severity)}
            </div>
            <div style={alertMessageStyle}>{alert.message}</div>
          </div>
          {/* Dismiss button */}
          {!isDismissed && (
            <button
              className="tap-44"
              onClick={e => dismissAlert(alert.id, e)}
              title="Dismiss alert"
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: colors.textMuted,
                padding: spacing.xs,
                flexShrink: 0,
              }}
              aria-label="Dismiss alert"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
          <span style={{ display: 'inline-flex', alignItems: 'center', transition: 'transform 0.2s', transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)', flexShrink: 0 }}>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.textMuted }}><polyline points="6 9 12 15 18 9"/></svg>
          </span>
        </div>
        {isExpanded && (
          <div style={{
            width: '100%',
            marginTop: spacing.md,
            paddingTop: spacing.md,
            borderTop: `1px solid ${colors.border}`,
          }}>
            <div style={{ display: 'flex', gap: spacing.sm, fontSize: '0.75rem', color: colors.textMuted, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={alertTypeStyle}>Type: {formatAlertType(alert.type)}</span>
              <span>•</span>
              <span>Market: {alert.countryName}</span>
              <span>•</span>
              <span>Date: {alert.date}</span>
              {countdown && (
                <>
                  <span>•</span>
                  <span style={{
                    fontWeight: 600,
                    color: countdown.color,
                    backgroundColor: `${countdown.color}18`,
                    padding: '1px 6px',
                    borderRadius: borderRadius.sm,
                    fontSize: '0.7rem',
                  }}>
                    {countdown.label}
                  </span>
                </>
              )}
            </div>
            {/* WhatsApp send button — only if notifications are configured */}
            {notifSettings?.whatsapp_number && (
              <div style={{ marginTop: spacing.sm }}>
                <button
                  className="tap-44"
                  onClick={e => { e.stopPropagation(); handleSendToWhatsApp(alert) }}
                  disabled={waSending.has(alert.id) || waSent.has(alert.id)}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                    padding: '4px 10px', borderRadius: borderRadius.md,
                    border: `1px solid ${waSent.has(alert.id) ? colors.status?.success ?? '#22c55e' : '#25D366'}`,
                    backgroundColor: waSent.has(alert.id) ? (colors.surfaces?.successBg ?? '#f0fdf4') : 'transparent',
                    color: waSent.has(alert.id) ? (colors.status?.success ?? '#22c55e') : '#25D366',
                    fontSize: '0.75rem', fontWeight: 500, cursor: waSent.has(alert.id) ? 'default' : 'pointer',
                    opacity: waSending.has(alert.id) ? 0.6 : 1,
                    fontFamily: 'inherit',
                  }}
                >
                  {waSent.has(alert.id) ? (
                    <>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      Sent to WhatsApp
                    </>
                  ) : waSending.has(alert.id) ? (
                    'Sending…'
                  ) : (
                    <>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                      Send to WhatsApp
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <div style={titleRowStyle}>
          <h2 style={titleStyle}>Regulatory Updates</h2>
          <Button
            variant="ghost"
            size="sm"
            className="tap-44"
            onClick={markAllRead}
            title="Dismiss all visible alerts"
          >
            Mark all read
          </Button>
        </div>
      </div>

      {/* Alert Counts */}
      <div style={countsStyle}>
        <div style={countItemStyle}>
          <Badge variant="danger" size="sm">
            Urgent
          </Badge>
          <span data-testid="count-critical">{counts.critical}</span>
        </div>
        <div style={countItemStyle}>
          <Badge variant="warning" size="sm">
            Review soon
          </Badge>
          <span data-testid="count-warning">{counts.warning}</span>
        </div>
        <div style={countItemStyle}>
          <Badge variant="info" size="sm">
            FYI
          </Badge>
          <span data-testid="count-info">{counts.info}</span>
        </div>
      </div>

      {/* Search + Filter Bar */}
      <div style={{ marginBottom: spacing.lg }}>
        <input
          type="text"
          placeholder="Search alerts..."
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          style={{
            width: '100%',
            padding: spacing.sm,
            border: `1px solid ${colors.border}`,
            borderRadius: borderRadius.md,
            fontSize: '0.875rem',
            marginBottom: spacing.sm,
            outline: 'none',
            boxSizing: 'border-box',
          }}
        />
        <div style={filterBarStyle}>
          {filterOptions.map(option => (
            <Button
              key={option.id}
              variant={activeFilter === option.id ? 'primary' : 'ghost'}
              size="sm"
              className="tap-44"
              onClick={() => onFilterChange(option.id)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Alert List */}
      {alerts.length === 0 ? (
        <EmptyState
          icon={
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent }}>
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
          }
          title="No regulatory alerts"
          description="We'll notify you when new regulations affecting your selected markets and products are announced. Make sure you've configured your target markets in Settings."
          actionLabel="Go to Settings"
          onAction={() => window.location.hash = '#settings'}
        />
      ) : sortedAlerts.length === 0 ? (
        <div style={emptyStyle}>
          <p>No {activeFilter} alerts</p>
        </div>
      ) : (
        <>
          {/* Showing X of Y count (only when paginated) */}
          {showPagination && (
            <div style={{ fontSize: '0.8rem', color: colors.textMuted, marginBottom: spacing.sm }}>
              Showing {Math.min(visibleCount, totalActive)} of {totalActive} alerts
            </div>
          )}

          <div style={alertListStyle}>
            {visibleAlerts.map(alert => renderAlertCard(alert, false))}
          </div>

          {/* Load more */}
          {visibleCount < totalActive && (
            <div style={{ textAlign: 'center', marginTop: spacing.lg }}>
              <Button
                variant="ghost"
                size="sm"
                className="tap-44"
                onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
              >
                Load more
              </Button>
            </div>
          )}

          {/* Dismissed alerts section */}
          {dismissedCount > 0 && (
            <div style={{ marginTop: spacing.xl }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm, flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.8rem', color: colors.textMuted }}>
                  {dismissedCount} dismissed
                </span>
                <button
                  className="tap-44"
                  onClick={() => setShowDismissed(v => !v)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    color: colors.accent,
                    padding: 0,
                    textDecoration: 'underline',
                  }}
                >
                  {showDismissed ? 'Hide dismissed' : 'Show dismissed'}
                </button>
                {showDismissed && (
                  <button
                    className="tap-44"
                    onClick={() => setDismissedIds([])}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.8rem',
                      color: colors.textMuted,
                      padding: 0,
                      textDecoration: 'underline',
                    }}
                  >
                    Restore all
                  </button>
                )}
              </div>
              {showDismissed && (
                <div style={alertListStyle}>
                  {dismissedAlerts.map(alert => renderAlertCard(alert, true))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
