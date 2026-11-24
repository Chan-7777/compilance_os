import { describe, it, expect, vi } from 'vitest'
import type { FormEvent, ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button, type ButtonVariant } from './Button'
import { SaveStatus } from './SaveStatus'
import { ReadOnlyContext, READ_ONLY_TEXT, ACCESS_PENDING_TEXT, type ReadOnlyState } from './read-only-context'

// Tracer for plan 02-03: the ds Button end to end (looks, loading, and the
// write lock that greys a control without removing it, DS-06, DS-09, EP-17).

const ALL_VARIANTS: ButtonVariant[] = ['primary', 'cta', 'secondary', 'outline', 'ghost', 'danger']

function locked(overrides: Partial<ReadOnlyState> = {}): ReadOnlyState {
  return { readOnly: true, pending: false, reason: READ_ONLY_TEXT, noteId: 'n1', ...overrides }
}

describe('ds Button looks', () => {
  it('primary is solid teal with white text and the ds-btn class at size md', () => {
    render(<Button>Save</Button>)
    const btn = screen.getByRole('button', { name: 'Save' })
    expect(btn).toHaveClass('ds-btn')
    expect(btn.getAttribute('data-variant')).toBe('primary')
    expect(btn.getAttribute('data-size')).toBe('md')
    expect(btn).toHaveStyle({ backgroundColor: '#0F766E', color: '#FFFFFF' })
  })

  it('legacy cta renders as primary and outline as secondary', () => {
    const { rerender } = render(<Button variant="cta">Go</Button>)
    expect(screen.getByRole('button').getAttribute('data-variant')).toBe('primary')
    rerender(<Button variant="outline">Go</Button>)
    expect(screen.getByRole('button').getAttribute('data-variant')).toBe('secondary')
  })

  it('secondary has a surface fill and an outlined border, ghost is transparent teal text, danger is red', () => {
    const { rerender } = render(<Button variant="secondary">A</Button>)
    expect(screen.getByRole('button')).toHaveStyle({ backgroundColor: '#FFFFFF', color: '#1E293B' })
    expect(screen.getByRole('button').style.border).toContain('1px solid')
    rerender(<Button variant="ghost">A</Button>)
    expect(screen.getByRole('button').style.backgroundColor).toBe('transparent')
    expect(screen.getByRole('button')).toHaveStyle({ color: '#0F766E' })
    rerender(<Button variant="danger">A</Button>)
    expect(screen.getByRole('button')).toHaveStyle({ backgroundColor: '#B91C1C', color: '#FFFFFF' })
  })

  it('no variant sets box-shadow or transform, and none sets an inline min-height', () => {
    for (const variant of ALL_VARIANTS) {
      const { unmount } = render(<Button variant={variant}>{variant}</Button>)
      const btn = screen.getByRole('button')
      expect(btn.style.boxShadow, `${variant} boxShadow`).toBe('')
      expect(btn.style.transform, `${variant} transform`).toBe('')
      expect(btn.style.minHeight, `${variant} minHeight`).toBe('')
      unmount()
    }
  })

  it('maps size sm, md and lg to data-size', () => {
    for (const size of ['sm', 'md', 'lg'] as const) {
      const { unmount } = render(<Button size={size}>x</Button>)
      expect(screen.getByRole('button').getAttribute('data-size')).toBe(size)
      unmount()
    }
  })

  it('defaults to type button and passes the disabled prop as the native attribute', () => {
    render(<Button disabled>x</Button>)
    const btn = screen.getByRole('button')
    expect(btn).toBeDisabled()
    expect(btn.getAttribute('type')).toBe('button')
  })

  it('fullWidth gives width 100%', () => {
    render(<Button fullWidth>x</Button>)
    expect(screen.getByRole('button')).toHaveStyle({ width: '100%' })
  })
})

describe('ds Button className and fill (02.4-02)', () => {
  it('keeps ds-btn and adds the caller class after it', () => {
    render(<Button className="tap-44">Save</Button>)
    const btn = screen.getByRole('button', { name: 'Save' })
    expect(btn.className).toBe('ds-btn tap-44')
    expect(btn).toHaveClass('ds-btn')
    expect(btn).toHaveClass('tap-44')
  })

  it('with no className renders class ds-btn exactly as before', () => {
    render(<Button>Save</Button>)
    expect(screen.getByRole('button', { name: 'Save' }).className).toBe('ds-btn')
  })

  it.each(ALL_VARIANTS)('%s never sets a background image inline (the hover overlay must not be fought)', (variant) => {
    render(<Button variant={variant}>Go</Button>)
    const btn = screen.getByRole('button', { name: 'Go' })
    expect(btn.style.backgroundImage).toBe('')
    expect(btn.getAttribute('style') ?? '').not.toMatch(/background-image|gradient/)
  })
})

describe('ds Button loading (EP-17)', () => {
  it('shows a ds-spin spinner, aria-busy and aria-disabled, stays focusable, ignores two clicks', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    const { container } = render(<Button loading onClick={onClick}>Save</Button>)
    const btn = screen.getByRole('button', { name: 'Save' })
    expect(btn.getAttribute('aria-busy')).toBe('true')
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    expect(btn).not.toBeDisabled()
    expect(container.querySelector('.ds-spin')).not.toBeNull()
    btn.focus()
    expect(btn).toHaveFocus()
    await user.click(btn)
    await user.click(btn)
    expect(onClick).toHaveBeenCalledTimes(0)
  })

  it('a button that is not loading has no aria-busy and no spinner', () => {
    const { container } = render(<Button>Save</Button>)
    expect(screen.getByRole('button').hasAttribute('aria-busy')).toBe(false)
    expect(container.querySelector('.ds-spin')).toBeNull()
  })
})

describe('ds Button write prop (DS-09)', () => {
  it('is inert outside a read-only scope: click works, no aria-disabled, no write attribute on the DOM', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(<Button write onClick={onClick}>Add</Button>)
    const btn = screen.getByRole('button', { name: 'Add' })
    expect(btn.hasAttribute('aria-disabled')).toBe(false)
    expect(btn.hasAttribute('write')).toBe(false)
    await user.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('greys a write button in a read-only scope but keeps it rendered, focusable and described', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(
      <ReadOnlyContext.Provider value={locked()}>
        <p id="n1">{READ_ONLY_TEXT}</p>
        <Button write onClick={onClick}>Add</Button>
      </ReadOnlyContext.Provider>,
    )
    const btn = screen.getByRole('button', { name: 'Add' })
    expect(btn).toBeInTheDocument()
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    expect(btn.getAttribute('aria-describedby')).toContain('n1')
    expect(btn.hasAttribute('write')).toBe(false)
    expect(btn).not.toBeDisabled()
    expect(btn.style.opacity).toBe('0.5')
    expect(btn.style.cursor).toBe('not-allowed')
    btn.focus()
    expect(btn).toHaveFocus()
    await user.click(btn)
    expect(onClick).toHaveBeenCalledTimes(0)
  })

  it('also locks while access is still pending (fails closed)', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(
      <ReadOnlyContext.Provider value={locked({ readOnly: false, pending: true, reason: ACCESS_PENDING_TEXT })}>
        <Button write onClick={onClick}>Add</Button>
      </ReadOnlyContext.Provider>,
    )
    const btn = screen.getByRole('button', { name: 'Add' })
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    await user.click(btn)
    expect(onClick).toHaveBeenCalledTimes(0)
  })

  it('merges the caller aria-describedby with the context note id', () => {
    render(
      <ReadOnlyContext.Provider value={locked()}>
        <Button write aria-describedby="mine">Add</Button>
      </ReadOnlyContext.Provider>,
    )
    const ids = (screen.getByRole('button').getAttribute('aria-describedby') ?? '').split(/\s+/)
    expect(ids).toContain('mine')
    expect(ids).toContain('n1')
  })

  it('does not lock a button without write inside a read-only scope', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(
      <ReadOnlyContext.Provider value={locked()}>
        <Button onClick={onClick}>Open</Button>
      </ReadOnlyContext.Provider>,
    )
    const btn = screen.getByRole('button', { name: 'Open' })
    expect(btn.hasAttribute('aria-disabled')).toBe(false)
    await user.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('SaveStatus failed: Retry saving is a write control, greyed in a read-only scope (WR-07)', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(
      <ReadOnlyContext.Provider value={locked()}>
        <SaveStatus state="failed" onRetry={onRetry} />
      </ReadOnlyContext.Provider>,
    )
    const btn = screen.getByRole('button', { name: 'Retry saving' })
    expect(btn.getAttribute('aria-disabled')).toBe('true')
    await user.click(btn)
    expect(onRetry).toHaveBeenCalledTimes(0)
  })

  it('SaveStatus failed: Retry saving still works outside a read-only scope (WR-07)', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(<SaveStatus state="failed" onRetry={onRetry} />)
    const btn = screen.getByRole('button', { name: 'Retry saving' })
    expect(btn.hasAttribute('aria-disabled')).toBe(false)
    await user.click(btn)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('exports the two fixed reason texts', () => {
    expect(READ_ONLY_TEXT).toBe('View only - ask the owner')
    expect(ACCESS_PENDING_TEXT).toBe('You can make changes once your access has loaded.')
  })
})

// Review WR-08: a loading or locked button is only aria-disabled, so it stays
// focusable; it must still never submit its form.
describe('ds Button never submits while inactive (WR-08)', () => {
  function renderInForm(button: ReactNode, scope?: ReadOnlyState) {
    const onSubmit = vi.fn((e: FormEvent) => e.preventDefault())
    render(
      <ReadOnlyContext.Provider value={scope ?? { readOnly: false, pending: false, reason: null, noteId: 'n1' }}>
        <form onSubmit={onSubmit}>{button}</form>
      </ReadOnlyContext.Provider>,
    )
    return onSubmit
  }

  it('a loading submit button does not submit and does not call onClick', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    const onSubmit = renderInForm(<Button type="submit" loading onClick={onClick}>Save</Button>)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledTimes(0)
    expect(onClick).toHaveBeenCalledTimes(0)
  })

  it('a write submit button in a read-only scope does not submit and does not call onClick', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    const onSubmit = renderInForm(<Button type="submit" write onClick={onClick}>Save</Button>, locked())
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledTimes(0)
    expect(onClick).toHaveBeenCalledTimes(0)
  })

  it('a write submit button while access is pending does not submit', async () => {
    const user = userEvent.setup()
    const onSubmit = renderInForm(
      <Button type="submit" write>Save</Button>,
      locked({ readOnly: false, pending: true, reason: ACCESS_PENDING_TEXT }),
    )
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledTimes(0)
  })

  it('an enabled submit button still submits and calls onClick', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    const onSubmit = renderInForm(<Button type="submit" onClick={onClick}>Save</Button>)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
