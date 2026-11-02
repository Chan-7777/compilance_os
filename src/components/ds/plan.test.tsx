import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button } from './Button'
import { ReadOnlyScope, ReadOnlyNote } from './plan'

// Tracer for plan 02-07: the read-only state end to end. Write buttons are
// greyed (never removed) and one visible note says why (DS-09, E8, EP-22).

const READ_ONLY = 'View only - ask the owner'
const PENDING_NOTE = 'You can make changes once your access has loaded.'

function Area({ onSave = () => {}, onExport = () => {} }: { onSave?: () => void; onExport?: () => void }) {
  return (
    <>
      <ReadOnlyNote />
      <Button write onClick={onSave}>
        Save record
      </Button>
      <Button onClick={onExport}>Export</Button>
    </>
  )
}

describe('ReadOnlyScope readOnly', () => {
  it('greys a write button, keeps it focusable and inert, and points it at the note', async () => {
    const onSave = vi.fn()
    render(
      <ReadOnlyScope readOnly>
        <Area onSave={onSave} />
      </ReadOnlyScope>,
    )
    const save = screen.getByRole('button', { name: 'Save record' })
    expect(save.getAttribute('aria-disabled')).toBe('true')
    expect(save).toHaveStyle({ opacity: '0.5' })
    save.focus()
    expect(save).toHaveFocus()
    await userEvent.click(save)
    expect(onSave).not.toHaveBeenCalled()
    const note = screen.getByText(READ_ONLY).closest('p') as HTMLElement
    expect(note.id).not.toBe('')
    expect(save.getAttribute('aria-describedby')).toBe(note.id)
  })

  it('leaves a button without write enabled and working', async () => {
    const onExport = vi.fn()
    render(
      <ReadOnlyScope readOnly>
        <Area onExport={onExport} />
      </ReadOnlyScope>,
    )
    const exp = screen.getByRole('button', { name: 'Export' })
    expect(exp.getAttribute('aria-disabled')).toBeNull()
    await userEvent.click(exp)
    expect(onExport).toHaveBeenCalledTimes(1)
  })

  it('shows the note once, with an Eye icon, the exact ASCII-hyphen text on grey #F1F5F9', () => {
    const { container } = render(
      <ReadOnlyScope readOnly>
        <Area />
      </ReadOnlyScope>,
    )
    expect(screen.getAllByText(READ_ONLY)).toHaveLength(1)
    const note = screen.getByText(READ_ONLY).closest('p') as HTMLElement
    expect(note.textContent).toBe('View only - ask the owner')
    expect(note.textContent?.charCodeAt('View only '.length)).toBe(0x2d)
    expect(note.querySelector('svg.lucide-eye')).not.toBeNull()
    expect(container.querySelectorAll('svg.lucide-eye')).toHaveLength(1)
    expect(note).toHaveStyle({ backgroundColor: '#F1F5F9' })
  })

  it('wraps in its area: no nowrap and no text-overflow on the note', () => {
    render(
      <ReadOnlyScope readOnly>
        <ReadOnlyNote />
      </ReadOnlyScope>,
    )
    const note = screen.getByText(READ_ONLY).closest('p') as HTMLElement
    expect(note.style.whiteSpace).not.toBe('nowrap')
    expect(note.style.textOverflow).toBe('')
  })

  it('a reason prop replaces the read-only text', () => {
    render(
      <ReadOnlyScope readOnly reason="Only the owner can change plans">
        <Area />
      </ReadOnlyScope>,
    )
    expect(screen.getByText('Only the owner can change plans')).toBeInTheDocument()
    expect(screen.queryByText(READ_ONLY)).toBeNull()
  })
})

describe('ReadOnlyScope pending', () => {
  it('locks write buttons the same way and says access is loading', async () => {
    const onSave = vi.fn()
    render(
      <ReadOnlyScope pending>
        <Area onSave={onSave} />
      </ReadOnlyScope>,
    )
    const save = screen.getByRole('button', { name: 'Save record' })
    expect(save.getAttribute('aria-disabled')).toBe('true')
    save.focus()
    expect(save).toHaveFocus()
    await userEvent.click(save)
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByText(PENDING_NOTE)).toBeInTheDocument()
    expect(screen.queryByText(READ_ONLY)).toBeNull()
  })

  it('never shows the read-only text while pending, even with readOnly and a reason', () => {
    render(
      <ReadOnlyScope pending readOnly reason="Custom reason">
        <Area />
      </ReadOnlyScope>,
    )
    expect(screen.getByText(PENDING_NOTE)).toBeInTheDocument()
    expect(screen.queryByText(READ_ONLY)).toBeNull()
    expect(screen.queryByText('Custom reason')).toBeNull()
  })
})

describe('ReadOnlyScope owner', () => {
  it('lets write buttons work and renders no note', async () => {
    const onSave = vi.fn()
    const { container } = render(
      <ReadOnlyScope readOnly={false} pending={false}>
        <Area onSave={onSave} />
      </ReadOnlyScope>,
    )
    const save = screen.getByRole('button', { name: 'Save record' })
    expect(save.getAttribute('aria-disabled')).toBeNull()
    await userEvent.click(save)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(container.querySelector('p')).toBeNull()
  })

  it('moves the note and the lock when the same tree goes pending, then read-only, then owner', () => {
    const { rerender } = render(
      <ReadOnlyScope pending>
        <Area />
      </ReadOnlyScope>,
    )
    const save = () => screen.getByRole('button', { name: 'Save record' })
    expect(screen.getByText(PENDING_NOTE)).toBeInTheDocument()
    expect(save().getAttribute('aria-disabled')).toBe('true')

    rerender(
      <ReadOnlyScope readOnly>
        <Area />
      </ReadOnlyScope>,
    )
    expect(screen.getByText(READ_ONLY)).toBeInTheDocument()
    expect(screen.queryByText(PENDING_NOTE)).toBeNull()
    expect(save().getAttribute('aria-disabled')).toBe('true')

    rerender(
      <ReadOnlyScope>
        <Area />
      </ReadOnlyScope>,
    )
    expect(screen.queryByText(READ_ONLY)).toBeNull()
    expect(screen.queryByText(PENDING_NOTE)).toBeNull()
    expect(save().getAttribute('aria-disabled')).toBeNull()
  })
})
