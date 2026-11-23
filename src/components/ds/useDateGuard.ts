import { useRef, useState } from 'react'

// The half-typed-date guard, extracted from FormPanel so the invoice editor (which is not a
// FormPanel) can reuse it. It imports no database client or API module.

export const DATE_FORMAT_ERROR = 'Enter a date as dd/mm/yyyy.'

export interface UseDateGuardOptions<K extends string> {
  /** The date fields in form order: the first unparsed one takes focus when the guard refuses. */
  dateKeys: readonly K[]
  /** The DOM id of the date field `key`, used to move focus to it. */
  idOf: (key: K) => string
  /**
   * The layout the fields are rendered under (FormPanel passes its phone flag). A change of
   * layout remounts the date fields, so records made under another layout read as empty.
   */
  layout?: string | boolean
}

export interface DateGuard<K extends string> {
  /** The `onValidityChange` for the DateInput holding the date `key`. */
  dateValidity: (key: K) => (hasUnparsedText: boolean) => void
  /** The `error` for the DateInput `key`: the format message once the guard found it unparsed. */
  dateError: (key: K) => string | undefined
  /** Runs `action` unless a date field holds unparsed text; then flags those fields and focuses the first. */
  guard: (action: () => void) => void
}

export function useDateGuard<K extends string>({
  dateKeys,
  idOf,
  layout = false,
}: UseDateGuardOptions<K>): DateGuard<K> {
  // Date fields that hold text which is not a date, reported by each DateInput.
  // A DateInput only ever hands over an ISO date or '', so a half-typed or
  // impossible date would otherwise be dropped silently on save (WR-04, T-02.1-16).
  // The ref is read when the guard runs; `flagged` is what shows the error under a field.
  //
  // WR-01: the fields sit under a Dialog on a phone and under a section otherwise, so
  // a viewport crossing 641px remounts every date field with the stored value (an ISO
  // date or ''). A fresh DateInput never reports "valid again" for text it did not
  // report, so a record kept across the crossing would lock Save on a field that is now
  // fine. Both the record and the shown errors are therefore tagged with the layout they
  // were made under and count only while that layout is the current one: after a
  // crossing they read as empty, which is what the remounted fields hold.
  const unparsedRef = useRef<{ layout: string | boolean; keys: Set<K> }>({ layout, keys: new Set() })
  const unparsedKeys = () => {
    if (unparsedRef.current.layout !== layout) unparsedRef.current = { layout, keys: new Set() }
    return unparsedRef.current.keys
  }
  const [flagged, setFlagged] = useState<{ layout: string | boolean; keys: ReadonlySet<K> }>(() => ({
    layout,
    keys: new Set(),
  }))
  const dateValidity = (key: K) => (hasUnparsedText: boolean) => {
    if (hasUnparsedText) {
      unparsedKeys().add(key)
      return
    }
    unparsedKeys().delete(key)
    setFlagged(prev => {
      if (prev.layout !== layout || !prev.keys.has(key)) return prev
      const keys = new Set(prev.keys)
      keys.delete(key)
      return { layout, keys }
    })
  }
  const dateError = (key: K) =>
    flagged.layout === layout && flagged.keys.has(key) ? DATE_FORMAT_ERROR : undefined

  // The action is refused while any date field holds unparsed text: every such field
  // shows its error and focus moves to the first one in the caller's date order.
  // Nothing is written.
  const guard = (action: () => void) => {
    const unparsed = unparsedKeys()
    const bad = dateKeys.filter(key => unparsed.has(key))
    if (bad.length > 0) {
      setFlagged({ layout, keys: new Set(bad) })
      document.getElementById(idOf(bad[0]))?.focus()
      return
    }
    action()
  }

  return { dateValidity, dateError, guard }
}
