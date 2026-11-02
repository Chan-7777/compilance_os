import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button } from './Button'
import { ReadOnlyScope, ReadOnlyNote, UsageMeter } from './plan'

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

// ---- UsageMeter (Task 2) --------------------------------------------------

const SHIPMENT = { one: 'active shipment', other: 'active shipments' }
const AI_CHECK = { one: 'AI check', other: 'AI checks' }
const NORMAL = '#64748B'
const WARN = '#B45309'
const LIMIT = '#B91C1C'
const DASH = '–'

function figures(container: HTMLElement): string {
  return container.querySelector('[data-part="figures"]')?.textContent ?? ''
}
function fill(container: HTMLElement): HTMLElement {
  return container.querySelector('[data-part="fill"]') as HTMLElement
}
function meter(used: number | undefined, limit: number | undefined, extra: Record<string, unknown> = {}) {
  return render(<UsageMeter label="AI checks" used={used} limit={limit} unit={AI_CHECK} {...extra} />)
}

describe('UsageMeter at the limit', () => {
  it('limit 1: singular unit, red fill, message and a primary Upgrade plan button', () => {
    const { container } = render(
      <UsageMeter label="Active shipments" used={1} limit={1} unit={SHIPMENT} onUpgrade={() => {}} />,
    )
    expect(figures(container)).toBe('1 of 1 active shipment')
    expect(fill(container).getAttribute('data-tone')).toBe('limit')
    expect(fill(container)).toHaveStyle({ backgroundColor: LIMIT })
    expect(screen.getByText("You've used your 1 active shipment.")).toBeInTheDocument()
    const up = screen.getByRole('button', { name: 'Upgrade plan' })
    expect(up.getAttribute('data-variant')).toBe('primary')
  })

  it('limit 3 with a period and reset date: the full sentence', () => {
    meter(3, 3, { period: 'this month', resetsOn: '2026-11-01', onUpgrade: () => {} })
    expect(
      screen.getByText("You've used all 3 AI checks this month. They reset on 1 Nov 2026."),
    ).toBeInTheDocument()
  })

  it('limit 0 used 0 is at the limit and says so', () => {
    const { container } = meter(0, 0, { period: 'this month' })
    expect(fill(container).getAttribute('data-tone')).toBe('limit')
    expect(screen.getByRole('status').textContent).not.toBe('')
  })

  it('shows the message even when no onUpgrade is given, but then no button', () => {
    meter(3, 3, { period: 'this month' })
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upgrade plan' })).toBeNull()
  })

  it('clicking Upgrade plan calls onUpgrade once', async () => {
    const onUpgrade = vi.fn()
    meter(3, 3, { onUpgrade })
    await userEvent.click(screen.getByRole('button', { name: 'Upgrade plan' }))
    expect(onUpgrade).toHaveBeenCalledTimes(1)
  })
})

describe('UsageMeter below the limit', () => {
  it('2 of 3: figures, grey fill at 66%, reset caption, no message', () => {
    const { container } = meter(2, 3, { period: 'this month', resetsOn: '2026-11-01' })
    expect(figures(container)).toBe('2 of 3 AI checks this month')
    expect(fill(container).getAttribute('data-tone')).toBe('normal')
    expect(fill(container)).toHaveStyle({ backgroundColor: NORMAL, width: '66%' })
    expect(screen.getByText('Resets 1 Nov 2026')).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('has no reset caption without resetsOn', () => {
    meter(2, 3)
    expect(screen.queryByText(/^Resets/)).toBeNull()
  })

  it('draws a 4px track in #E2E8F0 with a 4px-radius fill', () => {
    const { container } = meter(2, 3)
    const track = screen.getByRole('progressbar')
    expect(track).toHaveStyle({ height: '4px', backgroundColor: '#E2E8F0', borderRadius: '4px' })
    expect(fill(container)).toHaveStyle({ borderRadius: '4px' })
  })

  it.each([
    [79, 100, 'normal', NORMAL],
    [80, 100, 'warn', WARN],
    [99, 100, 'warn', WARN],
    [100, 100, 'limit', LIMIT],
    [120, 100, 'limit', LIMIT],
    [4, 5, 'warn', WARN],
    [2, 3, 'normal', NORMAL],
  ])('used %i of %i is %s', (used, limit, tone, colour) => {
    const { container } = meter(used, limit)
    expect(fill(container).getAttribute('data-tone')).toBe(tone)
    expect(fill(container)).toHaveStyle({ backgroundColor: colour })
  })

  it('caps the fill width at 100% when used is above the limit', () => {
    const { container } = meter(120, 100)
    expect(fill(container)).toHaveStyle({ width: '100%' })
  })

  it('treats a negative used as 0', () => {
    const { container } = meter(-4, 3)
    expect(figures(container)).toBe('0 of 3 AI checks')
    expect(fill(container)).toHaveStyle({ width: '0%' })
  })
})

describe('UsageMeter before usage has loaded', () => {
  it.each([
    ['used undefined', undefined, 3],
    ['limit undefined', 2, undefined],
    ['both undefined', undefined, undefined],
  ])('%s: dash figures, busy, empty grey track, no colour and no message', (_n, used, limit) => {
    const { container } = meter(used, limit, { period: 'this month', onUpgrade: () => {} })
    expect(figures(container)).toBe(`${DASH} of ${DASH} AI checks this month`)
    expect(container.textContent).not.toContain('0 of')
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-busy')).toBe('true')
    expect(bar.getAttribute('aria-valuetext')).toBe('Loading')
    expect(bar.hasAttribute('aria-valuenow')).toBe(false)
    expect(fill(container)).toHaveStyle({ width: '0%' })
    expect(fill(container).hasAttribute('data-tone')).toBe(false)
    expect(container.textContent).not.toMatch(/%/)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('treats NaN and Infinity as not loaded', () => {
    const { container } = meter(Number.NaN, Number.POSITIVE_INFINITY)
    expect(screen.getByRole('progressbar').getAttribute('aria-busy')).toBe('true')
    expect(figures(container)).toContain(DASH)
  })

  it('is not busy once loaded', () => {
    meter(2, 3)
    expect(screen.getByRole('progressbar').hasAttribute('aria-busy')).toBe(false)
  })
})

describe('UsageMeter accessibility', () => {
  it('exposes a progressbar with min, max, now and text', () => {
    meter(2, 3, { period: 'this month' })
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-valuemin')).toBe('0')
    expect(bar.getAttribute('aria-valuemax')).toBe('3')
    expect(bar.getAttribute('aria-valuenow')).toBe('2')
    expect(bar.getAttribute('aria-valuetext')).toBe('2 of 3 AI checks this month')
  })

  it('caps aria-valuenow at the limit but keeps the true figure in the text', () => {
    meter(4, 3, { period: 'this month' })
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe('3')
    expect(bar.getAttribute('aria-valuetext')).toBe('4 of 3 AI checks this month')
  })

  it('names the bar with its label', () => {
    meter(2, 3)
    expect(screen.getByRole('progressbar', { name: 'AI checks' })).toBeInTheDocument()
  })
})

describe('UsageMeter colour', () => {
  it('never uses teal except on the Upgrade plan button', () => {
    for (const [used, limit] of [
      [undefined, 3],
      [1, 3],
      [4, 5],
      [3, 3],
    ] as const) {
      const { container, unmount } = meter(used, limit, { period: 'this month', onUpgrade: () => {} })
      for (const el of Array.from(container.querySelectorAll('*'))) {
        if (el.closest('button')) continue
        const style = (el.getAttribute('style') ?? '').toLowerCase()
        expect(style).not.toContain('#0f766e')
        expect(style).not.toContain('rgb(15, 118, 110)')
      }
      unmount()
    }
  })
})
