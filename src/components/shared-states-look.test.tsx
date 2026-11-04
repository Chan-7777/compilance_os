import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ds } from '@theme/ds'
import { LoadingSkeleton } from './LoadingSkeleton'
import { Spinner } from './Spinner'
import { Toast } from './Toast'

// Plan 02.1-03 (Release B-2): the look contract for the shared loading, notice,
// field, tab and modal components. Colours are read through the ds tokens so no
// hex is repeated here.

describe('LoadingSkeleton look', () => {
  it('is an aria-busy container with visually hidden Loading text', () => {
    const { container } = render(<LoadingSkeleton />)
    const root = container.querySelector('[aria-busy="true"]')
    expect(root).not.toBeNull()
    const hidden = root?.querySelector('.ds-visually-hidden')
    expect(hidden).not.toBeNull()
    expect(hidden).toHaveTextContent('Loading')
  })

  it('draws grey bars with the ds-skeleton class and a 4px radius', () => {
    const { container } = render(<LoadingSkeleton count={3} />)
    const bars = container.querySelectorAll('.ds-skeleton')
    expect(bars).toHaveLength(3)
    for (const bar of Array.from(bars)) {
      expect(bar).toHaveStyle({ backgroundColor: ds.colors.skeleton, borderRadius: '4px' })
    }
  })

  it('does not paint the bars white and keeps the circle round', () => {
    const { container } = render(<LoadingSkeleton variant="circle" />)
    const bar = container.querySelector('.ds-skeleton') as HTMLElement
    expect(bar.style.backgroundColor).not.toBe('')
    expect(bar).not.toHaveStyle({ backgroundColor: ds.colors.surface })
    expect(bar).toHaveStyle({ borderRadius: '50%' })
  })

  it('leaves the pulse to ds.css so reduced motion can stop it (no inline animation)', () => {
    const { container } = render(<LoadingSkeleton />)
    const bar = container.querySelector('.ds-skeleton') as HTMLElement
    expect(bar.style.animation).toBe('')
    expect(container.querySelector('style')).toBeNull()
  })
})

describe('Spinner look', () => {
  it('defaults to the teal accent with a divider-grey track', () => {
    render(<Spinner />)
    const spinner = screen.getByRole('status')
    expect(spinner).toHaveStyle({ borderTopColor: ds.colors.accent })
    expect(spinner).toHaveStyle({ borderRightColor: ds.colors.divider })
    expect(spinner).toHaveStyle({ borderBottomColor: ds.colors.divider })
    expect(spinner).toHaveStyle({ borderLeftColor: ds.colors.divider })
  })

  it('lets a passed colour win', () => {
    render(<Spinner color={ds.colors.onAccent} />)
    expect(screen.getByRole('status')).toHaveStyle({ borderTopColor: ds.colors.onAccent })
  })
})

describe('Toast look', () => {
  const TONES = {
    success: { icon: 'lucide-circle-check', border: ds.colors.status.done.border },
    error: { icon: 'lucide-circle-alert', border: ds.colors.status.breach.border },
    warning: { icon: 'lucide-triangle-alert', border: ds.colors.status.needs.border },
    info: { icon: 'lucide-info', border: ds.colors.status.info.border },
  } as const

  for (const type of Object.keys(TONES) as Array<keyof typeof TONES>) {
    const spec = TONES[type]
    it(`${type}: white surface, 1px tone border, ${spec.icon}, overlay shadow, 6px radius`, () => {
      render(<Toast message="Saved your ticks" type={type} />)
      const toast = screen.getByRole('alert')
      expect(toast).toHaveTextContent('Saved your ticks')
      expect(toast).toHaveStyle({
        backgroundColor: ds.colors.surface,
        color: ds.colors.text,
        boxShadow: ds.shadow.overlay,
        borderRadius: '6px',
      })
      expect(toast.style.border).toContain('1px solid')
      expect(toast).toHaveStyle({ borderColor: spec.border })
      const svg = toast.querySelector('svg')
      expect(svg).not.toBeNull()
      expect(svg?.getAttribute('class')).toContain(spec.icon)
    })
  }

  it('never fills a tone with the teal accent, and a warning is not teal', () => {
    for (const type of ['success', 'error', 'warning', 'info'] as const) {
      const { unmount } = render(<Toast message="x" type={type} />)
      const toast = screen.getByRole('alert')
      expect(toast).not.toHaveStyle({ backgroundColor: ds.colors.accent })
      expect(toast).not.toHaveStyle({ borderColor: ds.colors.accent })
      unmount()
    }
  })

  it('has a labelled close control with a line icon', () => {
    render(<Toast message="x" />)
    const close = screen.getByRole('button', { name: 'Close notice' })
    expect(close.querySelector('svg')?.getAttribute('class')).toContain('lucide-x')
    expect(close.className).toContain('tap-44')
  })
})
