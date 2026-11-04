// ============================================================================
// Input Component — label + error + hint, ds control look
// ============================================================================
// The control takes the .ds-control class from ds.css: 36px high, 44px with 16px
// text at 640px and under, 1px form-control border (3:1), 4px
// radius. The focus ring comes from the global input:focus-visible rule.

import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { ds } from '@theme/ds'
import { DsIcon } from '@/components/ds/icons'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
  fullWidth?: boolean
  leftAddon?: ReactNode
  rightAddon?: ReactNode
}

const LABEL_STYLE = {
  fontSize: ds.fontSize.caption,
  fontWeight: ds.fontWeight.strong,
  color: ds.colors.textMuted,
} as const

const NOTE_STYLE = {
  margin: 0,
  fontSize: ds.fontSize.caption,
  color: ds.colors.textMuted,
} as const

function joinIds(...ids: Array<string | undefined | false>): string | undefined {
  const joined = ids.filter(Boolean).join(' ')
  return joined || undefined
}

function ErrorLine({ id, error }: { id: string; error: string }) {
  return (
    <p
      id={id}
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: ds.spacing.xs,
        margin: 0,
        fontSize: ds.fontSize.caption,
        color: ds.colors.status.breach.text,
      }}
    >
      <DsIcon icon={CircleAlert} size={16} />
      <span>{error}</span>
    </p>
  )
}

export function Input({
  label,
  error,
  hint,
  fullWidth = true,
  leftAddon,
  rightAddon,
  id,
  style,
  className,
  onFocus,
  onBlur,
  ...props
}: InputProps) {
  const autoId = useId()
  const inputId = id ?? (label ? `input-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)
  const baseId = inputId ?? autoId
  const hasError = Boolean(error)
  const errorId = `${baseId}-error`
  const hintId = `${baseId}-hint`
  const describedBy = joinIds(props['aria-describedby'], hasError && errorId, !hasError && hint ? hintId : undefined)

  const addonStyle: React.CSSProperties = {
    position: 'absolute',
    top: 0,
    bottom: 0,
    display: 'flex',
    alignItems: 'center',
    padding: `0 ${ds.spacing.sm}`,
    color: ds.colors.textMuted,
    fontSize: ds.fontSize.body,
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    border: `1px solid ${hasError ? ds.colors.status.breach.mark : ds.colors.inputBorder}`,
    ...(props.disabled ? { backgroundColor: ds.colors.surfaceMuted } : {}),
    ...(leftAddon ? { paddingLeft: ds.spacing.xl } : {}),
    ...(rightAddon ? { paddingRight: ds.spacing.xl } : {}),
    ...style,
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: ds.spacing.xs,
        width: fullWidth ? '100%' : 'auto',
      }}
    >
      {label && (
        <label htmlFor={inputId} style={LABEL_STYLE}>
          {label}
        </label>
      )}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }} data-error={hasError || undefined}>
        {leftAddon && <span style={{ ...addonStyle, left: 0 }}>{leftAddon}</span>}
        <input
          {...props}
          id={inputId}
          className={['ds-control', className].filter(Boolean).join(' ')}
          style={inputStyle}
          aria-invalid={hasError ? true : props['aria-invalid']}
          aria-describedby={describedBy}
        />
        {rightAddon && <span style={{ ...addonStyle, right: 0 }}>{rightAddon}</span>}
      </div>
      {hasError && <ErrorLine id={errorId} error={error as string} />}
      {!hasError && hint && (
        <p id={hintId} style={NOTE_STYLE}>
          {hint}
        </p>
      )}
    </div>
  )
}

// Textarea variant
export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  error?: string
  hint?: string
  fullWidth?: boolean
}

export function Textarea({ label, error, hint, fullWidth = true, id, style, className, ...props }: TextareaProps) {
  const autoId = useId()
  const inputId = id ?? (label ? `textarea-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined)
  const baseId = inputId ?? autoId
  const hasError = Boolean(error)
  const errorId = `${baseId}-error`
  const hintId = `${baseId}-hint`
  const describedBy = joinIds(props['aria-describedby'], hasError && errorId, !hasError && hint ? hintId : undefined)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs, width: fullWidth ? '100%' : 'auto' }}>
      {label && (
        <label htmlFor={inputId} style={LABEL_STYLE}>
          {label}
        </label>
      )}
      <textarea
        {...props}
        id={inputId}
        className={['ds-control', className].filter(Boolean).join(' ')}
        style={{
          width: '100%',
          padding: `${ds.spacing.sm} 12px`,
          resize: 'vertical',
          minHeight: '100px',
          border: `1px solid ${hasError ? ds.colors.status.breach.mark : ds.colors.inputBorder}`,
          ...(props.disabled ? { backgroundColor: ds.colors.surfaceMuted } : {}),
          ...style,
        }}
        aria-invalid={hasError ? true : props['aria-invalid']}
        aria-describedby={describedBy}
      />
      {hasError && <ErrorLine id={errorId} error={error as string} />}
      {!hasError && hint && (
        <p id={hintId} style={NOTE_STYLE}>
          {hint}
        </p>
      )}
    </div>
  )
}
