import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Skeleton, StateLoading } from './Skeleton'
import { EmptyState } from './EmptyState'
import { setViewport, resetViewport } from '@/test/viewport'

afterEach(() => {
  resetViewport()
})

describe('Skeleton', () => {
  it('rows variant: aria-busy container, hidden Loading text, five aria-hidden grey bars', () => {
    const { container } = render(<Skeleton />)
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveAttribute('aria-busy', 'true')
    const hidden = screen.getByText('Loading')
    expect(hidden).toHaveClass('ds-visually-hidden')
    const bars = root.querySelectorAll('.ds-skeleton')
    expect(bars).toHaveLength(5)
    bars.forEach((bar) => {
      expect(bar).toHaveAttribute('aria-hidden', 'true')
      expect(bar).toHaveStyle({ backgroundColor: '#E2E8F0', borderRadius: '4px' })
    })
    expect(root.querySelectorAll('[data-part="card"]')).toHaveLength(0)
  })

  it('rows prop sets the number of bars', () => {
    const { container } = render(<Skeleton rows={3} />)
    expect(container.querySelectorAll('.ds-skeleton')).toHaveLength(3)
  })

  it('cards variant: five bordered card outlines, each holding skeleton bars', () => {
    const { container } = render(<Skeleton variant="cards" />)
    const cards = container.querySelectorAll('[data-part="card"]')
    expect(cards).toHaveLength(5)
    cards.forEach((card) => {
      expect(card).toHaveStyle({ border: '1px solid #E2E8F0', borderRadius: '4px' })
      expect(card.querySelectorAll('.ds-skeleton').length).toBeGreaterThan(0)
    })
    expect(container.firstElementChild).toHaveAttribute('aria-busy', 'true')
  })

  it('shows no visible text other than the hidden Loading', () => {
    for (const variant of ['rows', 'cards'] as const) {
      const { container, unmount } = render(<Skeleton variant={variant} />)
      expect(container.textContent).toBe('Loading')
      unmount()
    }
  })
})

describe('StateLoading', () => {
  it('renders table rows at 1280', () => {
    setViewport(1280)
    const { container } = render(<StateLoading />)
    expect(container.querySelectorAll('[data-part="card"]')).toHaveLength(0)
    expect(container.querySelectorAll('.ds-skeleton')).toHaveLength(5)
  })

  it('renders card outlines at 390', () => {
    setViewport(390)
    const { container } = render(<StateLoading />)
    expect(container.querySelectorAll('[data-part="card"]')).toHaveLength(5)
  })

  it('renders card outlines at 640 and rows at 641 (same edge as the CSS)', () => {
    setViewport(640)
    const phone = render(<StateLoading />)
    expect(phone.container.querySelectorAll('[data-part="card"]')).toHaveLength(5)
    phone.unmount()
    setViewport(641)
    const wide = render(<StateLoading />)
    expect(wide.container.querySelectorAll('[data-part="card"]')).toHaveLength(0)
  })
})

describe('EmptyState', () => {
  it('renders the title as an 18px/600 h2 with a muted description of at most 560px', () => {
    render(
      <EmptyState
        title="No BRC / FIRC records yet"
        description="Add the first receipt to see what is still owed."
      />,
    )
    const h = screen.getByRole('heading', { level: 2, name: 'No BRC / FIRC records yet' })
    expect(h).toHaveStyle({ fontSize: '18px', fontWeight: '600' })
    const p = screen.getByText('Add the first receipt to see what is still owed.')
    expect(p.tagName).toBe('P')
    expect(p).toHaveStyle({ color: '#475569', maxWidth: '560px' })
  })

  it('headingLevel 3 renders an h3 instead', () => {
    render(<EmptyState title="Nothing here" description="Try again." headingLevel={3} />)
    expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull()
  })

  it('renders exactly one primary button that calls onAction once', async () => {
    const onAction = vi.fn()
    render(
      <EmptyState
        title="No BRC / FIRC records yet"
        description="Add the first receipt."
        actionLabel="Add BRC / FIRC record"
        onAction={onAction}
      />,
    )
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toHaveTextContent('Add BRC / FIRC record')
    expect(buttons[0]).toHaveAttribute('data-variant', 'primary')
    await userEvent.click(buttons[0])
    expect(onAction).toHaveBeenCalledTimes(1)
  })

  it('actionVariant secondary renders a secondary button', () => {
    render(
      <EmptyState
        title="Nothing"
        description="Nothing to show."
        actionLabel="Clear filters"
        onAction={() => {}}
        actionVariant="secondary"
      />,
    )
    expect(screen.getByRole('button')).toHaveAttribute('data-variant', 'secondary')
  })

  it('renders no button without an actionLabel', () => {
    render(<EmptyState title="Nothing" description="Nothing to show." />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('is left-aligned with 48px vertical padding and no icon or image', () => {
    const { container } = render(
      <EmptyState title="Nothing" description="Nothing to show." actionLabel="Add" onAction={() => {}} />,
    )
    const root = container.firstElementChild as HTMLElement
    expect(root.style.textAlign === '' || root.style.textAlign === 'left').toBe(true)
    expect(root).toHaveStyle({ padding: '48px 0' })
    expect(container.querySelector('svg')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
  })
})
