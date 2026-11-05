import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ds } from '@theme/ds'
import { Button } from './Button'
import { Banner } from './Banner'
import { Banner as DsBanner } from './ds/Banner'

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
