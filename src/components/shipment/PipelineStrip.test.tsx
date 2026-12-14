import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { PipelineStrip } from './PipelineStrip'
import { stageStatusFor } from './stage-status'
import { LOADING, FAILED, ready } from './loadable'

const shipment = { gateStatus: 'pending', shippingBillNo: undefined, status: 'pending' } as const

const strip = (over: Partial<Parameters<typeof stageStatusFor>[0]> = {}, props: { onSelect?: () => void; onRetry?: () => void } = {}) =>
  render(
    <PipelineStrip
      result={stageStatusFor({ shipment, invoices: ready([{ status: 'issued' as const }]), brc: ready([]), ...over })}
      onSelect={props.onSelect ?? vi.fn()}
      onRetry={props.onRetry ?? vi.fn()}
    />,
  )

describe('PipelineStrip', () => {
  it('is a nav named Shipment pipeline with seven buttons in order', () => {
    strip()
    const nav = screen.getByRole('navigation', { name: 'Shipment pipeline' })
    const items = within(nav).getAllByRole('listitem')
    expect(items).toHaveLength(7)
    const labels = within(nav).getAllByRole('button').map((b) => b.textContent)
    expect(labels[0]).toContain('Order')
    expect(labels[1]).toContain('Checks')
    expect(labels[2]).toContain('Docs')
    expect(labels[3]).toContain('Customs')
    expect(labels[4]).toContain('Shipped')
    expect(labels[5]).toContain('Realisation')
    expect(labels[6]).toContain('Closure')
    for (const b of within(nav).getAllByRole('button')) expect(b).toHaveAttribute('type', 'button')
  })

  it('shows state words and marks the current item aria-current step', () => {
    strip()
    expect(screen.getByRole('button', { name: /Order/ })).toHaveTextContent('Done')
    const checks = screen.getByRole('button', { name: /Checks/ })
    expect(checks).toHaveTextContent('In progress')
    expect(checks).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('button', { name: /Docs/ })).toHaveTextContent('Done')
    expect(screen.getByRole('button', { name: /Customs/ })).toHaveTextContent('Not started')
    expect(screen.getByRole('button', { name: /Shipped/ })).toHaveTextContent('Not started')
    expect(screen.getByRole('button', { name: /Closure/ })).toHaveTextContent('Not started')
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('aria-current'))).toHaveLength(1)
  })

  it('loading: every word is the en dash, every button disabled, no Done', () => {
    strip({ invoices: LOADING })
    for (const b of screen.getAllByRole('button')) {
      expect(b).toBeDisabled()
      expect(b.textContent).toContain('–')
    }
    expect(screen.queryByText('Done')).toBeNull()
  })

  it('incomplete: warning with Retry loading; failed item shows the en dash', () => {
    const onRetry = vi.fn()
    strip({ invoices: FAILED }, { onRetry })
    expect(screen.getByText('Some records did not load, so stage status may be incomplete.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Docs/ })).toHaveTextContent('–')
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('click calls onSelect with the stage key', () => {
    const onSelect = vi.fn()
    strip({}, { onSelect })
    fireEvent.click(screen.getByRole('button', { name: /Customs/ }))
    expect(onSelect).toHaveBeenCalledWith('customs')
  })

  it('a blocked gate reads Blocked', () => {
    strip({ shipment: { ...shipment, gateStatus: 'blocked' } })
    expect(screen.getByRole('button', { name: /Checks/ })).toHaveTextContent('Blocked')
  })

  it('buttons are at least the tap height', () => {
    strip()
    for (const b of screen.getAllByRole('button')) expect(b.style.minHeight).toBe('44px')
  })
})
