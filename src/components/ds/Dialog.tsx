import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Button } from './Button'
import { TextAreaField } from './Field'

// ds Dialog (Release B-1, DS-06, DS-07): role dialog with a real focus trap,
// Escape to close and focus returned to the opener. The live Modal has no focus
// management (RESEARCH Pitfall 13) and is not imported. Width, padding and the
// phone full-height sheet with a sticky footer live in ds.css (.ds-dialog), so
// no inline width, radius or shadow is set here: an inline value would beat the
// phone sheet rule (square corners, no shadow, IN-04).

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

// Only elements that can really take focus count for the trap (WR-05): a
// tabindex of -1 (the DateInput's hidden native picker), a control inside a
// disabled fieldset, a hidden or visibility:hidden control all keep the
// selector match but cannot be tabbed to, so counting them made Tab escape.
// jsdom has no layout and returns no client rects for anything, so the
// rendered check only applies when the dialog box itself has layout.
function focusables(root: HTMLElement): HTMLElement[] {
  const hasLayout = root.getClientRects().length > 0
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => {
    if (el.tabIndex < 0) return false
    if (el.closest('fieldset:disabled, [hidden]')) return false
    if (hasLayout && el.getClientRects().length === 0) return false
    return getComputedStyle(el).visibility !== 'hidden'
  })
}

interface DialogProps {
  open: boolean
  title: string
  children?: ReactNode
  footer?: ReactNode
  onClose: () => void
  /** True while a write is in flight: Escape then does nothing. */
  closeDisabled?: boolean
}

export function Dialog({ open, title, children, footer, onClose, closeDisabled }: DialogProps) {
  const titleId = useId()
  const boxRef = useRef<HTMLDivElement>(null)

  // Move focus in on open and give it back to the opener on close or unmount.
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const box = boxRef.current
    if (box) {
      const preferred = box.querySelector<HTMLElement>('[data-autofocus]:not([disabled])')
      ;(preferred ?? focusables(box)[0] ?? box).focus()
    }
    return () => {
      if (opener && opener.isConnected) opener.focus()
    }
  }, [open])

  // Trap Tab and Shift+Tab inside, and close on Escape.
  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      const box = boxRef.current
      if (!box) return
      if (e.key === 'Escape') {
        if (closeDisabled) return
        e.preventDefault()
        onClose()
        return
      }
      if (e.key !== 'Tab') return
      const items = focusables(box)
      if (items.length === 0) {
        e.preventDefault()
        box.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (!(active instanceof Node) || !box.contains(active)) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (e.shiftKey && (active === first || active === box)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose, closeDisabled])

  if (!open) return null

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: `${ds.colors.scrim}73`,
      }}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="ds-dialog"
        style={{
          fontFamily: ds.fontFamily.ui,
          color: ds.colors.text,
          outline: 'none',
        }}
      >
        <h2
          id={titleId}
          style={{
            margin: '0 0 8px',
            fontSize: ds.fontSize.heading,
            fontWeight: ds.fontWeight.strong,
            lineHeight: ds.lineHeight.tight,
          }}
        >
          {title}
        </h2>
        {children}
        {footer && (
          <div className="ds-dialog__footer" style={{ marginTop: ds.spacing.lg }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

interface ConfirmDialogProps {
  open: boolean
  title: string
  /** A string keeps its line breaks in a paragraph; any other node sits in a div. */
  body: ReactNode
  confirmLabel: string
  keepLabel: string
  /** 'danger' (default) for a delete; 'primary' for a confirmation that is not destructive. */
  confirmVariant?: 'danger' | 'primary'
  onConfirm: () => void
  onKeep: () => void
  /** The delete is in flight: confirm shows loading and ignores clicks, keep and Escape do nothing. */
  pending?: boolean
}

/** Confirmation (EP-17), destructive by default. The action itself is the caller's. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  keepLabel,
  confirmVariant = 'danger',
  onConfirm,
  onKeep,
  pending = false,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      title={title}
      onClose={onKeep}
      closeDisabled={pending}
      footer={
        <>
          <Button variant="secondary" data-autofocus disabled={pending} onClick={onKeep}>
            {keepLabel}
          </Button>
          <Button variant={confirmVariant} write loading={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {typeof body === 'string' ? (
        <p style={{ margin: 0, fontSize: ds.fontSize.body, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{body}</p>
      ) : (
        <div style={{ margin: 0, fontSize: ds.fontSize.body, overflowWrap: 'anywhere' }}>{body}</div>
      )}
    </Dialog>
  )
}

interface PromptDialogProps {
  open: boolean
  title: string
  body?: string
  /** The label of the text field the reason is typed into. */
  fieldLabel: string
  confirmLabel: string
  keepLabel: string
  /** 'danger' (default) when the answer starts a destructive action; 'primary' otherwise. */
  confirmVariant?: 'danger' | 'primary'
  /** Called with the text exactly as typed (not trimmed). Never called for an empty or blank reason. */
  onConfirm: (text: string) => void
  onKeep: () => void
  /** The action is in flight: confirm shows loading; Keep, the field and Escape do nothing. */
  pending?: boolean
}

/** Asks for a typed reason (a cancel reason, for example). The action itself is the caller's. */
export function PromptDialog(props: PromptDialogProps) {
  // The text lives in the open body, so it is empty again each time the dialog opens.
  if (!props.open) return null
  return <PromptDialogOpen {...props} />
}

function PromptDialogOpen({
  title,
  body,
  fieldLabel,
  confirmLabel,
  keepLabel,
  confirmVariant = 'danger',
  onConfirm,
  onKeep,
  pending = false,
}: PromptDialogProps) {
  const fieldId = useId()
  const [text, setText] = useState('')
  return (
    <Dialog
      open
      title={title}
      onClose={onKeep}
      closeDisabled={pending}
      footer={
        <>
          <Button variant="secondary" data-autofocus disabled={pending} onClick={onKeep}>
            {keepLabel}
          </Button>
          <Button
            variant={confirmVariant}
            write
            loading={pending}
            disabled={text.trim() === ''}
            onClick={() => onConfirm(text)}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {body && (
        <p style={{ margin: `0 0 ${ds.spacing.md}`, fontSize: ds.fontSize.body, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>
          {body}
        </p>
      )}
      <TextAreaField
        id={fieldId}
        label={fieldLabel}
        rows={3}
        value={text}
        disabled={pending}
        onChange={e => setText(e.target.value)}
      />
    </Dialog>
  )
}
