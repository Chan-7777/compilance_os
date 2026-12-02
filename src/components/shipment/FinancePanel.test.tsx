import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { FinancePanel, financeStatus } from './FinancePanel'
import type { GateStatus } from '@/types'

function setup(over: { gateStatus?: GateStatus; shippingBillNo?: string } = {}, onGoTo = vi.fn()) {
  const view = render(<FinancePanel shipment={over} onGoTo={onGoTo} />)
  const row = (name: string) => view.container.querySelector<HTMLElement>(`[data-finance="${name}"]`)!
  return { ...view, row, onGoTo }
}

describe('financeStatus', () => {
  it('maps the stored gate to a word and a tone', () => {
    expect(financeStatus('approved')).toEqual({ text: 'Compliance: Gate approved', tone: 'success' })
    expect(financeStatus('blocked')).toEqual({ text: 'Compliance: Gate blocked', tone: 'danger' })
    expect(financeStatus('pending')).toEqual({ text: 'Compliance: Checks not run yet', tone: 'neutral' })
    expect(financeStatus(undefined)).toEqual({ text: 'Compliance: Checks not run yet', tone: 'neutral' })
  })
})

describe('FinancePanel (D-12)', () => {
  it('an h2 Finance over Pre-shipment credit and Post-shipment credit', () => {
    setup()
    expect(screen.getByRole('heading', { level: 2, name: 'Finance' })).toBeInTheDocument()
    expect(screen.getByText('Pre-shipment credit')).toBeInTheDocument()
    expect(screen.getByText('Post-shipment credit')).toBeInTheDocument()
  })

  it('before a shipping bill: Pre-shipment is Available from Order, Post-shipment is Available after Customs', () => {
    const { row } = setup()
    expect(row('pre').textContent).toContain('Available from Order')
    expect(row('post').textContent).toContain('Available after Customs')
  })

  it('with a shipping bill recorded Post-shipment reads Available', () => {
    const { row } = setup({ shippingBillNo: 'SB-1' })
    expect(row('post').textContent).toContain('Available')
    expect(row('post').textContent).not.toContain('after Customs')
    expect(row('pre').textContent).toContain('Available from Order')
  })

  it.each([
    ['approved', 'Compliance: Gate approved', 'success'],
    ['blocked', 'Compliance: Gate blocked', 'danger'],
    ['pending', 'Compliance: Checks not run yet', 'neutral'],
    [undefined, 'Compliance: Checks not run yet', 'neutral'],
  ] as const)('gate %s: both rows carry "%s" in the %s tone', (gate, text, tone) => {
    const { row } = setup({ gateStatus: gate })
    for (const name of ['pre', 'post']) {
      const badge = Array.from(row(name).querySelectorAll<HTMLElement>('.ds-badge')).find((b) => b.textContent === text)
      expect(badge).toBeDefined()
      expect(badge!.getAttribute('data-variant')).toBe(tone)
    }
  })

  it('shows the same two rows whatever the gate says, so it is never hidden behind Checks', () => {
    for (const gate of ['approved', 'blocked', 'pending', undefined] as const) {
      const { container, unmount } = setup({ gateStatus: gate })
      expect(container.querySelectorAll('[data-finance]')).toHaveLength(2)
      unmount()
    }
  })

  it('draws no money, no lock and no Upgrade', () => {
    const { container } = setup({ gateStatus: 'approved', shippingBillNo: 'SB-1' })
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/\d/)
    expect(text).not.toMatch(/₹|Rs|\$|Upgrade|Locked|Unlock/i)
  })

  it('each row has a Go to finance documents button: Pre-shipment goes to order, Post-shipment to realisation', () => {
    const { onGoTo } = setup()
    const buttons = screen.getAllByRole('button', { name: 'Go to finance documents' })
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[0])
    expect(onGoTo).toHaveBeenLastCalledWith('order')
    fireEvent.click(buttons[1])
    expect(onGoTo).toHaveBeenLastCalledWith('realisation')
  })
})
