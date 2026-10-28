import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CBAMReadiness } from './CBAMReadiness'

const rows = [
  {
    id: 'a',
    name: 'Steel coils',
    hs_code: '7208.10',
    country: 'EU',
    date: '2026-03-10',
    shipping_bill_no: '7654321',
    shipment_value: 100000,
    value_currency: 'INR',
    product: 'steel',
  },
]

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'not', 'order', 'limit']) b[m] = () => b
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(ok, fail)
    return b
  }
  return { supabase: { from: () => builder() } }
})

vi.mock('@/lib/api', () => ({
  sendWhatsAppOutreach: vi.fn(),
  estimateEmissions: vi.fn(),
}))

describe('CBAMReadiness phone layout', () => {
  it('puts the CBAM shipments table inside a table-wrap whose parent can shrink', async () => {
    const { container } = render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')

    const table = container.querySelector('table') as HTMLTableElement
    expect(table).not.toBeNull()
    const wrap = table.parentElement as HTMLElement
    expect(wrap).toHaveClass('table-wrap')
    expect(parseFloat((wrap.parentElement as HTMLElement).style.minWidth)).toBe(0)
  })

  it('gives the declaration and request buttons the 44px phone tap class', async () => {
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    const generate = await screen.findByRole('button', { name: /generate .* declaration/i })
    expect(generate).toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: /preview request/i })).toHaveClass('tap-44')
  })
})
