import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ds } from '@theme/ds'
import { Button } from './Button'
import { Banner } from './Banner'
import { Banner as DsBanner } from './ds/Banner'
import { Badge, type BadgeVariant } from './Badge'
import { Card, CardTitle } from './Card'
import { PageHeader } from './PageHeader'
import { EmptyState } from './EmptyState'
import { PageHeader as DsPageHeader } from './ds/PageHeader'

// Release B-2 look contract for the live shared components (UI-SPEC "Release
// Mechanism" 5(b), Retrofit Map row 2). Each component keeps its path and props
// and takes its look from the ds tokens. data-variant stays as the caller passed it.

describe('Button', () => {
  it('primary is a flat teal fill with white text, no shadow, no lift', () => {
    render(<Button>Save</Button>)
    const btn = screen.getByRole('button')
    expect(btn).toHaveStyle({ backgroundColor: ds.colors.accent, color: ds.colors.onAccent })
    expect(btn).toHaveAttribute('data-variant', 'primary')
    expect(btn.className).toContain('ds-btn')
    expect(btn.style.boxShadow === '' || btn.style.boxShadow === 'none').toBe(true)
    expect(btn.style.transform).toBe('')
  })

  it('cta has the primary look and keeps its data-variant', () => {
    render(<Button variant="cta">Go</Button>)
    const btn = screen.getByRole('button')
    expect(btn).toHaveStyle({ backgroundColor: ds.colors.accent, color: ds.colors.onAccent })
    expect(btn).toHaveAttribute('data-variant', 'cta')
  })

  it('outline has the secondary look and keeps its data-variant', () => {
    render(<Button variant="outline">Cancel</Button>)
    const btn = screen.getByRole('button')
    expect(btn).toHaveStyle({ backgroundColor: ds.colors.surface, color: ds.colors.text })
    expect(btn.style.border).toContain('1px solid')
    expect(btn).toHaveStyle({ borderColor: ds.colors.inputBorder })
    expect(btn).toHaveAttribute('data-variant', 'outline')
  })

  it('secondary is white with a 1px input border', () => {
    render(<Button variant="secondary">Cancel</Button>)
    const btn = screen.getByRole('button')
    expect(btn).toHaveStyle({ backgroundColor: ds.colors.surface, borderColor: ds.colors.inputBorder })
  })

  it('ghost is transparent with accent text, danger is the destructive fill', () => {
    render(
      <>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Delete</Button>
      </>,
    )
    const ghost = screen.getByText('Ghost').closest('button') as HTMLButtonElement
    expect(ghost.style.backgroundColor).toBe('transparent')
    expect(ghost).toHaveStyle({ color: ds.colors.accent })
    expect(screen.getByText('Delete').closest('button')).toHaveStyle({ backgroundColor: ds.colors.destructive, color: ds.colors.onAccent })
  })

  it('uses the ds radius and font, with no inline min-height', () => {
    render(<Button size="lg">Big</Button>)
    const btn = screen.getByRole('button')
    expect(btn).toHaveStyle({ borderRadius: ds.radius.base })
    expect(btn.style.minHeight).toBe('')
  })

  it('merges a caller className with ds-btn', () => {
    render(<Button className="custom-btn">X</Button>)
    const btn = screen.getByRole('button')
    expect(btn).toHaveClass('ds-btn')
    expect(btn).toHaveClass('custom-btn')
  })

  it('loading: native disabled, aria-busy, spinner shown, onClick not called', () => {
    const onClick = vi.fn()
    render(<Button loading onClick={onClick}>Save</Button>)
    const btn = screen.getByRole('button')
    expect(btn).toBeDisabled()
    expect(btn).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('button-spinner')).toBeInTheDocument()
    fireEvent.click(btn)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('the injected style block has no hex literal, no box-shadow, no translateY, and keeps btn-spin', () => {
    const css = document.getElementById('cos-button-styles')?.textContent ?? ''
    expect(css).toContain('@keyframes btn-spin')
    expect(css).not.toContain('#')
    expect(css).not.toContain('box-shadow')
    expect(css).not.toContain('translateY')
    expect(css).toContain('var(--ds-accent-hover)')
  })
})

describe('Banner', () => {
  it('the live Banner is the ds Banner', () => {
    expect(Banner).toBe(DsBanner)
  })

  it('error kind has role alert and the alert icon; default Retry label is Retry', () => {
    const { container } = render(<Banner kind="error" text="Failed." onRetry={() => {}} />)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(container.querySelector('svg.lucide-circle-alert')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('ok kind has role status', () => {
    render(<Banner kind="ok" text="Saved." />)
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('the icon sits on the first text line (limitation b)', () => {
    const { container } = render(<Banner kind="error" text={'Line one\nLine two'} />)
    const svg = container.querySelector('svg') as SVGElement
    const wrapper = svg.parentElement as HTMLElement
    expect(wrapper.style.alignSelf).toBe('flex-start')
    expect(wrapper.style.height).toBe('1.5em')
    const text = screen.getByText(/Line one/)
    expect(text.style.whiteSpace).toBe('pre-line')
  })
})

describe('Badge', () => {
  type ToneKey = 'done' | 'needs' | 'breach' | 'info'
  // Typed as a Record so a new BadgeVariant member fails tsc until it is listed here.
  const EXPECTED: Record<BadgeVariant, ToneKey> = {
    default: 'info',
    primary: 'info',
    success: 'done',
    warning: 'needs',
    danger: 'breach',
    info: 'info',
    'success-soft': 'done',
    'warning-soft': 'needs',
    'danger-soft': 'breach',
    'info-soft': 'info',
    'amber-soft': 'needs',
    'risk-high': 'breach',
    'risk-medium': 'needs',
    'risk-low': 'done',
  }

  it.each(Object.entries(EXPECTED) as [BadgeVariant, ToneKey][])('%s renders the %s tone, 4px radius, 20px high', (variant, tone) => {
    render(<Badge variant={variant}>Label</Badge>)
    const badge = screen.getByText('Label')
    const look = ds.colors.status[tone]
    expect(badge).toHaveAttribute('data-variant', variant)
    expect(badge).toHaveStyle({
      backgroundColor: look.bg,
      color: look.text,
      borderColor: look.border,
      borderRadius: '4px',
      height: '20px',
      fontSize: '12px',
    })
    expect(badge.style.border).toContain('1px solid')
    expect(badge.style.backgroundColor).not.toBe('')
    expect(badge).not.toHaveStyle({ backgroundColor: ds.colors.accent })
  })

  it('all three sizes share the 20px height', () => {
    render(
      <>
        <Badge size="sm">a</Badge>
        <Badge size="md">b</Badge>
        <Badge size="lg">c</Badge>
      </>,
    )
    for (const t of ['a', 'b', 'c']) expect(screen.getByText(t)).toHaveStyle({ height: '20px' })
  })
})

describe('Card', () => {
  it.each(['default', 'outlined', 'elevated'] as const)('%s is a flat white box with a 1px divider border', variant => {
    render(<Card variant={variant}>Body</Card>)
    const card = screen.getByText('Body')
    expect(card).toHaveStyle({ backgroundColor: ds.colors.surface, borderColor: ds.colors.divider, borderRadius: '4px' })
    expect(card.style.border).toContain('1px solid')
    expect(card.style.boxShadow === '' || card.style.boxShadow === 'none').toBe(true)
    expect(card).toHaveAttribute('data-variant', variant)
  })

  it('CardTitle is the ds strong weight', () => {
    render(<CardTitle>Title</CardTitle>)
    expect(screen.getByText('Title')).toHaveStyle({ fontWeight: String(ds.fontWeight.strong) })
  })
})

describe('PageHeader', () => {
  it('the live PageHeader is the ds PageHeader', () => {
    expect(PageHeader).toBe(DsPageHeader)
  })

  it('renders one h1 with the title, the subtitle and the action', () => {
    render(<PageHeader title="Shipments" subtitle="All your shipments." action={<button type="button">Add</button>} />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Shipments')
    expect(screen.getByText('All your shipments.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument()
  })
})

describe('EmptyState', () => {
  function container() {
    return screen.getByRole('heading', { level: 3 }).parentElement as HTMLElement
  }

  it('is left-aligned with 48px vertical padding and no 300px minimum height', () => {
    render(<EmptyState title="No records" description="Add one." />)
    const box = container()
    expect(box.style.textAlign).not.toBe('center')
    expect(box.style.paddingTop).toBe('48px')
    expect(box.style.paddingBottom).toBe('48px')
    expect(box.style.minHeight).toBe('')
  })

  it('renders nothing from an icon prop (no svg, no emoji)', () => {
    const { container: root } = render(
      <EmptyState icon={<span data-testid="ico">icon</span>} title="No records" description="Add one." />,
    )
    expect(screen.queryByTestId('ico')).toBeNull()
    expect(root.querySelector('svg')).toBeNull()
  })

  it('title is an 18px strong h3 and the description is muted with a 560px measure', () => {
    render(<EmptyState title="No records" description="Add one." />)
    expect(screen.getByRole('heading', { level: 3 })).toHaveStyle({ fontSize: '18px', fontWeight: '600' })
    const desc = screen.getByText('Add one.')
    expect(desc).toHaveStyle({ color: ds.colors.textMuted, maxWidth: '560px' })
  })

  it('actionLabel renders one primary button calling onAction; secondaryLabel a ghost button calling onSecondaryAction', () => {
    const onAction = vi.fn()
    const onSecondary = vi.fn()
    render(
      <EmptyState title="T" description="D" actionLabel="Add record" onAction={onAction} secondaryLabel="Learn more" onSecondaryAction={onSecondary} />,
    )
    const primary = screen.getByRole('button', { name: 'Add record' })
    const secondary = screen.getByRole('button', { name: 'Learn more' })
    expect(primary).toHaveAttribute('data-variant', 'primary')
    expect(secondary).toHaveAttribute('data-variant', 'ghost')
    fireEvent.click(primary)
    fireEvent.click(secondary)
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onSecondary).toHaveBeenCalledTimes(1)
  })

  it('with neither label no button renders', () => {
    render(<EmptyState title="T" description="D" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
