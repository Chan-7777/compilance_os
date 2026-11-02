import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ds } from '@theme/ds'
import { Dialog, ConfirmDialog } from './Dialog'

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

  it('has a 6px radius, the single overlay shadow and a scrim covering the viewport', () => {
    render(<Basic />)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveClass('ds-dialog')
    expect(dialog).toHaveStyle({ borderRadius: '6px' })
    const probe = document.createElement('div')
    probe.style.boxShadow = ds.shadow.overlay
    expect(dialog.style.boxShadow).toBe(probe.style.boxShadow)
    expect(dialog.style.boxShadow).not.toBe('')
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

  it('a 300-character body with no spaces wraps inside the dialog', () => {
    const long = 'x'.repeat(300)
    renderConfirm({ body: long })
    const para = screen.getByText(long)
    expect(para).toHaveStyle({ overflowWrap: 'anywhere' })
  })
})
