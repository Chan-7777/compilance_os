// useFocusReturn gives focus back to the control that opened a form when the form closes,
// or to the first button in a fallback wrapper (the header Add button) when that control
// is gone. Moved out of LicenseTracker so Masters and the invoice editor reuse it.
import { useRef, useState } from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useFocusReturn } from './useFocusReturn'

/**
 * A fallback span wrapping a button, an opener button (removable), a toggle that opens and
 * closes the "form", and buttons that call remember / forget.
 */
function Harness({ rememberWith }: { rememberWith?: 'null' | 'opener' }) {
  const [open, setOpen] = useState(false)
  const [openerGone, setOpenerGone] = useState(false)
  const fallbackRef = useRef<HTMLSpanElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  const { remember, forget } = useFocusReturn(open, fallbackRef)
  return (
    <div>
      <span ref={fallbackRef}>
        <button type="button">Add</button>
      </span>
      {!openerGone && <button type="button" ref={openerRef}>Opener</button>}
      <button
        type="button"
        onClick={() => {
          remember(rememberWith === 'opener' ? openerRef.current : null)
          setOpen(true)
        }}
      >
        Open form
      </button>
      <button type="button" onClick={() => forget()}>Forget</button>
      <button type="button" onClick={() => setOpenerGone(true)}>Remove opener</button>
      <button type="button" onClick={() => setOpen(false)}>Close form</button>
    </div>
  )
}

describe('useFocusReturn', () => {
  it('gives focus back to the remembered opener when the form closes', () => {
    render(<Harness rememberWith="opener" />)
    fireEvent.click(screen.getByText('Open form'))
    screen.getByText('Close form').focus()
    fireEvent.click(screen.getByText('Close form'))
    expect(screen.getByText('Opener')).toHaveFocus()
  })

  it('goes to the first button inside the fallback wrapper when the opener left the page', () => {
    render(<Harness rememberWith="opener" />)
    fireEvent.click(screen.getByText('Open form'))
    fireEvent.click(screen.getByText('Remove opener'))
    expect(screen.queryByText('Opener')).toBeNull()
    fireEvent.click(screen.getByText('Close form'))
    expect(screen.getByText('Add')).toHaveFocus()
  })

  it('remember(null) remembers the focused element, not document.body', () => {
    render(<Harness rememberWith="null" />)
    const openForm = screen.getByText('Open form')
    openForm.focus()
    fireEvent.click(openForm)
    screen.getByText('Close form').focus()
    fireEvent.click(screen.getByText('Close form'))
    expect(openForm).toHaveFocus()
  })

  it('remember(null) with nothing focused falls back to the fallback button, not body', () => {
    render(<Harness rememberWith="null" />)
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(document.activeElement).toBe(document.body)
    fireEvent.click(screen.getByText('Open form'))
    fireEvent.click(screen.getByText('Close form'))
    expect(screen.getByText('Add')).toHaveFocus()
  })

  it('forget() drops the opener, so closing goes to the fallback button', () => {
    render(<Harness rememberWith="opener" />)
    fireEvent.click(screen.getByText('Open form'))
    fireEvent.click(screen.getByText('Forget'))
    fireEvent.click(screen.getByText('Close form'))
    expect(screen.getByText('Add')).toHaveFocus()
  })

  it('moves focus only on a close, not while the form is closed or opening', () => {
    render(<Harness rememberWith="opener" />)
    const openerBtn = screen.getByText('Opener')
    screen.getByText('Forget').focus()
    expect(openerBtn).not.toHaveFocus()
    fireEvent.click(screen.getByText('Open form'))
    expect(openerBtn).not.toHaveFocus()
  })
})
