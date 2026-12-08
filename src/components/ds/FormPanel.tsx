import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import type { SaveState } from './Banner'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { SaveStatus } from './SaveStatus'
import { DATE_FORMAT_ERROR, useDateGuard } from './useDateGuard'

// Generic Add / Edit form vehicle (B-3, DS-07, DS-08), extracted from the BRC / FIRC
// view that proved it (UI-SPEC E3): an inline bordered panel with a focused h2 above
// the list, and at 640px and under the same fields and footer inside the ds Dialog, a
// full-height sheet (its look lives in ds.css under .ds-dialog, so no width or padding
// is set inline). The caller owns the form values and what a save does; this owns the
// layout, the focus, the footer and the half-typed-date guard. It imports no database
// client or API module. Mount it with a new key each time it opens, so every field
// starts from the values it was opened with.

// The guard itself lives in useDateGuard (the invoice editor reuses it); the message keeps
// its name here for the callers and tests that import it from FormPanel.
export { DATE_FORMAT_ERROR }

/** What the form body receives from the panel. */
export interface FormPanelFields<K extends string> {
  /** A field id unique to this panel instance: pass `id('invoice_date')` to a field. */
  id: (name: string) => string
  /** True at 640px and under, when the form is the sheet. */
  phone: boolean
  /** True while the save is in flight; the fields are already disabled. */
  saving: boolean
  /** The `onValidityChange` for the DateInput holding the date `key`. */
  dateValidity: (key: K) => (hasUnparsedText: boolean) => void
  /** The `error` for the DateInput `key`: the format message once Save found it unparsed. */
  dateError: (key: K) => string | undefined
}

export interface FormPanelProps<K extends string = string> {
  title: string
  /** The date fields of the form in form order: the first unparsed one takes focus on Save. */
  dateKeys: readonly K[]
  saveState: SaveState
  /** Says why the save failed, in place of "Couldn't save". */
  failedText?: string
  /** The primary button's name. Default 'Save record'. */
  saveLabel?: string
  /**
   * Holds Save back (the primary gets the disabled attribute) until the form's required
   * fields are set. Default false. Validation stays the caller's: this only mirrors it.
   */
  saveDisabled?: boolean
  onSave: () => void
  onDiscard: () => void
  /** The form fields, as grid items of a one- or two-column grid. */
  children: (fields: FormPanelFields<K>) => ReactNode
}

const FIELDSET: CSSProperties = { border: 0, margin: 0, padding: 0, minWidth: 0 }

export function FormPanel<K extends string = string>({
  title,
  dateKeys,
  saveState,
  failedText,
  saveLabel = 'Save record',
  saveDisabled = false,
  onSave,
  onDiscard,
  children,
}: FormPanelProps<K>) {
  const uid = useId()
  const titleId = `${uid}-title`
  const id = (name: string) => `${uid}-${name}`
  const phone = useMobile(641)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const saving = saveState === 'saving'

  // The half-typed-date guard (WR-04, T-02.1-16, WR-01): Save is refused while any date
  // field holds unparsed text. Tagged with the phone flag, because a viewport crossing
  // remounts the date fields (see useDateGuard).
  const { dateValidity, dateError, guard } = useDateGuard({ dateKeys, idOf: id, layout: phone })
  const trySave = () => guard(onSave)

  // Move focus to the panel's heading when it opens, so a keyboard or screen
  // reader user lands on the form they asked for.
  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  const fields = (
    <fieldset disabled={saving} style={FIELDSET}>
      <div
        data-part="fields"
        data-columns={phone ? '1' : '2'}
        style={{
          display: 'grid',
          gridTemplateColumns: phone ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))',
          gap: ds.spacing.md,
        }}
      >
        {children({ id, phone, saving, dateValidity, dateError })}
      </div>
    </fieldset>
  )

  const footer = (
    <>
      <span style={{ marginRight: 'auto' }}>
        <SaveStatus state={saveState} onRetry={trySave} failedText={failedText} />
      </span>
      <Button variant="ghost" disabled={saving} onClick={onDiscard}>
        Discard changes
      </Button>
      <Button variant="primary" write loading={saving} disabled={saveDisabled} onClick={trySave}>
        {saveLabel}
      </Button>
    </>
  )

  // At 640px and under the form is a modal sheet: a real dialog with a focus trap,
  // Escape to close and a sticky footer, so the page behind is not tabbable (WR-12).
  if (phone) {
    return (
      <Dialog open title={title} onClose={onDiscard} closeDisabled={saving} footer={footer}>
        {fields}
      </Dialog>
    )
  }

  return (
    <section className="ds-form-panel" aria-labelledby={titleId}>
      <h2
        id={titleId}
        ref={titleRef}
        tabIndex={-1}
        style={{
          margin: `0 0 ${ds.spacing.md}`,
          fontFamily: ds.fontFamily.ui,
          fontSize: ds.fontSize.heading,
          fontWeight: ds.fontWeight.strong,
          lineHeight: ds.lineHeight.tight,
          color: ds.colors.text,
          outline: 'none',
        }}
      >
        {title}
      </h2>
      {fields}
      <div className="ds-form-panel__footer">{footer}</div>
    </section>
  )
}
