// ============================================================================
// TopBar - Fixed top header with the page title and the account (sign-out) menu
// ============================================================================

import { useEffect, useRef, useState } from 'react'
import { colors, spacing, borderRadius } from '@theme/index'
import type { ViewType } from '@/types'

export interface TopBarProps {
  title: string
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

export function TopBar({ title, userName = 'User', userEmail, isMobile = false, onMenuToggle, onSignOut }: TopBarProps) {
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
    <div style={{
      position: 'fixed', top: 0,
      left: isMobile ? 0 : 228,
      right: 0, height: 56,
      backgroundColor: colors.white,
      borderBottom: `1px solid ${colors.border}`,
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
            width: 32, height: 32, borderRadius: borderRadius.md,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: `1px solid ${colors.border}`, backgroundColor: colors.white,
            color: colors.textMuted, cursor: 'pointer', flexShrink: 0,
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
          </svg>
        </button>
      )}

      {/* Page Title */}
      <h1 style={{ fontSize: isMobile ? '0.9rem' : '1.05rem', fontWeight: 700, color: colors.text, margin: 0, flex: '0 0 auto', letterSpacing: '-0.01em' }}>
        {pageTitle}
      </h1>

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
            width: 32, height: 32, borderRadius: '50%', border: 'none', padding: 0,
            backgroundColor: colors.primary,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: colors.white, fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer',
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
              backgroundColor: colors.white, border: `1px solid ${colors.border}`,
              borderRadius: borderRadius.md, boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
              padding: spacing.xs, zIndex: 200,
            }}
          >
            <div style={{
              padding: `${spacing.xs} ${spacing.sm}`, fontSize: '0.75rem', color: colors.textMuted,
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
                padding: `${spacing.xs} ${spacing.sm}`, border: 'none', borderRadius: borderRadius.sm,
                backgroundColor: 'transparent', color: colors.text, fontSize: '0.8rem',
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
