// ============================================================================
// Badge Component
// ============================================================================

import type { CSSProperties, ReactNode } from 'react'
import { ds } from '@theme/ds'
import { badgeTone, type Tone } from './ds/status-tone'

// Release B-2: a badge shows status only, in one of four status tones (D-05).
// Every variant name still compiles and keeps its data-variant, but is mapped to
// a tone by the same UI-SPEC map the ds Badge uses; none is ever teal.

export type BadgeVariant =
  | 'default'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'success-soft'
  | 'warning-soft'
  | 'danger-soft'
  | 'info-soft'
  | 'amber-soft'
  | 'risk-high'
  | 'risk-medium'
  | 'risk-low'

export type BadgeSize = 'sm' | 'md' | 'lg'

export interface BadgeProps {
  children: ReactNode
  variant?: BadgeVariant
  size?: BadgeSize
  className?: string
}

const TONE_LOOK: Record<Tone, { text: string; bg: string; border: string }> = {
  success: ds.colors.status.done,
  warning: ds.colors.status.needs,
  danger: ds.colors.status.breach,
  neutral: ds.colors.status.info,
}

export function Badge({ children, variant = 'default', size = 'md', className = '' }: BadgeProps) {
  const look = TONE_LOOK[badgeTone(variant)]
  // The size prop is kept for callers; every size shares the 20px badge height.
  const baseStyle: CSSProperties = {
    color: look.text,
    backgroundColor: look.bg,
    border: `1px solid ${look.border}`,
    borderRadius: ds.radius.base,
    height: ds.layout.chip,
    padding: '0 8px',
    fontSize: ds.fontSize.caption,
    fontWeight: ds.fontWeight.strong,
  }

  return (
    <span
      role="status"
      data-variant={variant}
      data-size={size}
      className={className ? `ds-badge ${className}` : 'ds-badge'}
      style={baseStyle}
    >
      {children}
    </span>
  )
}
