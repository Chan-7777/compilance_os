import type {
  AriaAttributes,
  CSSProperties,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'
import { CircleAlert } from 'lucide-react'
import { ds } from '@theme/ds'
import { DsIcon } from './icons'

// ds form fields (Release B-1, DS-08): label above the control, the .ds-control
// class (36px, 44px at 640px and under via ds.css), Body size (16px on phones so
// iOS does not zoom), an error in red with an icon, and a hint, both linked with
// aria-describedby. The live Input.tsx is not edited.

interface FieldBase {
  id: string
  label: string
  error?: string
  hint?: string
}

export type TextFieldProps = FieldBase & Omit<InputHTMLAttributes<HTMLInputElement>, 'id'>
export type SelectFieldProps = FieldBase & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'>
export type TextAreaFieldProps = FieldBase & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'>

interface ControlA11y {
  className: string
  style: CSSProperties
  'aria-invalid'?: AriaAttributes['aria-invalid']
  'aria-describedby'?: string
}

/** What a caller may pass that the field also sets itself (WR-06). */
interface CallerControlProps {
  className?: string
  style?: CSSProperties
  'aria-invalid'?: AriaAttributes['aria-invalid']
  'aria-describedby'?: string
}

const CONTROL_STYLE: CSSProperties = {
  border: `1px solid ${ds.colors.inputBorder}`,
  borderRadius: ds.radius.base,
  padding: '0 12px',
  fontSize: ds.fontSize.body,
  fontFamily: ds.fontFamily.ui,
  background: ds.colors.surface,
  color: ds.colors.text,
  width: '100%',
  boxSizing: 'border-box',
}

function controlProps({ id, error, hint }: FieldBase, extra?: CSSProperties): ControlA11y {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ')
  return {
    className: 'ds-control',
    style: { ...CONTROL_STYLE, ...extra },
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy || undefined,
  }
}

/**
 * The field's own look and wiring merged with what the caller passed: class
 * names are joined, the caller's style wins property by property, the
 * aria-describedby ids are joined (the field's error and hint first), and the
 * caller's aria-invalid stands when the field has no error of its own.
 */
function mergeControl(base: FieldBase, native: CallerControlProps, extra?: CSSProperties): ControlA11y {
  const own = controlProps(base, extra)
  const describedBy = [own['aria-describedby'], native['aria-describedby']].filter(Boolean).join(' ')
  return {
    className: [own.className, native.className].filter(Boolean).join(' '),
    style: { ...own.style, ...native.style },
    'aria-invalid': own['aria-invalid'] ?? native['aria-invalid'],
    'aria-describedby': describedBy || undefined,
  }
}

function Frame({ id, label, error, hint, children }: FieldBase & { children: ReactNode }) {
  return (
    <div>
      <label
        htmlFor={id}
        style={{
          display: 'block',
          marginBottom: ds.spacing.xs,
          fontSize: ds.fontSize.caption,
          fontWeight: ds.fontWeight.strong,
          color: ds.colors.textMuted,
        }}
      >
        {label}
      </label>
      {children}
      {error && (
        <p
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: ds.spacing.xs,
            margin: `${ds.spacing.xs} 0 0`,
            fontSize: ds.fontSize.caption,
            color: ds.colors.status.breach.text,
          }}
        >
          <DsIcon icon={CircleAlert} size={16} />
          <span id={`${id}-error`}>{error}</span>
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} style={{ margin: `${ds.spacing.xs} 0 0`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
          {hint}
        </p>
      )}
    </div>
  )
}

export function TextField({ id, label, error, hint, ...native }: TextFieldProps) {
  return (
    <Frame id={id} label={label} error={error} hint={hint}>
      <input {...native} id={id} {...mergeControl({ id, label, error, hint }, native)} />
    </Frame>
  )
}

export function SelectField({ id, label, error, hint, children, ...native }: SelectFieldProps) {
  return (
    <Frame id={id} label={label} error={error} hint={hint}>
      <select {...native} id={id} {...mergeControl({ id, label, error, hint }, native)}>
        {children}
      </select>
    </Frame>
  )
}

export function TextAreaField({ id, label, error, hint, ...native }: TextAreaFieldProps) {
  return (
    <Frame id={id} label={label} error={error} hint={hint}>
      <textarea {...native} id={id} {...mergeControl({ id, label, error, hint }, native, { padding: '8px 12px' })} />
    </Frame>
  )
}
