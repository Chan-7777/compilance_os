// ============================================================================
// Button Component
// ============================================================================

import type { ReactNode, ButtonHTMLAttributes, CSSProperties } from 'react'
import { ds } from '@theme/ds'

// Release B-2: the live Button takes the approved look from the ds tokens. Props,
// data-variant (as passed), data-size, data-loading and native disabled while
// loading are unchanged. Flat: no shadow, no lift. The height comes from the
// .ds-btn rule in ds.css by data-size (32, 36, 44px; 44px on phones).

export type ButtonVariant = 'primary' | 'cta' | 'secondary' | 'outline' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
  fullWidth?: boolean
  leftIcon?: ReactNode
  rightIcon?: ReactNode
}

type CanonicalVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

// Legacy names stay accepted so no screen needs a prop edit.
const CANONICAL: Record<ButtonVariant, CanonicalVariant> = {
  primary: 'primary',
  cta: 'primary',
  secondary: 'secondary',
  outline: 'secondary',
  ghost: 'ghost',
  danger: 'danger',
}

const LOOK: Record<CanonicalVariant, CSSProperties> = {
  primary: { backgroundColor: ds.colors.accent, color: ds.colors.onAccent, border: 'none' },
  secondary: {
    backgroundColor: ds.colors.surface,
    color: ds.colors.text,
    border: `1px solid ${ds.colors.inputBorder}`,
  },
  ghost: { backgroundColor: 'transparent', color: ds.colors.accent, border: 'none' },
  danger: { backgroundColor: ds.colors.destructive, color: ds.colors.onAccent, border: 'none' },
}

function ButtonSpinner() {
  return (
    <span
      data-testid="button-spinner"
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: '1em',
        height: '1em',
        border: '2px solid currentColor',
        borderRightColor: 'transparent',
        borderRadius: '50%',
        animation: 'btn-spin 0.75s linear infinite',
      }}
    />
  )
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  disabled,
  type = 'button',
  onClick,
  style,
  className,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading
  const canonical = CANONICAL[variant] ?? 'primary'

  const baseStyle: CSSProperties = {
    gap: ds.spacing.sm,
    borderRadius: ds.radius.base,
    fontFamily: ds.fontFamily.ui,
    fontWeight: ds.fontWeight.strong,
    fontSize: size === 'sm' ? ds.fontSize.caption : ds.fontSize.body,
    padding: size === 'sm' ? '0 12px' : '0 16px',
    cursor: isDisabled ? 'not-allowed' : 'pointer',
    opacity: isDisabled ? 0.6 : 1,
    transition: 'opacity 150ms ease, background-color 150ms ease',
    width: fullWidth ? '100%' : 'auto',
    ...LOOK[canonical],
    ...style,
  }

  return (
    <button
      type={type}
      className={className ? `ds-btn ${className}` : 'ds-btn'}
      data-variant={variant}
      data-size={size}
      data-loading={loading}
      data-full-width={fullWidth ? 'true' : undefined}
      aria-busy={loading ? true : undefined}
      disabled={isDisabled}
      style={baseStyle}
      onClick={isDisabled ? undefined : onClick}
      {...props}
    >
      {loading && <ButtonSpinner />}
      {!loading && leftIcon}
      <span>{children}</span>
      {!loading && rightIcon}
    </button>
  )
}

// Keyframes and hover rules injected once at runtime. Hover is by data-variant so
// the legacy names (cta, outline) get the same hover as the look they map to.
// No shadow and no lift on any variant (D-03). Colours are the --ds-* custom
// properties that applyDsRoot sets on <html>, so no hex literal lives here.
if (typeof document !== 'undefined') {
  const styleId = 'cos-button-styles'
  if (!document.getElementById(styleId)) {
    const s = document.createElement('style')
    s.id = styleId
    s.textContent = `
@keyframes btn-spin { to { transform: rotate(360deg); } }
button[data-variant="primary"]:not([disabled]):hover,
button[data-variant="cta"]:not([disabled]):hover { background-color: var(--ds-accent-hover) !important; }
button[data-variant="secondary"]:not([disabled]):hover,
button[data-variant="outline"]:not([disabled]):hover,
button[data-variant="ghost"]:not([disabled]):hover { background-color: var(--ds-surface-muted) !important; }
button[data-variant="danger"]:not([disabled]):hover { background-color: var(--ds-destructive) !important; }
`
    document.head.appendChild(s)
  }
}
