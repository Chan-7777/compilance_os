// ============================================================================
// Card Component
//
// Release B-2: every variant is the same flat box (D-02, D-03): a white surface,
// a 1px divider border, a 4px radius and no shadow. The variant prop and
// data-variant stay so no caller changes; "elevated" no longer lifts.
// ============================================================================

import type { ReactNode } from 'react'
import { ds } from '@theme/ds'

export type CardVariant = 'default' | 'outlined' | 'elevated'

export interface CardProps {
  children: ReactNode
  variant?: CardVariant
  className?: string
  style?: React.CSSProperties
}

const FLAT: React.CSSProperties = {
  backgroundColor: ds.colors.surface,
  border: `1px solid ${ds.colors.divider}`,
}

const variantStyles: Record<CardVariant, React.CSSProperties> = {
  default: FLAT,
  outlined: FLAT,
  elevated: FLAT,
}

export function Card({ children, variant = 'default', className = '', style }: CardProps) {
  return (
    <div data-component="card" data-variant={variant} className={className}
      style={{ borderRadius: ds.radius.base, overflow: 'hidden', ...variantStyles[variant], ...style }}>
      {children}
    </div>
  )
}

export interface CardHeaderProps {
  children: ReactNode
  className?: string
  action?: ReactNode
}

export function CardHeader({ children, className = '', action }: CardHeaderProps) {
  return (
    <div data-component="card-header" className={className}
      style={{ padding: `14px ${ds.spacing.lg}`, borderBottom: `1px solid ${ds.colors.divider}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ fontWeight: ds.fontWeight.strong, fontSize: ds.fontSize.body, color: ds.colors.text }}>{children}</div>
      {action && <div style={{ color: ds.colors.textMuted }}>{action}</div>}
    </div>
  )
}

export interface CardTitleProps {
  children: ReactNode
  as?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
  className?: string
}

export function CardTitle({ children, as: Tag = 'h3', className = '' }: CardTitleProps) {
  return (
    <Tag data-component="card-title" className={className}
      style={{ margin: 0, fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>
      {children}
    </Tag>
  )
}

export interface CardContentProps {
  children: ReactNode
  className?: string
  style?: React.CSSProperties
}

export function CardContent({ children, className = '', style }: CardContentProps) {
  return (
    <div data-component="card-content" className={className} style={{ padding: ds.spacing.lg, ...style }}>
      {children}
    </div>
  )
}

export interface CardFooterProps {
  children: ReactNode
  className?: string
}

export function CardFooter({ children, className = '' }: CardFooterProps) {
  return (
    <div data-component="card-footer" className={className}
      style={{ padding: `12px ${ds.spacing.lg}`, borderTop: `1px solid ${ds.colors.divider}`, backgroundColor: ds.colors.surface }}>
      {children}
    </div>
  )
}
