import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Num, Money, DateText } from './Num'
import { NBSP, NO_VALUE } from '@/lib/glyphs'

describe('DateText', () => {
  it('prints a date-only value as 15 Jul 2026 inside a ds-num span', () => {
    render(<DateText value="2026-07-15" />)
    const el = screen.getByText('15 Jul 2026')
    expect(el.tagName).toBe('SPAN')
    expect(el).toHaveClass('ds-num')
  })

  it('prints the em dash for null, undefined, empty and invalid values, still in a ds-num span', () => {
    for (const value of [null, undefined, '', 'abc', '2026-02-31']) {
      const { container, unmount } = render(<DateText value={value} />)
      const span = container.firstElementChild as HTMLElement
      expect(span).toHaveClass('ds-num')
      expect(span.textContent).toBe(NO_VALUE)
      unmount()
    }
  })
})

describe('Money', () => {
  it('compact prints lakh/crore with a no-break space between figure and unit', () => {
    const { container } = render(<Money amount={10340000} currency="INR" compact />)
    // getByText would fold the no-break space into a plain one, so read the raw text.
    const el = container.firstElementChild as HTMLElement
    expect(el.textContent).toBe(`₹1.03${NBSP}Cr`)
    expect(el).toHaveClass('ds-num')
    expect(el.textContent).not.toContain(String.fromCharCode(0x20))
  })

  it('without compact prints the full Indian grouping', () => {
    render(<Money amount={10340000} currency="INR" />)
    const el = screen.getByText('₹1,03,40,000')
    expect(el).toHaveClass('ds-num')
  })

  it('prints the em dash for a null or undefined amount, compact or not', () => {
    for (const compact of [true, false]) {
      for (const amount of [null, undefined]) {
        const { container, unmount } = render(<Money amount={amount} currency="INR" compact={compact} />)
        const span = container.firstElementChild as HTMLElement
        expect(span).toHaveClass('ds-num')
        expect(span.textContent).toBe(NO_VALUE)
        unmount()
      }
    }
  })

  it('prints the em dash, never NaN, for a non-finite amount (WR-01)', () => {
    for (const compact of [true, false]) {
      for (const amount of [NaN, Infinity, -Infinity]) {
        const { container, unmount } = render(<Money amount={amount} currency="INR" compact={compact} />)
        const span = container.firstElementChild as HTMLElement
        expect(span).toHaveClass('ds-num')
        expect(span.textContent).toBe(NO_VALUE)
        expect(span.textContent).not.toContain('NaN')
        unmount()
      }
    }
  })

  it('prints a negative rupee amount with the sign before the rupee sign (WR-01)', () => {
    render(<Money amount={-99999} currency="INR" />)
    expect(screen.getByText('-₹99,999')).toHaveClass('ds-num')
  })

  it('keeps a foreign currency in its own currency (compact passes through)', () => {
    render(<Money amount={27650} currency="EUR" compact />)
    expect(screen.getByText(/EUR/).textContent).toContain('27,650')
  })
})

describe('Num', () => {
  it('still renders a ds-num span with the title attribute', () => {
    render(<Num title="full id">BRC-1</Num>)
    const el = screen.getByText('BRC-1')
    expect(el).toHaveClass('ds-num')
    expect(el).toHaveAttribute('title', 'full id')
  })
})
