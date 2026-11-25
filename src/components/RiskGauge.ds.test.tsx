import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RiskGauge } from './RiskGauge'
import { ds } from '@theme/ds'

// RiskGauge.test.tsx keeps the behaviour pins; these pin the type, colour and caption
// the design system sets (02.5-02).

function scoreEl(score: number): HTMLElement {
  return screen.getByText(String(score))
}

function circles(container: HTMLElement): SVGCircleElement[] {
  return Array.from(container.querySelectorAll('circle'))
}

describe('RiskGauge on the design system', () => {
  it.each([
    ['sm', ds.fontSize.body],
    ['md', ds.fontSize.heading],
    ['lg', ds.fontSize.display],
  ] as const)('prints the score at the %s type size in weight strong', (size, expected) => {
    render(<RiskGauge score={42} level="medium" size={size} />)
    const holder = scoreEl(42).parentElement as HTMLElement
    expect(holder.style.fontSize).toBe(expected)
    expect(holder.style.fontWeight).toBe(String(ds.fontWeight.strong))
  })

  it('the score sits in a Num figure', () => {
    render(<RiskGauge score={42} level="medium" />)
    expect(scoreEl(42)).toHaveClass('ds-num')
  })

  it('writes the level word in sentence case with no text transform', () => {
    render(<RiskGauge score={80} level="high" />)
    const word = screen.getByText('High')
    expect(word.style.textTransform).toBe('')
  })

  it('the default caption reads Risk score', () => {
    render(<RiskGauge score={80} level="high" />)
    expect(screen.getByText('Risk score')).toBeInTheDocument()
  })

  it.each([
    ['high', ds.colors.status.breach.mark],
    ['medium', ds.colors.status.needs.mark],
    ['low', ds.colors.status.done.text],
  ] as const)('the %s arc takes its status colour', (level, colour) => {
    const { container } = render(<RiskGauge score={50} level={level} />)
    const [, arc] = circles(container)
    expect(arc.getAttribute('stroke')).toBe(colour)
  })

  it('the track takes the meter track colour and the arc has no transition', () => {
    const { container } = render(<RiskGauge score={50} level="low" />)
    const [track, arc] = circles(container)
    expect(track.getAttribute('stroke')).toBe(ds.colors.meter.track)
    expect(arc.style.transition).toBe('')
    expect(arc.getAttribute('stroke-linecap')).toBe('round')
  })
})
