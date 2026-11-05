// ============================================================================
// ProblemSelector — Phase 5 "What's your problem?" first-visit screen
// Shown once per user session after onboarding completes.
// 4 problem tiles that deep-link directly to the right tool.
// ============================================================================

import { TriangleAlert, ClipboardList, TrendingUp, Truck, type LucideIcon } from 'lucide-react'
import { colors, borderRadius, spacing } from '@theme/index'
import { DsIcon } from '@/components/ds/icons'
import { useMobile } from '@/hooks/useMobile'
import type { ViewType } from '@/types'

interface Problem {
  id: ViewType
  Icon: LucideIcon
  headline: string
  subline: string
  accent: string
  bg: string
}

export function ProblemSelector({ onSelect, onSkip }: { onSelect: (view: ViewType) => void; onSkip: () => void }) {
  const isMobile = useMobile()

  const PROBLEMS: Problem[] = [
    {
      id: 'risk',
      Icon: TriangleAlert,
      headline: 'My shipment is stuck',
      subline: 'Check compliance risk, missing docs, and port holds for your product & market',
      accent: colors.status.error,
      bg: colors.surfaces.dangerBg,
    },
    {
      id: 'checklist',
      Icon: ClipboardList,
      headline: 'My buyer wants documents',
      subline: 'Get a complete document checklist and generate your full doc pack in one click',
      accent: colors.status.pending,
      bg: colors.surfaces.warningBg,
    },
    {
      id: 'fta',
      Icon: TrendingUp,
      headline: "I'm losing margin",
      subline: 'Find duty savings via trade deals, calculate landed cost, and claim RoDTEP rebates',
      accent: colors.status.success,
      bg: colors.surfaces.successBg,
    },
    {
      id: 'shipments',
      Icon: Truck,
      headline: 'I need finance',
      subline: 'Check TReDS eligibility, get ECGC export insurance, and download LC templates',
      accent: colors.accent,
      bg: colors.accentSurface,
    },
  ]

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(15, 26, 46, 0.75)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 300,
      padding: spacing.lg,
    }}>
      <div style={{
        backgroundColor: colors.white,
        borderRadius: borderRadius.xl,
        padding: spacing.xl,
        width: '100%',
        maxWidth: 600,
        boxShadow: '0 24px 64px rgba(0,0,0,0.22)',
      }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: spacing.xl }}>
          <div style={{ display: 'inline-flex', justifyContent: 'center', marginBottom: spacing.sm, color: colors.accent }}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>
          <h2 style={{
            fontSize: '1.4rem',
            fontWeight: 800,
            color: colors.text,
            margin: 0,
            marginBottom: spacing.xs,
          }}>
            What's your problem today?
          </h2>
          <p style={{
            fontSize: '0.875rem',
            color: colors.textMuted,
            margin: 0,
            lineHeight: 1.5,
          }}>
            Jump straight to the right tool — no digging around.
          </p>
        </div>

        {/* Problem tiles */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
          gap: spacing.md,
          marginBottom: spacing.lg,
        }}>
          {PROBLEMS.map(p => (
            <button
              key={p.id}
              onClick={() => onSelect(p.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: spacing.sm,
                padding: spacing.lg,
                border: `2px solid transparent`,
                borderRadius: borderRadius.lg,
                backgroundColor: p.bg,
                cursor: 'pointer',
                textAlign: 'left',
                fontFamily: 'inherit',
                transition: 'all 150ms ease',
                outline: 'none',
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.border = `2px solid ${p.accent}`
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.border = '2px solid transparent'
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: 32, width: 32, borderRadius: borderRadius.md, backgroundColor: colors.white, color: p.accent }}>
                <DsIcon icon={p.Icon} size={20} />
              </span>
              <div>
                <div style={{
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  color: colors.text,
                  marginBottom: '4px',
                  lineHeight: 1.3,
                }}>
                  {p.headline}
                </div>
                <div style={{
                  fontSize: '0.78rem',
                  color: colors.textMuted,
                  lineHeight: 1.5,
                }}>
                  {p.subline}
                </div>
              </div>
              <div style={{
                marginTop: 'auto',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: p.accent,
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}>
                Go →
              </div>
            </button>
          ))}
        </div>

        {/* Skip link */}
        <div style={{ textAlign: 'center' }}>
          <button
            onClick={onSkip}
            style={{
              background: 'none',
              border: `1px solid ${colors.border}`,
              color: colors.textMuted,
              fontSize: '0.875rem',
              cursor: 'pointer',
              fontFamily: 'inherit',
              textDecoration: 'none',
              padding: '10px 20px',
              borderRadius: borderRadius.md,
            }}
          >
            Skip — take me to the dashboard
          </button>
        </div>
      </div>
    </div>
  )
}
