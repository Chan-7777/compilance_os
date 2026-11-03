import type { CSSProperties, ReactNode } from 'react'
import { ds } from '@theme/ds'
import { badgeTone, type Tone } from './status-tone'

// ds Badge (Release B-1): shows status only, in a status colour, with a word
// (D-05, DS-01). It is never a decorative pill and never teal. Not a live region.

export type BadgeVariant =
  | Tone
  | 'primary'
  | 'default'
  | 'info'
  | 'info-soft'
  | 'success-soft'
  | 'warning-soft'
  | 'danger-soft'
  | 'amber-soft'
  | 'risk-high'
  | 'risk-medium'
  | 'risk-low'

interface BadgeProps {
  children?: ReactNode
  variant?: BadgeVariant
  /**
   * Lets a long sentence wrap over several lines instead of staying on one
   * (a sentence badge on a phone would otherwise push the page sideways).
   * The look comes from .ds-badge[data-wrap] in ds.css; short labels stay on one line.
   */
  wrap?: boolean
}

const LOOK: Record<Tone, { text: string; bg: string; border: string }> = {
  success: ds.colors.status.done,
  warning: ds.colors.status.needs,
  danger: ds.colors.status.breach,
  neutral: ds.colors.status.info,
}

export function Badge({ children, variant = 'neutral', wrap = false }: BadgeProps) {
  // A status colour must never appear without a word.
  if (children === null || children === undefined || children === false || children === '') return null
  const tone = badgeTone(variant)
  const look = LOOK[tone]
  const style: CSSProperties = {
    color: look.text,
    backgroundColor: look.bg,
    border: `1px solid ${look.border}`,
    borderRadius: ds.radius.base,
    padding: '0 8px',
    fontSize: ds.fontSize.caption,
    fontWeight: ds.fontWeight.strong,
  }
  return (
    <span className="ds-badge" data-variant={tone} data-wrap={wrap ? 'true' : undefined} style={style}>
      {children}
    </span>
  )
}
