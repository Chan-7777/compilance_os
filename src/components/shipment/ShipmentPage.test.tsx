import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ShipmentPage } from './ShipmentPage'
import type { CompanyProfile, Shipment } from '@/types'

const shipment = {
  id: 'Ab12-Cd34', name: 'Steel pipes batch 7', product: 'steel', country: 'DE', date: '2026-07-15',
  status: 'pending', riskScore: 20, hsCode: '7306',
} as unknown as Shipment
const profile = { name: 'Acme', products: [] } as unknown as CompanyProfile

const base = { companyProfile: profile, onBack: vi.fn(), onRetryLoad: vi.fn() }

describe('ShipmentPage frame (04-02)', () => {
  it('loading shows h1 Shipments and never "can\'t find"', () => {
    render(<ShipmentPage {...base} shipment={null} loadStatus="loading" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Shipments' })).toBeInTheDocument()
    expect(screen.queryByText(/can't find/)).toBeNull()
  })

  it('failed shows the banner and Retry loading calls onRetryLoad', () => {
    const onRetryLoad = vi.fn()
    render(<ShipmentPage {...base} onRetryLoad={onRetryLoad} shipment={null} loadStatus="failed" />)
    expect(screen.getByText("Couldn't load this shipment.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(onRetryLoad).toHaveBeenCalled()
  })

  it('not found shows the heading, the sentence and a primary Back that calls onBack', () => {
    const onBack = vi.fn()
    render(<ShipmentPage {...base} onBack={onBack} shipment={null} loadStatus="ready" />)
    expect(screen.getByRole('heading', { level: 2, name: "We can't find that shipment" })).toBeInTheDocument()
    expect(screen.getByText('It may have been deleted, or the link may be wrong.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to shipments' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('found: h1 name with focus, description, title, empty review slot, legacy detail, message', () => {
    const prev = document.title
    const { unmount } = render(
      <ShipmentPage {...base} shipment={shipment} loadStatus="ready"
        message={{ kind: 'ok', text: 'Saved.' }} legacyDetail={<div>old tools</div>} />,
    )
    const h1 = screen.getByRole('heading', { level: 1, name: 'Steel pipes batch 7' })
    expect(h1.closest('[tabindex="-1"]')).toBe(document.activeElement)
    expect(screen.getByText(/to .*, shipped 15 Jul 2026\./)).toBeInTheDocument()
    expect(document.title).toBe('Steel pipes batch 7 - Shipments')
    const slot = document.querySelector('[data-slot="ca-review"]')
    expect(slot).not.toBeNull()
    expect(slot!.textContent).toBe('')
    expect(screen.getByText('old tools')).toBeInTheDocument()
    expect(screen.getByText('Saved.')).toBeInTheDocument()
    unmount()
    expect(document.title).toBe(prev)
  })
})
