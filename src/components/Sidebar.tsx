// ============================================================================
// Sidebar - light surface, one lucide line icon per item, teal active bar (D-09, D-11)
// ============================================================================

import { ShieldCheck } from 'lucide-react'
import { spacing, transition } from '@theme/index'
import { ds } from '@theme/ds'
import type { ViewType } from '@/types'
import { SideNavItem } from './ds/SideNavItem'
import { DsIcon } from './ds/icons'
import { NAV_ICONS } from './ds/icon-map'

type NavItem = { id: ViewType; label: string }

export interface SidebarProps {
  currentView: ViewType | 'settings' | null
  onNavigate: (view: ViewType | 'settings') => void
  alertCount?: number
  isMobile?: boolean
  isOpen?: boolean
  onClose?: () => void
  onLogout?: () => void
  euEnabled?: boolean
  caEnabled?: boolean
  /** Pending accountant (CA) access requests, shown on Settings. */
  settingsBadge?: number
}

// Items that start a new logical group get a thin divider above them.
// Grouping and order are Phase 3 (M2); this only restyles what is there.
const SPACER_BEFORE = new Set<ViewType>(['risk', 'shipments', 'igst-tracker'])

export function Sidebar({
  currentView, onNavigate, alertCount = 0,
  isMobile = false, isOpen = false, onClose, onLogout, euEnabled = false, caEnabled = false,
  settingsBadge = 0,
}: SidebarProps) {
  const isActive = (id: string) => currentView === id

  const handleNavigate = (view: ViewType | 'settings') => {
    onNavigate(view)
    if (isMobile && onClose) onClose()
  }

  const flatItems: NavItem[] = [
    { id: 'dashboard',       label: 'Dashboard' },
    { id: 'checklist',       label: 'My Checklist' },
    { id: 'alerts',          label: 'Regulatory Updates' },
    { id: 'risk',            label: 'Risk Score' },
    { id: 'fta',             label: 'Trade Deals' },
    { id: 'rodtep',          label: 'RoDTEP Recovery' },
    { id: 'shipments',       label: 'Shipments' },
    { id: 'invoices',        label: 'Invoices' },
    { id: 'masters',         label: 'Masters' },
    { id: 'doc-review',      label: 'Document Review' },
    { id: 'contract-review', label: 'Contract Review' },
    ...(euEnabled ? [{ id: 'eu-compliance' as ViewType, label: 'EU Compliance' }] : []),
    ...(caEnabled ? [{ id: 'ca-dashboard' as ViewType, label: 'CA Dashboard' }] : []),
    { id: 'label-validator', label: 'Label Checker' },
    { id: 'igst-tracker',    label: 'IGST Refunds' },
    { id: 'brc-firc',        label: 'BRC / FIRC' },
    { id: 'license-tracker', label: 'AA & EPCG' },
    { id: 'upgrade',         label: 'Upgrade' },
  ]

  const divider = `1px solid ${ds.nav.border}`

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

      {/* Nav items */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {flatItems.map(item => {
          const withDivider = SPACER_BEFORE.has(item.id)
          return (
            <div
              key={item.id}
              style={withDivider ? { marginTop: ds.spacing.sm, paddingTop: ds.spacing.sm, borderTop: divider } : undefined}
            >
              <SideNavItem
                icon={NAV_ICONS[item.id]}
                label={item.label}
                active={isActive(item.id)}
                onClick={() => handleNavigate(item.id)}
                {...(item.id === 'alerts'
                  ? { badge: alertCount, badgeTone: 'danger' as const, badgeTestId: 'alert-badge' }
                  : {})}
              />
            </div>
          )
        })}

        {/* Settings, pinned to the bottom */}
        <div style={{ marginTop: 'auto', paddingTop: ds.spacing.md, borderTop: divider }}>
          <SideNavItem
            icon={NAV_ICONS.settings}
            label="Settings"
            active={isActive('settings')}
            badge={settingsBadge}
            badgeTestId="settings-badge"
            ariaLabel={settingsBadge > 0
              ? `Settings, ${settingsBadge} pending accountant request${settingsBadge === 1 ? '' : 's'}`
              : undefined}
            onClick={() => handleNavigate('settings')}
          />
        </div>
      </div>

      {/* Logout */}
      <div style={{ borderTop: divider, paddingTop: ds.spacing.sm, marginTop: ds.spacing.sm }}>
        <SideNavItem icon={NAV_ICONS.logout} label="Logout" onClick={() => onLogout?.()} />
      </div>
    </nav>
  )
}
