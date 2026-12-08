import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

const rec = vi.hoisted(() => ({
  loadShipmentRow: vi.fn(), loadInvoicesFor: vi.fn(), loadIgstClaimsFor: vi.fn(),
  loadBrcRecordsFor: vi.fn(), loadLineFiguresFor: vi.fn(),
}))
vi.mock('./records', async () => ({ ...(await vi.importActual<typeof import('./records')>('./records')), ...rec }))

import { ShipmentPage } from './ShipmentPage'
import type { CompanyProfile, Shipment } from '@/types'

const shipment = {
  id: 'Ab12-Cd34', name: 'Steel pipes batch 7', product: 'steel', country: 'DE', date: '2026-07-15',
  status: 'pending', riskScore: 20, hsCode: '7306',
} as unknown as Shipment
const profile = { name: 'Acme', products: [] } as unknown as CompanyProfile

beforeEach(() => {
  rec.loadShipmentRow.mockReset().mockResolvedValue(null)
  rec.loadInvoicesFor.mockReset().mockResolvedValue([])
  rec.loadIgstClaimsFor.mockReset().mockResolvedValue([])
  rec.loadBrcRecordsFor.mockReset().mockResolvedValue([])
  rec.loadLineFiguresFor.mockReset().mockResolvedValue(null)
})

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

  it('found: h1 name with focus, description, title, empty review slot, the stages, message', () => {
    const prev = document.title
    const { unmount } = render(
      <ShipmentPage {...base} shipment={shipment} loadStatus="ready"
        message={{ kind: 'ok', text: 'Saved.' }} />,
    )
    const h1 = screen.getByRole('heading', { level: 1, name: 'Steel pipes batch 7' })
    expect(h1.closest('[tabindex="-1"]')).toBe(document.activeElement)
    expect(screen.getByText(/to .*, shipped 15 Jul 2026\./)).toBeInTheDocument()
    expect(document.title).toBe('Steel pipes batch 7 - Shipments')
    const slot = document.querySelector('[data-slot="ca-review"]')
    expect(slot).not.toBeNull()
    expect(slot!.textContent).toBe('')
    expect(document.getElementById('stage-order')).not.toBeNull()
    expect(screen.getByText('Saved.')).toBeInTheDocument()
    unmount()
    expect(document.title).toBe(prev)
  })

  it('strip: pre-Customs shipment with a draft invoice and no BRC (04-03)', async () => {
    rec.loadInvoicesFor.mockResolvedValue([{ invoice: { status: 'draft' }, lines: [] }])
    render(<ShipmentPage {...base} shipment={shipment} loadStatus="ready" />)
    // 04-07: the stage headers share these names, so the strip is addressed through its nav.
    const strip = () => within(screen.getByRole('navigation', { name: 'Shipment pipeline' }))
    await waitFor(() => expect(strip().getByRole('button', { name: /Docs/ })).toHaveTextContent('Done'))
    expect(strip().getByRole('button', { name: /Order/ })).toHaveTextContent('Done')
    expect(strip().getByRole('button', { name: /Checks/ })).toHaveTextContent('In progress')
    expect(strip().getByRole('button', { name: /Customs/ })).toHaveTextContent('Not started')
    expect(strip().getByRole('button', { name: /Shipped/ })).toHaveTextContent('No data yet')
    expect(strip().getByRole('button', { name: /Realisation/ })).toHaveTextContent('Not started')
    expect(strip().getByRole('button', { name: /Closure/ })).toHaveTextContent('No data yet')
  })

  it('strip: a failed invoices load shows the warning and Docs shows the en dash', async () => {
    rec.loadInvoicesFor.mockRejectedValue(new Error("Couldn't load invoices."))
    render(<ShipmentPage {...base} shipment={shipment} loadStatus="ready" />)
    await waitFor(() =>
      expect(screen.getByText('Some records did not load, so stage status may be incomplete.')).toBeInTheDocument())
    expect(within(screen.getByRole('navigation', { name: 'Shipment pipeline' })).getByRole('button', { name: /Docs/ })).toHaveTextContent('–')
  })
})

describe('right column by width (04-06, D-07)', () => {
  const original = window.innerWidth
  afterEach(() => { window.innerWidth = original })

  const headings = () => ({
    strip: screen.getByRole('navigation', { name: /./ }),
    recoveries: screen.getByRole('heading', { level: 2, name: 'Recoveries' }),
    finance: screen.getByRole('heading', { level: 2, name: 'Finance' }),
    records: screen.getByRole('heading', { level: 2, name: 'Records for this shipment' }),
    legacy: document.getElementById('stage-order') as HTMLElement,
  })
  const before = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  const renderAt = (width: number) => {
    window.innerWidth = width
    render(<ShipmentPage {...base} shipment={shipment} loadStatus="ready" />)
  }

  it('at 1280px an aside after the main column holds Recoveries then Finance', () => {
    renderAt(1280)
    const h = headings()
    const aside = screen.getByRole('complementary')
    expect(aside).toContainElement(h.recoveries)
    expect(aside).toContainElement(h.finance)
    expect(before(h.recoveries, h.finance)).toBe(true)
    expect(before(h.records, aside)).toBe(true)
    expect(before(h.legacy, aside)).toBe(true)
  })

  it('at 390px the order is strip, Recoveries, Finance, Records for this shipment, then the stages area', () => {
    renderAt(390)
    const h = headings()
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(before(h.strip, h.recoveries)).toBe(true)
    expect(before(h.recoveries, h.finance)).toBe(true)
    expect(before(h.finance, h.records)).toBe(true)
    expect(before(h.records, h.legacy)).toBe(true)
  })

  it('at 800px Recoveries and Finance come before Records, side by side in two columns', () => {
    renderAt(800)
    const h = headings()
    expect(before(h.strip, h.recoveries)).toBe(true)
    expect(before(h.finance, h.records)).toBe(true)
    const pair = h.recoveries.closest('section')!.parentElement!
    expect(pair).toContainElement(h.finance)
    expect(pair.style.gridTemplateColumns).toContain('280px')
  })
})

describe('ShipmentPage body size (04-11, Q12)', () => {
  it('the page root carries ds-shipment-page and ds.css holds exactly one rule setting body to 16px', async () => {
    const { container } = render(<ShipmentPage {...base} shipment={shipment} loadStatus="ready" />)
    expect(container.querySelector('.ds-shipment-page')).not.toBeNull()
    const { readFileSync } = await import('node:fs')
    const css = readFileSync('src/components/ds/ds.css', 'utf8')
    const rules = css.match(/\.ds-shipment-page\s*\{[^}]*\}/g) ?? []
    expect(rules).toHaveLength(1)
    expect(rules[0]).toMatch(/--ds-fs-body:\s*16px/)
  })
})

describe('review slot (06-08)', () => {
  it('holds the review node it is given', () => {
    render(<ShipmentPage {...base} shipment={shipment} loadStatus="ready" review={<p>review here</p>} />)
    expect(document.querySelector('[data-slot="ca-review"]')?.textContent).toBe('review here')
  })
})
