import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { JargonTip, J, JARGON } from './JargonTip'
import { ds } from '@theme/ds'
import { colors } from '@theme/index'

function normalise(prop: 'backgroundColor' | 'borderTopColor' | 'boxShadow', value: string): string {
  const probe = document.createElement('div')
  probe.style[prop] = value
  return probe.style[prop]
}

const DEFINITION = 'A fee on carbon-heavy imports'

function renderTip() {
  return render(<JargonTip term="CBAM" definition={DEFINITION} />)
}

describe('JargonTip characterisation', () => {
  it('hover shows the tooltip with the definition and leaving hides it', () => {
    renderTip()
    const trigger = screen.getByRole('definition')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    fireEvent.mouseEnter(trigger)
    expect(screen.getByRole('tooltip')).toHaveTextContent(DEFINITION)
    fireEvent.mouseLeave(trigger)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('focus shows the tooltip and blur hides it', () => {
    renderTip()
    const trigger = screen.getByRole('definition')
    fireEvent.focus(trigger)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    fireEvent.blur(trigger)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('the trigger is focusable and its aria-label is the term and definition', () => {
    renderTip()
    const trigger = screen.getByRole('definition')
    expect(trigger).toHaveAttribute('tabindex', '0')
    expect(trigger).toHaveAttribute('aria-label', `CBAM: ${DEFINITION}`)
  })

  it('J renders the JARGON definition in the trigger label', () => {
    render(<J term="FTA" />)
    expect(screen.getByRole('definition')).toHaveAttribute('aria-label', `FTA: ${JARGON.FTA}`)
  })

  it('J with an unknown term renders the bare text', () => {
    render(<J term="Zzz" />)
    expect(screen.getByText('Zzz')).toBeInTheDocument()
    expect(screen.queryByRole('definition')).not.toBeInTheDocument()
  })
})

describe('JargonTip on the design system (02.5-02)', () => {
  it('aria-describedby names the tooltip id while visible and is absent while hidden', () => {
    renderTip()
    const trigger = screen.getByRole('definition')
    expect(trigger).not.toHaveAttribute('aria-describedby')
    fireEvent.mouseEnter(trigger)
    const tip = screen.getByRole('tooltip')
    expect(tip.id).toBeTruthy()
    expect(trigger).toHaveAttribute('aria-describedby', tip.id)
    fireEvent.mouseLeave(trigger)
    expect(trigger).not.toHaveAttribute('aria-describedby')
  })

  it('a click opens the tooltip and a second click closes it', () => {
    renderTip()
    const trigger = screen.getByRole('definition')
    fireEvent.click(trigger)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    fireEvent.click(trigger)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('Escape on the focused trigger closes it', () => {
    renderTip()
    const trigger = screen.getByRole('definition')
    fireEvent.focus(trigger)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    fireEvent.keyDown(trigger, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('draws a decorative help icon and no question-mark text', () => {
    const { container } = renderTip()
    const trigger = screen.getByRole('definition')
    expect(container.textContent).not.toContain('?')
    const icons = container.querySelectorAll('svg')
    expect(icons).toHaveLength(1)
    expect(icons[0]).toHaveAttribute('aria-hidden', 'true')
    expect(trigger.style.fontWeight).toBe(String(ds.fontWeight.strong))
  })

  it('the tooltip box is left-aligned, 240px wide at most, padded 8px 16px and ignores the pointer', () => {
    renderTip()
    fireEvent.mouseEnter(screen.getByRole('definition'))
    const tip = screen.getByRole('tooltip')
    expect(tip.style.textAlign).toBe('left')
    expect(tip.style.maxWidth).toBe('240px')
    expect(tip.style.padding).toBe(`${ds.spacing.sm} ${ds.spacing.md}`)
    expect(tip.style.pointerEvents).toBe('none')
    expect(tip.style.zIndex).toBe('1000')
  })

  it('keeps the dark tooltip colours, radius, shadow and a matching arrow', () => {
    renderTip()
    fireEvent.mouseEnter(screen.getByRole('definition'))
    const tip = screen.getByRole('tooltip')
    expect(tip.style.backgroundColor).toBe(normalise('backgroundColor', colors.primary))
    expect(tip.style.backgroundColor).toBe(normalise('backgroundColor', ds.colors.text))
    expect(tip.style.color).toBe(normalise('backgroundColor', ds.colors.surface))
    expect(tip.style.borderRadius).toBe(ds.radius.overlay)
    expect(tip.style.boxShadow).toBe(normalise('boxShadow', ds.shadow.overlay))
    const arrow = tip.querySelector('span') as HTMLElement
    expect(arrow.style.borderTopColor).toBe(tip.style.backgroundColor)
  })
})
