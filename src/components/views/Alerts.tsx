// ============================================================================
// Alerts View - Regulatory alerts with filtering
// ============================================================================

import { useState, useEffect, useRef } from 'react'
import { ds } from '@theme/ds'
import { Badge, type BadgeVariant } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import { EmptyState } from '@/components/ds/EmptyState'
import { CountryChip } from '@/components/ds/Chip'
import { TextField } from '@/components/ds/Field'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { PAGE_TITLES } from '@/components/page-titles'
import { fetchNotificationSettings, sendWhatsAppAlert } from '@/lib/api'
import type { NotificationSettings } from '@/lib/api'
import type { Alert, AlertSeverity } from '@/types'

const FYI_NO_SHIPMENTS = 'You have no open shipments, so these are for information only.'
const FYI_NO_MATCH = 'These do not match any open shipment.'
const DISMISSED_KEY = 'cos_dismissed_alerts'
const PAGE_SIZE = 20

export interface AlertsProps {
  alerts: Alert[]
  activeFilter: 'all' | AlertSeverity
  onFilterChange: (filter: 'all' | AlertSeverity) => void
  /** Opens Settings. When omitted the empty state shows no action. */
  onOpenSettings?: () => void
  /** The user has no open shipment, so the FYI group says why everything is in it. */
  noOpenShipments?: boolean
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

function getDeadlineCountdown(dateStr: string): { label: string; variant: BadgeVariant } | null {
  try {
    const deadline = new Date(dateStr)
    if (isNaN(deadline.getTime())) return null
    const now = new Date()
    const diffMs = deadline.getTime() - now.getTime()
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24))
    if (diffDays < 0) {
      return { label: `${Math.abs(diffDays)}d overdue`, variant: 'danger' }
    }
    const label = diffDays === 0 ? 'Due today' : diffDays === 1 ? '1 day left' : `${diffDays} days left`
    if (diffDays <= 7) return { label, variant: 'danger' }
    if (diffDays <= 30) return { label, variant: 'warning' }
    return { label, variant: 'neutral' }
  } catch {
    return null
  }
}

export function Alerts({ alerts, activeFilter, onFilterChange, onOpenSettings, noOpenShipments }: AlertsProps) {
  const [fyiOpen, setFyiOpen] = useState(false)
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

  // Unmatched alerts sit in their own group; choosing the FYI filter opens it.
  const fyiAlerts = activeAlerts.filter(a => a.fyi)
  const listedAlerts = activeAlerts.filter(a => !a.fyi)
  const showFyi = fyiOpen || activeFilter === 'info'

  // Paginate active alerts
  const visibleAlerts = listedAlerts.slice(0, visibleCount)
  const totalActive = listedAlerts.length
  const showPagination = totalActive > PAGE_SIZE

  const countsStyle: React.CSSProperties = {
    display: 'flex',
    gap: ds.spacing.lg,
    marginBottom: ds.spacing.lg,
    flexWrap: 'wrap',
  }

  const countItemStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: ds.spacing.xs,
  }

  const filterBarStyle: React.CSSProperties = {
    display: 'flex',
    gap: ds.spacing.xs,
    marginBottom: ds.spacing.lg,
    maxWidth: '100%',
    flexWrap: 'wrap',
    boxSizing: 'border-box',
  }

  const alertListStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: ds.spacing.sm,
  }

  const alertCardStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'flex-start',
    gap: ds.spacing.md,
    padding: ds.spacing.md,
    backgroundColor: ds.colors.surface,
    border: `1px solid ${ds.colors.divider}`,
    borderRadius: ds.radius.base,
    minWidth: 0,
    maxWidth: '100%',
    boxSizing: 'border-box',
  }

  const alertContentStyle: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
  }

  const alertHeaderStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: ds.spacing.sm,
    marginBottom: ds.spacing.xs,
    flexWrap: 'wrap',
    minWidth: 0,
  }

  const alertTypeStyle: React.CSSProperties = {
    fontSize: ds.fontSize.caption,
    color: ds.colors.textMuted,
    textTransform: 'capitalize',
  }

  const alertMessageStyle: React.CSSProperties = {
    fontSize: ds.fontSize.body,
    color: ds.colors.text,
    marginBottom: ds.spacing.xs,
    overflowWrap: 'anywhere',
  }

  const linkButtonStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: ds.fontSize.body,
    color: ds.colors.accent,
    padding: 0,
    textDecoration: 'underline',
  }

  const getSeverityVariant = (severity: AlertSeverity) => {
    switch (severity) {
      case 'critical':
        return 'danger' as const
      case 'warning':
        return 'warning' as const
      default:
        return 'neutral' as const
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
          borderColor: isExpanded ? ds.colors.selected : ds.colors.divider,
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
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: ds.spacing.md, width: '100%', minWidth: 0 }}>
          <span><CountryChip code={alert.country} name={alert.countryName} /></span>
          <div style={alertContentStyle}>
            <div style={alertHeaderStyle}>
              <span style={{ fontWeight: ds.fontWeight.strong }}>{alert.countryName}</span>
              <Badge variant={getSeverityVariant(alert.severity)}>
                {getSeverityLabel(alert.severity)}
              </Badge>
            </div>
            {/* Plain-language impact text — always visible, shown first */}
            <div style={{
              fontSize: ds.fontSize.body,
              color: alert.severity === 'critical' ? ds.colors.status.breach.text : alert.severity === 'warning' ? ds.colors.status.needs.text : ds.colors.textMuted,
              marginBottom: ds.spacing.xs,
              lineHeight: ds.lineHeight.body,
              overflowWrap: 'anywhere',
            }}>
              {getImpactText(alert.severity)}
            </div>
            <div style={alertMessageStyle}>{alert.message}</div>
            {!!alert.matchedShipments?.length && (
              <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted, overflowWrap: 'anywhere' }}>
                Matches: {alert.matchedShipments.join(', ')}
              </div>
            )}
          </div>
          {/* Dismiss button */}
          {!isDismissed && (
            <Button write
              variant="ghost"
              size="sm"
              className="tap-44"
              onClick={e => dismissAlert(alert.id, e)}
              title="Dismiss alert"
              aria-label="Dismiss alert"
            >
              ×
            </Button>
          )}
          <span aria-hidden="true" style={{ color: ds.colors.textMuted, flexShrink: 0 }}>{isExpanded ? '▴' : '▾'}</span>
        </div>
        {isExpanded && (
          <div style={{
            width: '100%',
            marginTop: ds.spacing.md,
            paddingTop: ds.spacing.md,
            borderTop: `1px solid ${ds.colors.divider}`,
          }}>
            <div style={{ display: 'flex', gap: ds.spacing.sm, fontSize: ds.fontSize.caption, color: ds.colors.textMuted, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={alertTypeStyle}>Type: {formatAlertType(alert.type)}</span>
              <span>•</span>
              <span>Market: {alert.countryName}</span>
              <span>•</span>
              <span>Date: {alert.date}</span>
              {countdown && (
                <>
                  <span>•</span>
                  <Badge variant={countdown.variant}>{countdown.label}</Badge>
                </>
              )}
            </div>
            {/* WhatsApp send button — only if notifications are configured */}
            {notifSettings?.whatsapp_number && (
              <div style={{ marginTop: ds.spacing.sm }}>
                <Button write
                  variant="secondary"
                  size="sm"
                  className="tap-44"
                  onClick={e => { e.stopPropagation(); handleSendToWhatsApp(alert) }}
                  disabled={waSending.has(alert.id) || waSent.has(alert.id)}
                >
                  {waSent.has(alert.id) ? 'Sent to WhatsApp' : waSending.has(alert.id) ? 'Sending…' : 'Send to WhatsApp'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <PageShell>
      <PageHeader
        title={PAGE_TITLES.alerts}
        action={
          <Button write
            variant="secondary"
            size="md"
            className="tap-44"
            onClick={markAllRead}
            title="Dismiss all visible alerts"
          >
            Mark all read
          </Button>
        }
      />

      {/* Alert Counts */}
      <div style={countsStyle}>
        <div style={countItemStyle}>
          <Badge variant="danger">Urgent</Badge>
          <span data-testid="count-critical">{counts.critical}</span>
        </div>
        <div style={countItemStyle}>
          <Badge variant="warning">Review soon</Badge>
          <span data-testid="count-warning">{counts.warning}</span>
        </div>
        <div style={countItemStyle}>
          <Badge variant="neutral">FYI</Badge>
          <span data-testid="count-info">{counts.info}</span>
        </div>
      </div>

      {/* Search + Filter Bar */}
      <div style={{ marginBottom: ds.spacing.lg }}>
        <div style={{ maxWidth: 420, marginBottom: ds.spacing.sm }}>
          <TextField
            id="alerts-search"
            label="Search alerts"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>
        <div style={filterBarStyle}>
          {filterOptions.map(option => (
            <Button
              key={option.id}
              variant={activeFilter === option.id ? 'primary' : 'secondary'}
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
          title="No regulatory alerts"
          description="We'll notify you when new regulations affecting your selected markets and products are announced. Make sure you've configured your target markets in Settings."
          actionLabel={onOpenSettings ? 'Go to Settings' : undefined}
          onAction={onOpenSettings}
        />
      ) : sortedAlerts.length === 0 ? (
        <p style={{ color: ds.colors.textMuted, fontSize: ds.fontSize.body }}>No {activeFilter} alerts</p>
      ) : (
        <>
          {/* Showing X of Y count (only when paginated) */}
          {showPagination && (
            <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted, marginBottom: ds.spacing.sm }}>
              Showing {Math.min(visibleCount, totalActive)} of {totalActive} alerts
            </div>
          )}

          <div style={alertListStyle}>
            {visibleAlerts.map(alert => renderAlertCard(alert, false))}
          </div>

          {/* Load more */}
          {visibleCount < totalActive && (
            <div style={{ marginTop: ds.spacing.lg }}>
              <Button
                variant="secondary"
                size="sm"
                className="tap-44"
                onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
              >
                Load more
              </Button>
            </div>
          )}

          {fyiAlerts.length > 0 && (
            <div style={{ marginTop: ds.spacing.xl }}>
              <Button
                variant="secondary"
                size="sm"
                className="tap-44"
                aria-expanded={showFyi}
                onClick={() => setFyiOpen(!showFyi)}
              >
                FYI ({fyiAlerts.length})
              </Button>
              <p style={{ color: ds.colors.textMuted, fontSize: ds.fontSize.caption }}>
                {noOpenShipments ? FYI_NO_SHIPMENTS : FYI_NO_MATCH}
              </p>
              {showFyi && (
                <div style={alertListStyle}>
                  {fyiAlerts.map(alert => renderAlertCard(alert, false))}
                </div>
              )}
            </div>
          )}

          {/* Dismissed alerts section */}
          {dismissedCount > 0 && (
            <div style={{ marginTop: ds.spacing.xl }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm, marginBottom: ds.spacing.sm, flexWrap: 'wrap' }}>
                <span style={{ fontSize: ds.fontSize.body, color: ds.colors.textMuted }}>
                  {dismissedCount} dismissed
                </span>
                <button className="tap-44" onClick={() => setShowDismissed(v => !v)} style={linkButtonStyle}>
                  {showDismissed ? 'Hide dismissed' : 'Show dismissed'}
                </button>
                {showDismissed && (
                  <button className="tap-44" onClick={() => setDismissedIds([])} style={{ ...linkButtonStyle, color: ds.colors.textMuted }}>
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
    </PageShell>
  )
}
