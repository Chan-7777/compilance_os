import { Lock, type LucideIcon } from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge } from './Badge'
import { DsIcon } from './icons'

// Sidebar item look for Release B-2 (DS-04, D-09, D-11). It is only the look:
// the live Sidebar is not edited here. Hover colours come from the .ds-nav-item
// rule in ds.css, so the active item can keep its own background on hover.

interface SideNavItemProps {
  icon: LucideIcon
  label: string
  active?: boolean
  /** Feature not in the plan: still visible and clickable (it opens the Locked card). */
  locked?: boolean
  /** Shown as a neutral badge when it is a positive number. */
  badge?: number
  onClick: () => void
}

export function SideNavItem({ icon, label, active = false, locked = false, badge, onClick }: SideNavItemProps) {
  return (
    <button
      type="button"
      className="ds-nav-item"
      aria-current={active ? 'page' : undefined}
      title={label}
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: ds.spacing.sm,
        width: '100%',
        minHeight: '44px',
        padding: '0 16px 0 14px',
        border: 'none',
        // The bar is always 2px wide, transparent when inactive, so nothing shifts.
        borderLeft: `2px solid ${active ? ds.colors.accent : 'transparent'}`,
        background: 'transparent',
        fontSize: ds.fontSize.body,
        fontFamily: ds.fontFamily.ui,
        color: active ? ds.colors.accent : ds.colors.text,
        fontWeight: active ? ds.fontWeight.strong : ds.fontWeight.regular,
        cursor: 'pointer',
      }}
    >
      <DsIcon icon={icon} size={20} />
      <span
        style={{
          flex: 1,
          minWidth: 0,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          textAlign: 'left',
        }}
      >
        {label}
      </span>
      {locked && <DsIcon icon={Lock} size={16} />}
      {typeof badge === 'number' && badge > 0 && <Badge variant="neutral">{badge}</Badge>}
    </button>
  )
}
