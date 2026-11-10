import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ds } from '@theme/ds'
import { PENDING } from '@/lib/glyphs'
import { ProgressBar } from './ProgressBar'

// ProgressBar shows one labelled share of a licence obligation (B-3, DS-01, DS-03).
// The caller computes the percent; the bar clamps it. Grey below 100%, the success
// colour at 100%, never teal (teal is for actions only), and never "0%" before the
// value has loaded.

function fill(container: HTMLElement): HTMLElement {
  return container.querySelector('[data-part="fill"]') as HTMLElement
}

describe('ProgressBar with a value', () => {
  it('45%: progressbar role, aria values, a visible label it is named by, and the neutral fill', () => {
    const { container } = render(<ProgressBar label="Export obligation met" percent={45} />)
    const bar = screen.getByRole('progressbar', { name: 'Export obligation met' })
    expect(bar).toHaveAttribute('aria-valuemin', '0')
    expect(bar).toHaveAttribute('aria-valuemax', '100')
    expect(bar).toHaveAttribute('aria-valuenow', '45')
    expect(bar).toHaveAttribute('aria-valuetext', '45%')
    expect(bar).not.toHaveAttribute('aria-busy')
    expect(screen.getByText('Export obligation met')).toBeVisible()
    expect(container.textContent).toContain('45%')
    expect(fill(container)).toHaveStyle({ width: '45%', background: ds.colors.meter.normal })
    expect(fill(container).getAttribute('data-tone')).toBe('neutral')
  })

  it('uses valueText for the spoken value when given', () => {
    render(<ProgressBar label="Imports used" percent={45} valueText="Rs 4.5 lakh of Rs 10 lakh used" />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Rs 4.5 lakh of Rs 10 lakh used')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '45')
  })

  it('100%: the success colour, not teal', () => {
    const { container } = render(<ProgressBar label="Obligation" percent={100} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    expect(fill(container)).toHaveStyle({ width: '100%', background: ds.colors.status.done.text })
    expect(fill(container).getAttribute('data-tone')).toBe('success')
    expect(fill(container).getAttribute('style') ?? '').not.toContain(ds.colors.accent.toLowerCase())
  })

  it('clamps above 100 to 100, with the success colour', () => {
    const { container } = render(<ProgressBar label="Obligation" percent={140} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '100%')
    expect(fill(container)).toHaveStyle({ width: '100%' })
    expect(fill(container).getAttribute('data-tone')).toBe('success')
  })

  it('clamps a negative percent to 0, a real zero rather than loading', () => {
    const { container } = render(<ProgressBar label="Obligation" percent={-12} />)
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '0')
    expect(bar).not.toHaveAttribute('aria-busy')
    expect(fill(container)).toHaveStyle({ width: '0%' })
    expect(container.textContent).toContain('0%')
  })

  it('shows whole percents: 99.6 is 99, never rounded up to a complete bar', () => {
    const { container } = render(<ProgressBar label="Obligation" percent={99.6} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '99')
    expect(fill(container).getAttribute('data-tone')).toBe('neutral')
  })
})

describe('ProgressBar before the value has loaded', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['NaN', Number.NaN],
  ])('%s: busy, "Loading", the en dash, an empty track and no 0%%', (_name, percent) => {
    const { container } = render(<ProgressBar label="Export obligation met" percent={percent} />)
    const bar = screen.getByRole('progressbar', { name: 'Export obligation met' })
    expect(bar).toHaveAttribute('aria-busy', 'true')
    expect(bar).toHaveAttribute('aria-valuetext', 'Loading')
    expect(bar).not.toHaveAttribute('aria-valuenow')
    expect(container.textContent).toContain(PENDING)
    expect(container.textContent).not.toContain('0%')
    expect(fill(container)).toHaveStyle({ width: '0%' })
  })
})
