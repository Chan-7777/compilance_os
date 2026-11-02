import { useRef, useState, type ChangeEvent, type CSSProperties } from 'react'
import { Calendar, CircleAlert } from 'lucide-react'
import { ds } from '@theme/ds'
import { parseDisplayDate, toDisplayDate } from '@/lib/date'
import { Button } from './Button'
import { DsIcon } from './icons'

// ds DateInput (Release B-1, DS-03): a masked text field that always shows and
// accepts dd/mm/yyyy and hands ISO YYYY-MM-DD to its caller. A native date input
// follows the browser locale and cannot be forced to dd/mm/yyyy, so it is used
// only as a hidden picker. Only a real calendar date or '' is ever emitted
// (T-02-09): a partial or impossible entry is never passed on as a date, and it
// never fills in today or completes a year.

export interface DateInputProps {
  id: string
  label: string
  /** ISO YYYY-MM-DD, or '' for no date. */
  value: string
  onChange: (iso: string) => void
  error?: string
  hint?: string
  required?: boolean
}

const ISO_FULL = /^\d{4}-\d{2}-\d{2}$/
const FORMAT_ERROR = 'Enter a date as dd/mm/yyyy.'

/** Keep up to 8 digits and put slashes after the 2nd and 4th. */
function mask(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8)
  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
}

function canShowPicker(): boolean {
  return typeof HTMLInputElement !== 'undefined' && 'showPicker' in HTMLInputElement.prototype
}

export function DateInput({ id, label, value, onChange, error, hint, required }: DateInputProps) {
  const [text, setText] = useState(() => toDisplayDate(value))
  const [internalError, setInternalError] = useState(false)
  // The last value this field handed to its parent, so a prop echo is not re-applied.
  const [emitted, setEmitted] = useState(value)
  const [seenValue, setSeenValue] = useState(value)
  const pickerRef = useRef<HTMLInputElement>(null)

  if (value !== seenValue) {
    setSeenValue(value)
    if (value !== emitted) {
      setText(toDisplayDate(value))
      setInternalError(false)
      setEmitted(value)
    }
  }

  function emit(iso: string) {
    if (iso === emitted) return
    setEmitted(iso)
    onChange(iso)
  }

  function apply(raw: string) {
    if (ISO_FULL.test(raw)) {
      const iso = parseDisplayDate(raw)
      if (iso) {
        setText(toDisplayDate(iso))
        setInternalError(false)
        emit(iso)
        return
      }
    }
    const next = mask(raw)
    setText(next)
    if (next.length === 10) {
      const iso = parseDisplayDate(next)
      if (iso) {
        setInternalError(false)
        emit(iso)
      } else {
        setInternalError(true)
        emit('')
      }
      return
    }
    // Empty or partial: no date, and no error until the field is left.
    setInternalError(false)
    emit('')
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    apply(e.target.value)
  }

  function handleBlur() {
    if (text !== '' && parseDisplayDate(text) === null) setInternalError(true)
  }

  function handlePick(e: ChangeEvent<HTMLInputElement>) {
    const iso = parseDisplayDate(e.target.value)
    e.target.value = ''
    if (!iso) return
    setText(toDisplayDate(iso))
    setInternalError(false)
    emit(iso)
  }

  function openPicker() {
    try {
      pickerRef.current?.showPicker()
    } catch {
      // The browser refused (no user gesture, unsupported): typing still works.
    }
  }

  const errorText = error ?? (internalError ? FORMAT_ERROR : undefined)
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const describedBy = [errorText ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ')

  const inputStyle: CSSProperties = {
    border: `1px solid ${ds.colors.inputBorder}`,
    borderRadius: ds.radius.base,
    padding: '0 12px',
    fontSize: ds.fontSize.body,
    fontFamily: ds.fontFamily.num,
    fontVariantNumeric: 'tabular-nums',
    width: '10.5em',
    boxSizing: 'border-box',
    background: ds.colors.surface,
    color: ds.colors.text,
  }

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
      <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm }}>
        <input
          id={id}
          type="text"
          className="ds-control"
          value={text}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder="dd/mm/yyyy"
          inputMode="numeric"
          maxLength={10}
          autoComplete="off"
          required={required}
          aria-invalid={errorText ? true : undefined}
          aria-describedby={describedBy || undefined}
          style={inputStyle}
        />
        {canShowPicker() && (
          <>
            <Button variant="ghost" size="sm" leftIcon={<DsIcon icon={Calendar} size={16} />} onClick={openPicker}>
              Pick a date
            </Button>
            <input
              ref={pickerRef}
              type="date"
              tabIndex={-1}
              aria-hidden="true"
              className="ds-visually-hidden"
              onChange={handlePick}
            />
          </>
        )}
      </div>
      {errorText && (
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
          <span id={errorId}>{errorText}</span>
        </p>
      )}
      {hint && (
        <p id={hintId} style={{ margin: `${ds.spacing.xs} 0 0`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
          {hint}
        </p>
      )}
    </div>
  )
}
