import type { ButtonHTMLAttributes, CSSProperties, MouseEvent, ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { ds } from '@theme/ds'
import { DsIcon } from './icons'
import { useReadOnly } from './read-only-context'

// ds Button (Release B-1): a new file beside the live Button, which is not
// edited. Flat: no shadow, no lift. One primary look per area (DS-06). Height
// comes from the .ds-btn rule in ds.css by data-size (32, 36, 44px) and grows
// to 44px on phones, so no inline min-height is set here (DS-08).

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
  /**
   * Marks a control that changes data. Inside a ReadOnlyContext that is read-only
   * or still loading it is greyed (not removed). Presentation only: access is
   * enforced on the server (Phase 7), never by this prop.
   */
  write?: boolean
}

type CanonicalVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

// Legacy names stay accepted so a later screen swap needs no prop edits.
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

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  write = false,
  disabled,
  type = 'button',
  onClick,
  style,
  className,
  'aria-describedby': describedBy,
  ...props
}: ButtonProps) {
  const scope = useReadOnly()
  const locked = write && (scope.readOnly || scope.pending)
  const inactive = locked || loading
  const canonical = CANONICAL[variant] ?? 'primary'

  // A loading or locked button stays focusable (aria-disabled, not native
  // disabled), so its click must be swallowed here or a type=submit button would
  // still submit its form (WR-08).
  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    if (inactive) {
      e.preventDefault()
      return
    }
    onClick?.(e)
  }

  const describedIds = [describedBy, locked ? scope.noteId : null].filter(Boolean).join(' ')

  const baseStyle: CSSProperties = {
    borderRadius: ds.radius.base,
    fontFamily: ds.fontFamily.ui,
    fontSize: ds.fontSize.body,
    fontWeight: ds.fontWeight.strong,
    padding: size === 'sm' ? '0 12px' : '0 16px',
    width: fullWidth ? '100%' : undefined,
    ...LOOK[canonical],
    ...(locked ? { opacity: 0.5, cursor: 'not-allowed' } : null),
    ...style,
  }

  return (
    <button
      type={type}
      className={className ? `ds-btn ${className}` : 'ds-btn'}
      data-variant={canonical}
      data-size={size}
      data-loading={loading}
      disabled={disabled}
      aria-busy={loading ? true : undefined}
      aria-disabled={inactive ? true : undefined}
      aria-describedby={describedIds || undefined}
      style={baseStyle}
      onClick={handleClick}
      {...props}
    >
      {loading ? (
        <span className="ds-spin" style={{ display: 'inline-flex' }}>
          <DsIcon icon={LoaderCircle} size={16} />
        </span>
      ) : (
        leftIcon
      )}
      <span>{children}</span>
      {!loading && rightIcon}
    </button>
  )
}
