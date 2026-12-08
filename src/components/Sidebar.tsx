import { useId } from 'react'
import { ShieldCheck } from 'lucide-react'
import { spacing, transition } from '@theme/index'
import { ds } from '@theme/ds'
import type { ViewType } from '@/types'
import { SideNavItem } from './ds/SideNavItem'
import { DsIcon } from './ds/icons'
import { Button } from './ds/Button'
import { NAV_ICONS } from './ds/icon-map'
import { NAV_PINNED, NAV_SECTIONS, type NavItemConfig, type NavSection } from './nav-config'

export interface SidebarProps {
  currentView: ViewType | null
  onNavigate: (view: ViewType) => void
  alertCount?: number
  isMobile?: boolean
  isOpen?: boolean
  onClose?: () => void
  onLogout?: () => void
  euEnabled?: boolean
  caEnabled?: boolean
  /** Pending accountant (CA) access requests, shown on Settings. */
  settingsBadge?: number
  /** The navigation list (default: the one in nav-config). Passing another order reorders the sidebar. */
  sections?: readonly NavSection[]
  /** Items pinned to the bottom, above Logout (default: Settings, Upgrade). */
  pinned?: readonly NavItemConfig[]
  /** Views not in the user's plan: shown with a lock, still clickable (they open the Locked card). */
  lockedViews?: ReadonlySet<ViewType>
  /** Set only for a 'both' account: which side is open, and the switch to the other. */
  mode?: 'exporter' | 'ca'
  onModeChange?: (mode: 'exporter' | 'ca') => void
}

export function Sidebar({
  currentView, onNavigate, alertCount = 0,
  isMobile = false, isOpen = false, onClose, onLogout, euEnabled = false, caEnabled = false,
  settingsBadge = 0,
  sections = NAV_SECTIONS, pinned = NAV_PINNED, lockedViews = new Set<ViewType>(),
  mode = 'exporter', onModeChange,
}: SidebarProps) {
  const headingBase = useId()
  const isActive = (id: string) => currentView === id

  const handleNavigate = (view: ViewType) => {
    onNavigate(view)
    if (isMobile && onClose) onClose()
  }

  const isVisible = (item: NavItemConfig) =>
    item.condition === 'eu-market' ? euEnabled : item.condition === 'ca-account' ? caEnabled : true

  const divider = `1px solid ${ds.nav.border}`

  const renderItem = (item: NavItemConfig) => {
    const locked = lockedViews.has(item.view)
    let extra: { badge?: number; badgeTone?: 'danger'; badgeTestId?: string; ariaLabel?: string } = {}
    if (item.view === 'alerts') extra = { badge: alertCount, badgeTone: 'danger', badgeTestId: 'alert-badge' }
    if (item.view === 'settings') {
      extra = {
        badge: settingsBadge,
        badgeTestId: 'settings-badge',
        ariaLabel: settingsBadge > 0
          ? `Settings, ${settingsBadge} pending accountant request${settingsBadge === 1 ? '' : 's'}`
          : undefined,
      }
    }
    if (locked && !extra.ariaLabel) extra.ariaLabel = `${item.label}, not in your plan`
    return (
      <SideNavItem
        key={item.view}
        icon={NAV_ICONS[item.view]}
        label={item.label}
        active={isActive(item.view)}
        locked={locked}
        onClick={() => handleNavigate(item.view)}
        {...extra}
      />
    )
  }

  const visibleSections = sections
    .map(section => ({ section, items: section.items.filter(isVisible) }))
    .filter(entry => entry.items.length > 0)

  return (
    <nav
      role="navigation"
      aria-label="Main navigation"
      style={{
        width: 228, height: '100vh', position: 'fixed', top: 0,
        left: isMobile ? (isOpen ? 0 : -228) : 0,
        backgroundColor: ds.nav.surface,
        display: 'flex', flexDirection: 'column',
        padding: `${spacing.md} 0`,
        boxSizing: 'border-box',
        overflowY: 'auto',
        zIndex: isMobile ? 200 : 10,
        transition: isMobile ? `left ${transition.slow}` : undefined,
        borderRight: divider,
        fontFamily: ds.fontFamily.ui,
      }}
    >
      {/* Logo: the shield mark and the wordmark, both in the text colour. */}
      <div style={{
        padding: `0 ${ds.spacing.md}`, marginBottom: ds.spacing.lg,
        display: 'flex', alignItems: 'center', gap: ds.spacing.sm, color: ds.colors.text,
      }}>
        <DsIcon icon={ShieldCheck} size={20} />
        <span style={{ fontWeight: ds.fontWeight.strong, fontSize: ds.fontSize.heading }}>
          ComplianceOS
        </span>
      </div>

      {onModeChange && (
        <div role="group" aria-label="Exporter / CA" style={{ display: 'flex', gap: ds.spacing.xs, padding: `0 ${ds.spacing.md}`, marginBottom: ds.spacing.md }}>
          {(['exporter', 'ca'] as const).map(m => (
            <Button
              key={m}
              size="sm"
              fullWidth
              variant={mode === m ? 'primary' : 'secondary'}
              aria-pressed={mode === m}
              onClick={() => { onModeChange(m); if (isMobile && onClose) onClose() }}
            >
              {m === 'ca' ? 'CA' : 'Exporter'}
            </Button>
          ))}
        </div>
      )}

      {/* Grouped items, drawn from the one list in nav-config */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {visibleSections.map(({ section, items }, index) => {
          const headingId = `${headingBase}-${section.id}`
          return (
            <div
              key={section.id}
              role="group"
              aria-labelledby={headingId}
              style={index > 0 ? { marginTop: ds.spacing.sm } : undefined}
            >
              <div
                id={headingId}
                style={{
                  padding: `${ds.spacing.xs} ${ds.spacing.md}`,
                  fontSize: ds.fontSize.caption,
                  fontWeight: ds.fontWeight.strong,
                  color: ds.colors.textMuted,
                }}
              >
                {section.heading}
              </div>
              {items.map(renderItem)}
            </div>
          )
        })}

        {/* Settings and Upgrade, pinned to the bottom */}
        <div style={{ marginTop: 'auto', paddingTop: ds.spacing.md, borderTop: divider }}>
          {pinned.filter(isVisible).map(renderItem)}
        </div>
      </div>

      {/* Logout */}
      <div style={{ borderTop: divider, paddingTop: ds.spacing.sm, marginTop: ds.spacing.sm }}>
        <SideNavItem icon={NAV_ICONS.logout} label="Logout" onClick={() => onLogout?.()} />
      </div>
    </nav>
  )
}
