import { useEffect, useRef, type RefObject } from 'react'

/**
 * Keeps track of the control that opened a form, so closing the form gives focus back to
 * it, or to the first button inside the fallback wrapper (the header Add button) when that
 * control is gone (its row deleted, say).
 *
 * Shared by the AA & EPCG screen, Masters and the invoice editor.
 */
export function useFocusReturn(open: boolean, fallbackRef: RefObject<HTMLElement | null>) {
  const openerRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (wasOpenRef.current && !open) {
      const opener = openerRef.current
      const target = opener && opener.isConnected ? opener : fallbackRef.current?.querySelector('button')
      target?.focus()
      openerRef.current = null
    }
    wasOpenRef.current = open
  }, [open, fallbackRef])

  const remember = (trigger: HTMLElement | null) => {
    const active = document.activeElement
    openerRef.current = trigger ?? (active instanceof HTMLElement && active !== document.body ? active : null)
  }
  const forget = () => { openerRef.current = null }
  return { remember, forget }
}
