import { describe, it, expect, vi } from 'vitest'
import { useEffect } from 'react'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useConfirm, type ConfirmOptions } from './use-confirm'

// Plan 02.2-02 task 1: a promise-returning confirm. Only the confirm button
// resolves true; Keep, Escape, a superseding request and unmount resolve false (T-02.2-04).

const FIRST: ConfirmOptions = {
  title: 'Send the claim?',
  body: 'line one\n\nline two',
  confirmLabel: 'Send claim',
  keepLabel: 'Not yet',
  confirmVariant: 'primary',
}

function Harness({ onAnswer, options = FIRST }: { onAnswer: (v: boolean) => void; options?: ConfirmOptions }) {
  const { confirm, dialog } = useConfirm()
  return (
    <>
      <button type="button" onClick={() => void confirm(options).then(onAnswer)}>
        Ask
      </button>
      {dialog}
    </>
  )
}

type Confirm = ReturnType<typeof useConfirm>['confirm']

// Hands confirm to the test body without a button, for the cases that ask twice or unmount.
function Probe({ onReady }: { onReady: (c: Confirm) => void }) {
  const { confirm, dialog } = useConfirm()
  useEffect(() => {
    onReady(confirm)
  }, [onReady, confirm])
  return <>{dialog}</>
}

describe('useConfirm', () => {
  it('renders no dialog until confirm is called', () => {
    render(<Harness onAnswer={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the dialog named by the title; the confirm label resolves true and closes it', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    render(<Harness onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    expect(screen.getByRole('dialog', { name: 'Send the claim?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send claim' })).toHaveAttribute('data-variant', 'primary')
    await user.click(screen.getByRole('button', { name: 'Send claim' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith(true)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Keep resolves false and closes', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    render(<Harness onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    await user.click(screen.getByRole('button', { name: 'Not yet' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith(false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Escape resolves false and closes', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    render(<Harness onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    await user.keyboard('{Escape}')
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith(false)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('can be asked again after an answer', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    render(<Harness onAnswer={onAnswer} />)
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    await user.click(screen.getByRole('button', { name: 'Not yet' }))
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    await user.click(screen.getByRole('button', { name: 'Send claim' }))
    expect(onAnswer.mock.calls).toEqual([[false], [true]])
  })

  it('a second confirm while one is open resolves the first false and shows the second request', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const handle: { ask: Confirm | null } = { ask: null }
    render(<Probe onReady={c => { handle.ask = c }} />)
    const ask = (o: ConfirmOptions) => handle.ask!(o)
    act(() => {
      void ask(FIRST).then(first)
    })
    expect(screen.getByRole('dialog', { name: 'Send the claim?' })).toBeInTheDocument()
    act(() => {
      void ask({ ...FIRST, title: 'Send the second?', confirmLabel: 'Send second' }).then(second)
    })
    await act(async () => {})
    expect(first).toHaveBeenCalledTimes(1)
    expect(first).toHaveBeenCalledWith(false)
    expect(second).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Send the second?' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Send the claim?' })).toBeNull()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Send second' }))
    expect(second).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledWith(true)
    expect(first).toHaveBeenCalledTimes(1)
  })

  it('unmounting while open resolves the pending promise false', async () => {
    const onAnswer = vi.fn()
    const handle: { ask: Confirm | null } = { ask: null }
    const { unmount } = render(<Probe onReady={c => { handle.ask = c }} />)
    act(() => {
      void handle.ask!(FIRST).then(onAnswer)
    })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    unmount()
    await act(async () => {})
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith(false)
  })

  it('a body passed as a ReactNode is shown', async () => {
    const user = userEvent.setup()
    function Rich() {
      const { confirm, dialog } = useConfirm()
      return (
        <>
          <button type="button" onClick={() => void confirm({ ...FIRST, body: <em>rich body</em> })}>
            Ask
          </button>
          {dialog}
        </>
      )
    }
    render(<Rich />)
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    expect(screen.getByText('rich body')).toBeInTheDocument()
  })
})
