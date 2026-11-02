import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { StatStrip, type StatItem } from './StatStrip'
import { PENDING, NO_VALUE } from '@/lib/glyphs'

const LOADED: StatItem[] = [
  { label: 'Outstanding', values: ['₹12.4 L'], sub: 'across 6 shipments' },
  { label: 'Received', values: ['₹8 L'], sub: 'this quarter' },
  { label: 'Overdue', values: ['₹1.2 L'], sub: 'action required' },
  { label: 'Next deadline', values: ['15 Jul 2026'], sub: 'BRC-004' },
]

function waiting(label: string): StatItem {
  return { label, values: [], sub: 'none overdue', waiting: true }
}

describe('StatStrip structure', () => {
  it('renders one ds-stats group with a ds-stats__cell per stat, each with label, values and sub-line', () => {
    const { container } = render(<StatStrip stats={LOADED} label="Receipts summary" />)
    const strip = container.querySelector('.ds-stats') as HTMLElement
    expect(strip).toHaveAttribute('role', 'group')
    expect(strip).toHaveAttribute('aria-label', 'Receipts summary')
    const cells = strip.querySelectorAll('.ds-stats__cell')
    expect(cells).toHaveLength(4)
    LOADED.forEach((stat, i) => {
      const cell = cells[i] as HTMLElement
      expect(within(cell).getByText(stat.label)).toBeInTheDocument()
      expect(within(cell).getByText(stat.values[0])).toBeInTheDocument()
      expect(within(cell).getByText(String(stat.sub))).toBeInTheDocument()
    })
  })

  it('keeps the label directly inside its cell (Phase 1 query shape)', () => {
    render(<StatStrip stats={LOADED} />)
    expect(screen.getByText('Outstanding').parentElement).toHaveClass('ds-stats__cell')
  })

  it('styles the label 12px/600 muted and the value 24px/600 #1E293B in the number font', () => {
    render(<StatStrip stats={LOADED} />)
    expect(screen.getByText('Outstanding')).toHaveStyle({
      fontSize: '12px',
      fontWeight: '600',
      color: '#475569',
    })
    const value = screen.getByText('₹12.4 L')
    expect(value).toHaveClass('ds-num')
    expect(value).toHaveStyle({ fontSize: '24px', fontWeight: '600', color: '#1E293B' })
    expect(screen.getByText('across 6 shipments')).toHaveStyle({
      fontSize: '12px',
      fontWeight: '400',
      color: '#475569',
    })
  })
})

describe('StatStrip loading (EP-06, T-02-08)', () => {
  it('a waiting cell shows exactly one U+2013, an empty sub-line, aria-busy true and no zero', () => {
    const { container } = render(<StatStrip stats={[waiting('Overdue')]} />)
    const cell = container.querySelector('.ds-stats__cell') as HTMLElement
    expect(cell).toHaveAttribute('aria-busy', 'true')
    expect(PENDING.codePointAt(0)).toBe(0x2013)
    const values = cell.querySelectorAll('[data-part="value"]')
    expect(values).toHaveLength(1)
    expect(values[0].textContent).toBe('–')
    const sub = cell.querySelector('[data-part="sub"]') as HTMLElement
    expect(sub.textContent).toBe('')
    expect(cell.textContent).not.toMatch(/0/)
    expect(cell.textContent).not.toMatch(/none overdue/i)
  })

  it('four waiting stats give four dashes', () => {
    render(
      <StatStrip stats={[waiting('A stat'), waiting('B stat'), waiting('C stat'), waiting('D stat')]} />,
    )
    expect(screen.getAllByText('–')).toHaveLength(4)
  })

  it('ignores any values passed while waiting', () => {
    const { container } = render(
      <StatStrip stats={[{ label: 'Overdue', values: ['₹0'], waiting: true }]} />,
    )
    expect(container.textContent).not.toContain('₹0')
    expect(screen.getByText('–')).toBeInTheDocument()
  })

  it('a loaded cell is not aria-busy', () => {
    const { container } = render(<StatStrip stats={LOADED} />)
    container.querySelectorAll('.ds-stats__cell').forEach((cell) => {
      expect(cell).not.toHaveAttribute('aria-busy')
    })
  })

  it('a loaded stat with an empty value list shows the em dash', () => {
    render(<StatStrip stats={[{ label: 'Overdue', values: [] }]} />)
    expect(screen.getByText(NO_VALUE)).toBeInTheDocument()
    expect(screen.queryByText('–')).toBeNull()
  })
})

describe('StatStrip several currencies (EP-08, T-02-08)', () => {
  it('renders each value on its own ds-num line in the order given and never sums them', () => {
    const { container } = render(
      <StatStrip stats={[{ label: 'Outstanding', values: ['EUR 27,650', 'USD 12,000'] }]} />,
    )
    const lines = Array.from(container.querySelectorAll('[data-part="value"]'))
    expect(lines.map((l) => l.textContent)).toEqual(['EUR 27,650', 'USD 12,000'])
    lines.forEach((l) => expect(l).toHaveClass('ds-num'))
    expect(container.textContent).not.toContain('39,650')
    expect(container.textContent).not.toContain('EUR 27,650, USD')
  })
})

describe('StatStrip colour is never status (DS-06)', () => {
  it('uses #1E293B for every value and renders the sub-line node unchanged', () => {
    render(
      <StatStrip
        stats={[
          {
            label: 'Overdue',
            values: ['₹4 L'],
            sub: (
              <span data-testid="status-sub">
                <svg aria-hidden="true" />
                action required
              </span>
            ),
          },
          { label: 'Received', values: ['₹8 L'], sub: 'on track' },
        ]}
      />,
    )
    expect(screen.getByText('₹4 L')).toHaveStyle({ color: '#1E293B' })
    expect(screen.getByText('₹8 L')).toHaveStyle({ color: '#1E293B' })
    const sub = screen.getByTestId('status-sub')
    expect(sub).toHaveTextContent('action required')
    expect(sub.querySelector('svg')).not.toBeNull()
  })
})
