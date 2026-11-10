import { describe, it, expect, vi } from 'vitest'
import { useState, type ReactNode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Dialog, ConfirmDialog, PromptDialog } from './Dialog'
import { ReadOnlyContext, READ_ONLY_TEXT } from './read-only-context'

// Plan 02-06 task 3: Dialog with a real focus trap, and ConfirmDialog (DS-06, DS-07, EP-17, T-02-10).

function Basic({ onClose = () => {} }: { onClose?: () => void }) {
  return (
    <Dialog
      open
      title="Edit details"
      onClose={onClose}
      footer={
        <>
          <button type="button">Cancel</button>
          <button type="button">Save</button>
        </>
      }
    >
      <label>
        Name
        <input />
      </label>
    </Dialog>
  )
}

function WithOpener() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      <Dialog open={open} title="Edit details" onClose={() => setOpen(false)} footer={<button type="button">Done</button>}>
        <input aria-label="Name" />
      </Dialog>
    </>
  )
}

describe('ds Dialog', () => {
  it('open renders role dialog, aria-modal and a title h2 it is labelled by', () => {
    render(<Basic />)
    const dialog = screen.getByRole('dialog', { name: 'Edit details' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    const heading = screen.getByRole('heading', { level: 2, name: 'Edit details' })
    expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id)
    expect(heading.id).not.toBe('')
    expect(heading).toHaveStyle({ fontSize: '18px', fontWeight: '600' })
  })

  it('closed renders nothing', () => {
    const { container } = render(
      <Dialog open={false} title="Edit details" onClose={() => {}}>
        body
      </Dialog>,
    )
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('on open, focus moves to the first focusable element', () => {
    render(<Basic />)
    expect(screen.getByLabelText('Name')).toHaveFocus()
  })

  it('on open, focus moves to the data-autofocus element when there is one', () => {
    render(
      <Dialog open title="T" onClose={() => {}} footer={<button type="button" data-autofocus>Keep</button>}>
        <input aria-label="Name" />
      </Dialog>,
    )
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus()
  })

  it('Tab on the last focusable element wraps to the first', async () => {
    const user = userEvent.setup()
    render(<Basic />)
    screen.getByRole('button', { name: 'Save' }).focus()
    await user.tab()
    expect(screen.getByLabelText('Name')).toHaveFocus()
  })

  it('Shift+Tab on the first focusable element wraps to the last', async () => {
    const user = userEvent.setup()
    render(<Basic />)
    expect(screen.getByLabelText('Name')).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
  })

  it('Tab inside moves normally between controls', async () => {
    const user = userEvent.setup()
    render(<Basic />)
    await user.tab()
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })

  it('Escape calls onClose once', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Basic onClose={onClose} />)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closeDisabled makes Escape do nothing', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Dialog open title="T" onClose={onClose} closeDisabled footer={<button type="button">Ok</button>}>
        body
      </Dialog>,
    )
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('after the dialog closes, focus returns to the button that opened it', async () => {
    const user = userEvent.setup()
    render(<WithOpener />)
    const opener = screen.getByRole('button', { name: 'Open it' })
    await user.click(opener)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opener).toHaveFocus()
  })

  it('takes its radius and shadow from the .ds-dialog rule, not inline, and has a scrim covering the viewport', () => {
    render(<Basic />)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveClass('ds-dialog')
    // IN-04: an inline radius or shadow would beat the 640px sheet rule in ds.css.
    expect(dialog.style.borderRadius).toBe('')
    expect(dialog.style.boxShadow).toBe('')
    const scrim = dialog.parentElement as HTMLElement
    expect(scrim).toHaveStyle({ position: 'fixed' })
    expect(scrim).toHaveStyle({ top: '0px', right: '0px', bottom: '0px', left: '0px' })
    // Width and padding live in ds.css so the phone sheet rule can win.
    expect(dialog.style.width).toBe('')
  })

  it('puts the footer in .ds-dialog__footer', () => {
    render(<Basic />)
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save.parentElement).toHaveClass('ds-dialog__footer')
  })
})

// Review WR-05: the trap must count only elements that can really take focus.
describe('ds Dialog focus trap ignores unfocusable elements (WR-05)', () => {
  function WithHidden() {
    return (
      <>
        <Dialog open title="Dates" onClose={() => {}}>
          <input aria-label="First real" />
          <button type="button">Last real</button>
          <input aria-label="Skipped by tabindex" tabIndex={-1} />
          <fieldset disabled>
            <button type="button">In disabled fieldset</button>
          </fieldset>
        </Dialog>
        <button type="button">Outside</button>
      </>
    )
  }

  it('Tab from the last real control wraps to the first real control', async () => {
    const user = userEvent.setup()
    render(<WithHidden />)
    screen.getByRole('button', { name: 'Last real' }).focus()
    await user.tab()
    expect(screen.getByLabelText('First real')).toHaveFocus()
  })

  it('Shift+Tab from the first real control wraps to the last real control', async () => {
    const user = userEvent.setup()
    render(<WithHidden />)
    expect(screen.getByLabelText('First real')).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Last real' })).toHaveFocus()
  })

  it('a visibility hidden control is not counted either', async () => {
    const user = userEvent.setup()
    render(
      <>
        <Dialog open title="Dates" onClose={() => {}}>
          <input aria-label="First real" />
          <button type="button">Last real</button>
          <button type="button" style={{ visibility: 'hidden' }}>Invisible</button>
        </Dialog>
        <button type="button">Outside</button>
      </>,
    )
    screen.getByRole('button', { name: 'Last real' }).focus()
    await user.tab()
    expect(screen.getByLabelText('First real')).toHaveFocus()
  })
})

describe('ds ConfirmDialog', () => {
  const body = "This removes INV-222 from your BRC / FIRC list. It can't be undone."
  function renderConfirm(extra: { pending?: boolean; body?: string } = {}) {
    const onConfirm = vi.fn()
    const onKeep = vi.fn()
    render(
      <ConfirmDialog
        open
        title="Delete this record?"
        body={extra.body ?? body}
        confirmLabel="Delete record"
        keepLabel="Keep record"
        onConfirm={onConfirm}
        onKeep={onKeep}
        pending={extra.pending}
      />,
    )
    return { onConfirm, onKeep }
  }

  it('shows the title, body, a danger confirm and a secondary keep with focus on keep', () => {
    renderConfirm()
    expect(screen.getByRole('heading', { name: 'Delete this record?' })).toBeInTheDocument()
    expect(screen.getByText(body)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete record' })).toHaveAttribute('data-variant', 'danger')
    const keep = screen.getByRole('button', { name: 'Keep record' })
    expect(keep).toHaveAttribute('data-variant', 'secondary')
    expect(keep).toHaveFocus()
  })

  it('clicking Delete record calls onConfirm once', async () => {
    const user = userEvent.setup()
    const { onConfirm, onKeep } = renderConfirm()
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onKeep).not.toHaveBeenCalled()
  })

  it('Keep record and Escape call onKeep', async () => {
    const user = userEvent.setup()
    const { onConfirm, onKeep } = renderConfirm()
    await user.click(screen.getByRole('button', { name: 'Keep record' }))
    expect(onKeep).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(onKeep).toHaveBeenCalledTimes(2)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('pending: confirm is loading, repeat clicks do nothing, Escape and Keep do nothing', async () => {
    const user = userEvent.setup()
    const { onConfirm, onKeep } = renderConfirm({ pending: true })
    const confirm = screen.getByRole('button', { name: /Delete record/ })
    expect(confirm).toHaveAttribute('aria-busy', 'true')
    await user.click(confirm)
    await user.click(confirm)
    expect(onConfirm).toHaveBeenCalledTimes(0)
    await user.keyboard('{Escape}')
    const keep = screen.getByRole('button', { name: 'Keep record' })
    expect(keep).toBeDisabled()
    await user.click(keep)
    expect(onKeep).toHaveBeenCalledTimes(0)
  })

  it('the confirm button is a write control: greyed and inert in a read-only scope (WR-07)', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(
      <ReadOnlyContext.Provider value={{ readOnly: true, pending: false, reason: READ_ONLY_TEXT, noteId: 'n1' }}>
        <ConfirmDialog
          open
          title="Delete this record?"
          body={body}
          confirmLabel="Delete record"
          keepLabel="Keep record"
          onConfirm={onConfirm}
          onKeep={() => {}}
        />
      </ReadOnlyContext.Provider>,
    )
    const confirm = screen.getByRole('button', { name: 'Delete record' })
    expect(confirm).toHaveAttribute('aria-disabled', 'true')
    await user.click(confirm)
    expect(onConfirm).toHaveBeenCalledTimes(0)
  })

  it('a 300-character body with no spaces wraps inside the dialog', () => {
    const long = 'x'.repeat(300)
    renderConfirm({ body: long })
    const para = screen.getByText(long)
    expect(para).toHaveStyle({ overflowWrap: 'anywhere' })
  })
})

describe('ds ConfirmDialog variants and body (plan 02.2-02)', () => {
  function renderWith(extra: { confirmVariant?: 'danger' | 'primary'; body?: ReactNode }) {
    render(
      <ConfirmDialog
        open
        title="Send this?"
        body={extra.body ?? 'plain'}
        confirmLabel="Send it"
        keepLabel="Not yet"
        confirmVariant={extra.confirmVariant}
        onConfirm={() => {}}
        onKeep={() => {}}
      />,
    )
  }

  it('defaults the confirm button to danger and takes primary when asked; keep stays secondary and focused', () => {
    renderWith({})
    expect(screen.getByRole('button', { name: 'Send it' })).toHaveAttribute('data-variant', 'danger')
    cleanup()
    renderWith({ confirmVariant: 'primary' })
    expect(screen.getByRole('button', { name: 'Send it' })).toHaveAttribute('data-variant', 'primary')
    const keep = screen.getByRole('button', { name: 'Not yet' })
    expect(keep).toHaveAttribute('data-variant', 'secondary')
    expect(keep).toHaveFocus()
  })

  it('a string body is a paragraph that keeps its line breaks', () => {
    renderWith({ body: 'line one\n\nline two' })
    const para = screen.getByText(/line one/)
    expect(para.tagName).toBe('P')
    expect(para).toHaveStyle({ whiteSpace: 'pre-line' })
    expect(para.textContent).toBe('line one\n\nline two')
  })

  it('a ReactNode body renders inside a div, not a paragraph', () => {
    renderWith({ body: <span>rich <b>body</b></span> })
    const bold = screen.getByText('body')
    expect(bold.closest('p')).toBeNull()
    expect(bold.parentElement?.parentElement?.tagName).toBe('DIV')
    expect(bold.parentElement?.parentElement).toHaveStyle({ overflowWrap: 'anywhere' })
  })
})

// Plan 02.2-02 task 2: a typed reason (Invoices cancel in B-3.2).
describe('ds PromptDialog', () => {
  interface Extra {
    pending?: boolean
    confirmVariant?: 'danger' | 'primary'
    body?: string
  }
  function renderPrompt(extra: Extra = {}) {
    const onConfirm = vi.fn()
    const onKeep = vi.fn()
    const ui = (open: boolean) => (
      <PromptDialog
        open={open}
        title="Cancel this invoice?"
        body={extra.body}
        fieldLabel="Reason for cancelling"
        confirmLabel="Cancel invoice"
        keepLabel="Keep invoice"
        confirmVariant={extra.confirmVariant}
        pending={extra.pending}
        onConfirm={onConfirm}
        onKeep={onKeep}
      />
    )
    const view = render(ui(true))
    return { onConfirm, onKeep, rerender: (open: boolean) => view.rerender(ui(open)) }
  }

  it('shows the title, a labelled empty field, a secondary keep with focus and a danger confirm by default', () => {
    renderPrompt({ body: 'The number stays reserved.' })
    expect(screen.getByRole('dialog', { name: 'Cancel this invoice?' })).toBeInTheDocument()
    expect(screen.getByText('The number stays reserved.')).toBeInTheDocument()
    expect(screen.getByLabelText('Reason for cancelling')).toHaveValue('')
    const keep = screen.getByRole('button', { name: 'Keep invoice' })
    expect(keep).toHaveAttribute('data-variant', 'secondary')
    expect(keep).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Cancel invoice' })).toHaveAttribute('data-variant', 'danger')
  })

  it('takes a primary confirm when asked', () => {
    renderPrompt({ confirmVariant: 'primary' })
    expect(screen.getByRole('button', { name: 'Cancel invoice' })).toHaveAttribute('data-variant', 'primary')
  })

  it('confirm stays disabled while the trimmed text is empty', async () => {
    const user = userEvent.setup()
    const { onConfirm } = renderPrompt()
    const confirm = screen.getByRole('button', { name: 'Cancel invoice' })
    expect(confirm).toBeDisabled()
    await user.type(screen.getByLabelText('Reason for cancelling'), '   ')
    expect(confirm).toBeDisabled()
    await user.click(confirm)
    expect(onConfirm).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Reason for cancelling'), 'x')
    expect(confirm).toBeEnabled()
  })

  it('confirm hands back the text exactly as typed, spaces and all', async () => {
    const user = userEvent.setup()
    const { onConfirm, onKeep } = renderPrompt()
    await user.type(screen.getByLabelText('Reason for cancelling'), '  Wrong buyer  ')
    await user.click(screen.getByRole('button', { name: 'Cancel invoice' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onConfirm).toHaveBeenCalledWith('  Wrong buyer  ')
    expect(onKeep).not.toHaveBeenCalled()
  })

  it('Keep and Escape call onKeep and never onConfirm, even with text typed', async () => {
    const user = userEvent.setup()
    const { onConfirm, onKeep } = renderPrompt()
    await user.type(screen.getByLabelText('Reason for cancelling'), 'Wrong buyer')
    await user.click(screen.getByRole('button', { name: 'Keep invoice' }))
    expect(onKeep).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(onKeep).toHaveBeenCalledTimes(2)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('the field starts empty every time it opens', async () => {
    const user = userEvent.setup()
    const { rerender } = renderPrompt()
    await user.type(screen.getByLabelText('Reason for cancelling'), 'Old reason')
    rerender(false)
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(true)
    expect(screen.getByLabelText('Reason for cancelling')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Cancel invoice' })).toBeDisabled()
  })

  it('pending: confirm is loading, Keep and the field are disabled, Escape does nothing', async () => {
    const user = userEvent.setup()
    const { onConfirm, onKeep } = renderPrompt({ pending: true })
    const confirm = screen.getByRole('button', { name: /Cancel invoice/ })
    expect(confirm).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('button', { name: 'Keep invoice' })).toBeDisabled()
    expect(screen.getByLabelText('Reason for cancelling')).toBeDisabled()
    await user.click(confirm)
    await user.keyboard('{Escape}')
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onKeep).not.toHaveBeenCalled()
  })

  it('a body with line breaks keeps them', () => {
    renderPrompt({ body: 'one\n\ntwo' })
    expect(screen.getByText(/one/)).toHaveStyle({ whiteSpace: 'pre-line' })
  })
})
