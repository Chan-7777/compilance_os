import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { RiskScoreLegend } from './RiskScoreLegend'

const TITLE = /how is the risk score calculated/i

describe('RiskScoreLegend characterisation', () => {
  it('is closed at first: the title shows, the bands do not', () => {
    render(<RiskScoreLegend />)
    expect(screen.getByText('How is the risk score calculated?')).toBeInTheDocument()
    expect(screen.queryByText('0-30')).not.toBeInTheDocument()
  })

  it('opens to show the three bands and six factor lines, and closes again', () => {
    render(<RiskScoreLegend />)
    fireEvent.click(screen.getByText('How is the risk score calculated?'))
    expect(screen.getByText('0-30')).toBeInTheDocument()
    expect(screen.getByText('31-60')).toBeInTheDocument()
    expect(screen.getByText('61-100')).toBeInTheDocument()
    expect(screen.getByText('CBAM compliance')).toBeInTheDocument()
    expect(screen.getByText('ESG regulations')).toBeInTheDocument()
    expect(screen.getByText('Product standards')).toBeInTheDocument()
    expect(screen.getByText('Packaging rules')).toBeInTheDocument()
    expect(screen.getByText('Documentation')).toBeInTheDocument()
    expect(screen.getByText('FTA benefits')).toBeInTheDocument()
    expect(screen.getByText(/\(\+15-25 points\)/)).toBeInTheDocument()
    expect(screen.getByText(/\(-10 to -20 points\)/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('How is the risk score calculated?'))
    expect(screen.queryByText('0-30')).not.toBeInTheDocument()
  })
})

describe('RiskScoreLegend as a disclosure (02.5-02)', () => {
  it('the toggle is a real button with aria-expanded that follows the click', () => {
    render(<RiskScoreLegend />)
    const toggle = screen.getByRole('button', { name: TITLE })
    expect(toggle.tagName).toBe('BUTTON')
    expect(toggle).toHaveAttribute('type', 'button')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })

  it('aria-controls names an element that exists only while open', () => {
    const { container } = render(<RiskScoreLegend />)
    const toggle = screen.getByRole('button', { name: TITLE })
    const id = toggle.getAttribute('aria-controls')
    expect(id).toBeTruthy()
    expect(container.querySelector(`[id="${id}"]`)).toBeNull()
    fireEvent.click(toggle)
    expect(container.querySelector(`[id="${id}"]`)).not.toBeNull()
  })

  it('writes the bands in sentence case', () => {
    render(<RiskScoreLegend />)
    fireEvent.click(screen.getByRole('button', { name: TITLE }))
    expect(screen.getByText('Low risk', { exact: false })).toBeInTheDocument()
    expect(document.body.textContent).toContain('0-30 Low risk')
    expect(document.body.textContent).toContain('31-60 Medium risk')
    expect(document.body.textContent).toContain('61-100 High risk')
    expect(document.body.textContent).not.toMatch(/Low Risk|Medium Risk|High Risk/)
  })

  it('lists the six factors as li items of one ul', () => {
    const { container } = render(<RiskScoreLegend />)
    fireEvent.click(screen.getByRole('button', { name: TITLE }))
    const lists = container.querySelectorAll('ul')
    expect(lists).toHaveLength(1)
    expect(within(lists[0] as HTMLElement).getAllByRole('listitem')).toHaveLength(6)
  })

  it('has no div acting as a button', () => {
    const { container } = render(<RiskScoreLegend />)
    expect(container.querySelector('div[role="button"]')).toBeNull()
  })
})
