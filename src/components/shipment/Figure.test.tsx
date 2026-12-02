import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Figure } from './Figure'
import { Money } from '@/components/ds/Num'
import { LOADING, FAILED, ready } from './loadable'
import { PENDING } from '@/lib/glyphs'

const text = (c: HTMLElement) => c.textContent ?? ''

describe('Figure', () => {
  it('loading prints the en dash only, with no digit', () => {
    const { container } = render(<Figure value={LOADING} currency="INR" />)
    expect(text(container)).toBe(PENDING)
    expect(text(container)).not.toMatch(/\d/)
  })

  it('failed prints "Couldn\'t load." and, with onRetry, a Retry loading button that calls it', () => {
    const onRetry = vi.fn()
    const { container } = render(<Figure value={FAILED} currency="INR" onRetry={onRetry} />)
    expect(text(container)).toContain("Couldn't load.")
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('failed with no onRetry has no button', () => {
    render(<Figure value={FAILED} currency="INR" />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('ready with null prints "No data yet"', () => {
    const { container } = render(<Figure value={ready(null)} currency="INR" />)
    expect(text(container)).toBe('No data yet')
  })

  it('ready with 1234.5 in EUR prints what Money prints', () => {
    const shown = render(<Figure value={ready(1234.5)} currency="EUR" />).container
    const money = render(<Money amount={1234.5} currency="EUR" />).container
    expect(text(shown)).toBe(text(money))
    expect(text(shown)).toMatch(/1,234\.5/)
  })

  it('a real zero is a real figure (only missing data is not a zero)', () => {
    const { container } = render(<Figure value={ready(0)} currency="INR" />)
    expect(text(container)).toMatch(/0/)
    expect(text(container)).not.toContain('No data yet')
  })

  it('a non-finite number is missing data, not a figure', () => {
    const { container } = render(<Figure value={ready(Number.NaN)} currency="INR" />)
    expect(text(container)).toBe('No data yet')
  })

  it.each([
    ['loading', LOADING],
    ['failed', FAILED],
    ['ready with null', ready(null)],
  ])('%s never shows a 0, "Rs 0" or a rupee sign with 0', (_name, value) => {
    const { container } = render(<Figure value={value} currency="INR" onRetry={() => undefined} />)
    expect(text(container)).not.toMatch(/0/)
    expect(text(container)).not.toMatch(/Rs\s*0/)
    expect(text(container)).not.toMatch(/₹\s*0/)
  })
})
