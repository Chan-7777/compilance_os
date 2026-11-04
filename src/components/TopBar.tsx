// ============================================================================
// TopBar - Fixed top header with the page title and the account (sign-out) menu
// ============================================================================

import { useEffect, useRef, useState } from 'react'
import { Menu } from 'lucide-react'
import { colors, spacing } from '@theme/index'
import { ds } from '@theme/ds'
import type { ViewType } from '@/types'
import { DsIcon } from './ds/icons'

export interface TopBarProps {
  title: string
  /**
   * False when the screen's content renders the ds PageHeader, which owns the page h1
   * (D-21): the top bar then shows no title, so the page has exactly one h1.
   */
  titleVisible?: boolean
  userName?: string
  userEmail?: string
  isMobile?: boolean
  onMenuToggle?: () => void
  onSignOut?: () => void | Promise<void>
}

// Exhaustive: adding a ViewType without a title here is a compile error.
const TITLES: Record<ViewType, string> = {
  dashboard: 'Compliance Dashboard',
  risk: 'Compliance Risk Analysis',
  checklist: 'My Compliance Checklist',
  alerts: 'Regulatory Updates',
  fta: 'Trade Deals & Savings',
  shipments: 'Shipments',
  invoices: 'Invoices',
  masters: 'Buyers, Products, Banks & Signatories',
  'doc-review': 'Document Review',
  'ca-dashboard': 'CA Dashboard',
  'label-validator': 'Label Checker',
  settings: 'Settings',
  'eu-compliance': 'EU Compliance',
  rodtep: 'RoDTEP Recovery',
  'igst-tracker': 'IGST Refunds',
  'brc-firc': 'BRC / FIRC',
  'license-tracker': 'AA & EPCG',
  'contract-review': 'Contract Review',
  upgrade: 'Plans',
}

export function TopBar({ title, titleVisible = true, userName = 'User', userEmail, isMobile = false, onMenuToggle, onSignOut }: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const signingOutRef = useRef(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const pageTitle = (TITLES as Record<string, string>)[title] || title

  // Close on Escape or on a press outside the menu container, only while open.
  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [menuOpen])

  const handleSignOut = async () => {
    if (signingOutRef.current) return
    signingOutRef.current = true
    setSigningOut(true)
    try {
      await onSignOut?.()
    } finally {
      signingOutRef.current = false
      setSigningOut(false)
      setMenuOpen(false)
    }
  }

  return (
    <div data-testid="top-bar" style={{
      position: 'fixed', top: 0,
      left: isMobile ? 0 : 228,
      right: 0, height: 56,
      backgroundColor: ds.colors.surface,
      borderBottom: `1px solid ${ds.colors.divider}`,
      display: 'flex', alignItems: 'center',
      padding: `0 ${isMobile ? spacing.md : spacing.xl}`,
      gap: spacing.md,
      zIndex: 100,
    }}>
      {/* Hamburger on mobile */}
      {isMobile && (
        <button
          onClick={onMenuToggle}
          aria-label="Open menu"
          style={{
            width: ds.layout.tap, height: ds.layout.tap, borderRadius: ds.radius.base,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: `1px solid ${ds.colors.divider}`, backgroundColor: ds.colors.surface,
            color: ds.colors.textMuted, cursor: 'pointer', flexShrink: 0,
          }}
        >
          <DsIcon icon={Menu} size={20} />
        </button>
      )}

      {/* Page Title. Hidden where the screen's PageHeader owns the h1 (D-21). */}
      {titleVisible && (
        <h1 style={{
          fontSize: isMobile ? ds.fontSize.body : ds.fontSize.heading,
          fontWeight: ds.fontWeight.strong, color: ds.colors.text,
          margin: 0, flex: '0 0 auto',
        }}>
          {pageTitle}
        </h1>
      )}

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* Avatar: the account menu */}
      <div ref={menuRef} style={{ position: 'relative', flexShrink: 0 }}>
        <button
          type="button"
          aria-label="Account menu"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title={userName}
          onClick={() => setMenuOpen(o => !o)}
          style={{
            width: 32, height: 32, borderRadius: ds.radius.round, border: 'none', padding: 0,
            backgroundColor: colors.primary,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: ds.colors.onAccent, fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, cursor: 'pointer',
            fontFamily: 'inherit',
          }}
        >
          {userName.charAt(0).toUpperCase()}
        </button>
        {menuOpen && (
          <div
            role="menu"
            aria-label="Account"
            style={{
              position: 'absolute', top: 40, right: 0, minWidth: 200, maxWidth: 280,
              backgroundColor: ds.colors.surface, border: `1px solid ${ds.colors.divider}`,
              borderRadius: ds.radius.overlay, boxShadow: ds.shadow.overlay,
              padding: spacing.xs, zIndex: 200,
            }}
          >
            <div style={{
              padding: `${spacing.xs} ${spacing.sm}`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {userEmail || userName}
            </div>
            <button
              type="button"
              role="menuitem"
              disabled={signingOut}
              onClick={handleSignOut}
              style={{
                display: 'block', width: '100%', textAlign: 'left',
                padding: `${spacing.xs} ${spacing.sm}`, border: 'none', borderRadius: ds.radius.base,
                backgroundColor: 'transparent', color: ds.colors.text, fontSize: ds.fontSize.body,
                fontFamily: 'inherit', cursor: signingOut ? 'default' : 'pointer',
                opacity: signingOut ? 0.6 : 1,
              }}
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
