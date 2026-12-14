import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react'
import { useState } from 'react'

const rec = vi.hoisted(() => ({
  loadShipmentRow: vi.fn(), loadInvoicesFor: vi.fn(), loadIgstClaimsFor: vi.fn(),
  loadBrcRecordsFor: vi.fn(), loadLineFiguresFor: vi.fn(),
}))
vi.mock('./records', async () => ({ ...(await vi.importActual<typeof import('./records')>('./records')), ...rec }))
// 04-08: the packing list prints through a new window; the test only watches the call.
vi.mock('@/lib/invoice-documents', async () => ({
  ...(await vi.importActual<typeof import('@/lib/invoice-documents')>('@/lib/invoice-documents')),
  printPackingList: vi.fn(),
}))

import { printPackingList } from '@/lib/invoice-documents'
import { CustomsStage } from './CustomsStage'
import { ShippedStage } from './ShippedStage'
import { ClosureStage } from './ClosureStage'
import { stageStatusFor } from './stage-status'
import { DocumentsStage } from './DocumentsStage'
import { RealisationStage } from './RealisationStage'
import { stageSummary } from './stage-summary'
import { REALISATION_NOTE } from '@/components/ds/brc-view-model'
import { StageSection } from './StageSection'
import { ToolPanel } from './ToolPanel'
import { ShipmentStages, type StageDisclosure } from './ShipmentStages'
import { ShipmentPage } from './ShipmentPage'
import { OrderStage } from './OrderStage'
import { ChecksStage } from './ChecksStage'
import { ShipmentPageContext } from './page-context'
import { FEATURE_ACCESS } from '@/lib/feature-access'
import { ReadOnlyScope } from '@/components/ds/plan'
import type { ShipmentTools } from './tools'
import type { ShipmentRecords } from './useShipmentRecords'
import type { StageKey, StageResult } from './stage-status'
import type { CompanyProfile, Shipment } from '@/types'

const profile = { name: 'Acme', products: [] } as unknown as CompanyProfile
const shipment = {
  id: 'Ab12-Cd34', name: 'Steel pipes batch 7', product: 'steel', country: 'DE', date: '2026-07-15',
  status: 'pending', riskScore: 20, hsCode: '7306',
} as unknown as Shipment

const ready = <T,>(data: T) => ({ state: 'ready' as const, data })
function recordsOf(over: Partial<ShipmentRecords> = {}): ShipmentRecords {
  return {
    shipmentId: shipment.id, row: ready(null), figures: ready(null), invoices: ready([]), igst: ready([]), brc: ready([]),
    retryFailed: vi.fn(), reload: vi.fn(), ...over,
  }
}
function resultOf(current: StageKey | null, over: Partial<StageResult['stages']> = {}): StageResult {
  return {
    stages: {
      order: 'done', checks: 'not_started', docs: 'not_started', customs: 'not_started',
      shipped: 'no_data', realisation: 'not_started', closure: 'no_data', ...over,
      ...(current ? { [current]: 'in_progress' } : {}),
    },
    current, loading: false, incomplete: false, checksSkippedAtCustoms: false,
  }
}

const headingOf = (title: string) =>
  screen.getAllByRole('heading', { level: 2 }).find((h) => h.textContent?.startsWith(title)) as HTMLElement
const toggleOf = (title: string) => within(headingOf(title)).getByRole('button')

describe('StageSection (04-07, D-04)', () => {
  const renderIt = (open: boolean, onToggle = vi.fn(), children: React.ReactNode = <p>body text</p>) =>
    render(
      <StageSection stageKey="docs" title="Documents" state="not_started" summary="No invoice linked." open={open} onToggle={onToggle}>
        {children}
      </StageSection>,
    )

  it('is a section labelled by its h2, which holds one real button with aria-expanded and aria-controls', () => {
    renderIt(false)
    const h2 = screen.getByRole('heading', { level: 2 })
    expect(h2).toHaveAttribute('tabindex', '-1')
    const section = screen.getByRole('region', { name: /Documents/ })
    expect(section).toHaveAttribute('id', 'stage-docs')
    const button = within(h2).getByRole('button')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('aria-controls', 'stage-docs-body')
    expect(button).toHaveTextContent('Documents')
    expect(button).toHaveTextContent('Not started')
  })

  it('collapsed: the summary line is shown with its full text in the title and the body is not in the document', () => {
    renderIt(false)
    expect(screen.getByText('No invoice linked.')).toHaveAttribute('title', 'No invoice linked.')
    expect(screen.queryByText('body text')).toBeNull()
  })

  it('clicking the button calls onToggle', () => {
    const onToggle = vi.fn()
    renderIt(false, onToggle)
    fireEvent.click(toggleOf('Documents'))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('open: the body shows, the summary line is hidden and the button says expanded', () => {
    renderIt(true)
    expect(toggleOf('Documents')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('body text')).toBeVisible()
    expect(screen.queryByText('No invoice linked.')).toBeNull()
  })

  it('a body once opened stays mounted when collapsed: hidden, with a typed field kept', () => {
    const { rerender } = render(
      <StageSection stageKey="docs" title="Documents" state="not_started" summary="s" open onToggle={vi.fn()}>
        <input aria-label="typed" />
      </StageSection>,
    )
    fireEvent.change(screen.getByLabelText('typed'), { target: { value: 'half done' } })
    rerender(
      <StageSection stageKey="docs" title="Documents" state="not_started" summary="s" open={false} onToggle={vi.fn()}>
        <input aria-label="typed" />
      </StageSection>,
    )
    const body = document.getElementById('stage-docs-body') as HTMLElement
    expect(body).toHaveAttribute('hidden')
    expect(screen.queryByRole('textbox', { name: 'typed' })).toBeNull() // hidden content leaves the accessibility tree
    expect((body.querySelector('input') as HTMLInputElement).value).toBe('half done')
  })

  it('a loading section shows the en dash as its word, never a state word', () => {
    render(
      <StageSection stageKey="docs" title="Documents" state="loading" summary="s" open={false} onToggle={vi.fn()} />,
    )
    expect(toggleOf('Documents')).toHaveTextContent('–')
    expect(toggleOf('Documents')).not.toHaveTextContent('Not started')
  })
})

describe('ToolPanel (04-07, D-05)', () => {
  const renderIt = (open: boolean, onToggle = vi.fn(), extra: Partial<React.ComponentProps<typeof ToolPanel>> = {}) =>
    render(
      <ToolPanel id="landed-cost" name="landed cost" title="Landed cost" result="Not calculated yet" open={open} onToggle={onToggle} {...extra}>
        <p>panel body</p>
      </ToolPanel>,
    )

  it('has an h3 title, a one-line result and an Open button with aria-expanded and aria-controls', () => {
    renderIt(false)
    expect(screen.getByRole('heading', { level: 3, name: 'Landed cost' })).toBeInTheDocument()
    expect(screen.getByText('Not calculated yet')).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Open landed cost' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('aria-controls', 'tool-landed-cost-body')
    expect(button).toHaveAttribute('data-variant', 'secondary')
    expect(screen.queryByText('panel body')).toBeNull()
  })

  it('open: the button reads Close landed cost and the body shows; click calls onToggle', () => {
    const onToggle = vi.fn()
    renderIt(true, onToggle)
    expect(screen.getByText('panel body')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Close landed cost' }))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('the body stays mounted, hidden, after it was open', () => {
    const { rerender } = renderIt(true)
    rerender(
      <ToolPanel id="landed-cost" name="landed cost" title="Landed cost" result="r" open={false} onToggle={vi.fn()}>
        <p>panel body</p>
      </ToolPanel>,
    )
    expect(document.getElementById('tool-landed-cost-body')).toHaveAttribute('hidden')
    expect(screen.getByText('panel body')).not.toBeVisible()
  })

  it('shows its badge beside the result', () => {
    renderIt(false, vi.fn(), { badge: <span>Blocked</span> })
    expect(screen.getByText('Blocked')).toBeInTheDocument()
  })

  it('locked: shows the LockedCard with Upgrade plan in place of the body and the Open button', () => {
    const onUpgrade = vi.fn()
    renderIt(true, vi.fn(), { locked: { description: 'Works out duty and tax.', onUpgrade } })
    expect(screen.getByRole('heading', { level: 3, name: 'Landed cost' })).toBeInTheDocument()
    expect(screen.getByText('Works out duty and tax.')).toBeInTheDocument()
    expect(screen.queryByText('panel body')).toBeNull()
    expect(screen.queryByRole('button', { name: /Open landed cost|Close landed cost/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade plan' }))
    expect(onUpgrade).toHaveBeenCalledTimes(1)
  })
})

describe('ShipmentStages (04-07, D-04)', () => {
  const baseProps = () => ({
    result: resultOf('checks'),
    shipment,
    companyProfile: profile,
    records: recordsOf(),
    disclosure: { stages: {}, tools: {} } as StageDisclosure,
    onToggleStage: vi.fn(),
    onToggleTool: vi.fn(),
  })
  const expanded = (title: string) => toggleOf(title).getAttribute('aria-expanded')

  it('renders seven sections in strip order with their titles', () => {
    render(<ShipmentStages {...baseProps()} />)
    const heads = screen.getAllByRole('heading', { level: 2 })
    const titles = ['Order', 'Checks', 'Documents', 'Customs', 'Shipped', 'Realisation', 'Closure']
    expect(heads).toHaveLength(7)
    titles.forEach((t, i) => expect(heads[i].textContent).toMatch(new RegExp(`^${t}`)))
    expect(Array.from(document.querySelectorAll('section[id^="stage-"]')).map((s) => s.id)).toEqual(
      ['order', 'checks', 'docs', 'customs', 'shipped', 'realisation', 'closure'].map((k) => `stage-${k}`),
    )
  })

  it('the current stage is open and every other stage is collapsed to a summary line', () => {
    render(<ShipmentStages {...baseProps()} />)
    expect(expanded('Checks')).toBe('true')
    for (const t of ['Order', 'Documents', 'Customs', 'Shipped', 'Realisation', 'Closure']) expect(expanded(t)).toBe('false')
    expect(screen.getByText('No invoice linked.')).toBeInTheDocument()
    expect(screen.getByText('No shipping bill recorded.')).toBeInTheDocument()
    expect(screen.getByText('No BRC record.')).toBeInTheDocument()
  })

  it('a user toggle on a stage wins over the default', () => {
    const props = baseProps()
    props.disclosure = { stages: { checks: false, order: true }, tools: {} }
    render(<ShipmentStages {...props} />)
    expect(expanded('Checks')).toBe('false')
    expect(expanded('Order')).toBe('true')
  })

  it('clicking a stage button reports the stage and the state it asks for', () => {
    const props = baseProps()
    render(<ShipmentStages {...props} />)
    fireEvent.click(toggleOf('Customs'))
    expect(props.onToggleStage).toHaveBeenLastCalledWith('customs', true)
    fireEvent.click(toggleOf('Checks'))
    expect(props.onToggleStage).toHaveBeenLastCalledWith('checks', false)
  })

  it('when current moves and the user toggled neither stage, the open stage follows current', () => {
    const props = baseProps()
    const { rerender } = render(<ShipmentStages {...props} />)
    expect(expanded('Checks')).toBe('true')
    rerender(<ShipmentStages {...props} result={resultOf('docs', { checks: 'done' })} />)
    expect(expanded('Documents')).toBe('true')
    expect(expanded('Checks')).toBe('false')
  })

  it('when the user had toggled the old current stage, the new current stage does not open by itself', () => {
    const props = baseProps()
    props.disclosure = { stages: { checks: true }, tools: {} }
    const { rerender } = render(<ShipmentStages {...props} />)
    rerender(<ShipmentStages {...props} result={resultOf('docs', { checks: 'done' })} />)
    expect(expanded('Documents')).toBe('false')
    expect(expanded('Checks')).toBe('true')
  })

  it('Closure shows it is not closed yet; Shipped shows its EGM rows', () => {
    const props = baseProps()
    props.disclosure = { stages: { shipped: true, closure: true }, tools: {} }
    render(<ShipmentStages {...props} />)
    expect(screen.getByText('EGM date')).toBeInTheDocument()
    expect(screen.getByText('Not closed in EDPMS yet.')).toBeInTheDocument()
    expect(document.querySelector('#stage-shipped-body h3')).toBeNull()
    expect(document.querySelector('#stage-closure-body h3')).toBeNull()
  })

  it('while the records load every stage word is the en dash', () => {
    const props = baseProps()
    render(<ShipmentStages {...props} result={{ ...resultOf(null), loading: true }} />)
    for (const t of ['Order', 'Checks', 'Documents', 'Customs', 'Shipped', 'Realisation', 'Closure']) {
      expect(toggleOf(t)).toHaveTextContent('–')
    }
  })

  it('Docs and Realisation summaries read the recorded invoice and BRC record, and a failed read says so', () => {
    const records = recordsOf({
      invoices: ready([{ invoice: { status: 'draft', invoiceNumber: 'INV-7', kind: 'commercial' } }] as never),
      brc: { state: 'failed' },
    })
    render(<ShipmentStages {...baseProps()} records={records} />)
    expect(screen.getByText('Invoice INV-7, Draft.')).toBeInTheDocument()
    expect(screen.getByText("Couldn't load BRC records.")).toBeInTheDocument()
  })
})

describe('the strip jump (04-07, SHIP-01)', () => {
  const original = window.matchMedia
  const scrollSpy = vi.fn()

  beforeEach(() => {
    rec.loadShipmentRow.mockReset().mockResolvedValue(null)
    rec.loadInvoicesFor.mockReset().mockResolvedValue([])
    rec.loadIgstClaimsFor.mockReset().mockResolvedValue([])
    rec.loadBrcRecordsFor.mockReset().mockResolvedValue([])
    rec.loadLineFiguresFor.mockReset().mockResolvedValue(null)
    scrollSpy.mockReset()
    Element.prototype.scrollIntoView = scrollSpy
  })
  afterEach(() => {
    window.matchMedia = original
    // @ts-expect-error jsdom has no scrollIntoView; remove the spy
    delete Element.prototype.scrollIntoView
  })

  const page = () =>
    render(<ShipmentPage companyProfile={profile} onBack={vi.fn()} shipment={shipment} loadStatus="ready" />)
  const strip = () => within(screen.getByRole('navigation', { name: 'Shipment pipeline' }))

  it('clicking Customs opens it, scrolls it to the top, focuses its h2 and leaves the address alone', async () => {
    page()
    await waitFor(() => expect(strip().getByRole('button', { name: /Customs/ })).toBeEnabled())
    const before = window.location.href
    expect(toggleOf('Customs')).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(strip().getByRole('button', { name: /Customs/ }))
    expect(toggleOf('Customs')).toHaveAttribute('aria-expanded', 'true')
    expect(scrollSpy).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }))
    expect(document.activeElement).toBe(headingOf('Customs'))
    expect(window.location.href).toBe(before)
  })

  it('under reduced motion the scroll behaviour is auto', async () => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'), media: query, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    }))
    page()
    await waitFor(() => expect(strip().getByRole('button', { name: /Realisation/ })).toBeEnabled())
    fireEvent.click(strip().getByRole('button', { name: /Realisation/ }))
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' })
  })

  it('the current stage is open by default once the records have loaded, and a user toggle is kept', async () => {
    page()
    await waitFor(() => expect(toggleOf('Checks')).toHaveAttribute('aria-expanded', 'true'))
    fireEvent.click(toggleOf('Checks'))
    expect(toggleOf('Checks')).toHaveAttribute('aria-expanded', 'false')
  })
})

function Harness() {
  const [d, setD] = useState<StageDisclosure>({ stages: {}, tools: {} })
  return (
    <ShipmentStages
      result={resultOf('checks')} shipment={shipment} companyProfile={profile} records={recordsOf()} disclosure={d}
      onToggleStage={(k, o) => setD((p) => ({ ...p, stages: { ...p.stages, [k]: o } }))}
      onToggleTool={(k, o) => setD((p) => ({ ...p, tools: { ...p.tools, [k]: o } }))}
    />
  )
}

describe('ShipmentStages with state kept by a parent', () => {
  it('collapsing then reopening a stage keeps its body content', () => {
    render(<Harness />)
    fireEvent.click(toggleOf('Customs'))
    fireEvent.click(toggleOf('Customs'))
    expect(toggleOf('Customs')).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById('stage-customs-body')).toHaveAttribute('hidden')
    fireEvent.click(toggleOf('Customs'))
    expect(document.getElementById('stage-customs-body')).not.toHaveAttribute('hidden')
  })
})

// ---------------------------------------------------------------------------
// Order stage (04-07 task 2)
// ---------------------------------------------------------------------------

function toolsOf(over: Partial<ShipmentTools> = {}): ShipmentTools {
  return {
    gate: { result: undefined, loading: false, canRun: true, run: vi.fn() },
    landedCost: { result: undefined, loading: false, failed: false, calculate: vi.fn() },
    hsMismatch: { result: undefined, loading: false, failed: false, check: vi.fn() },
    filing: { result: undefined, loading: false, failed: false, generate: vi.fn() },
    treds: { result: undefined, loading: false, submit: vi.fn() },
    dealPack: { generate: vi.fn() },
    coo: { download: vi.fn() },
    lcTemplate: { downloading: false, download: vi.fn() },
    facts: undefined,
    ...over,
  }
}

describe('OrderStage (04-07, D-05)', () => {
  const full = {
    ...shipment, hsCode: '73041900', shipmentValue: 1000, valueCurrency: 'EUR', buyerName: 'Acme GmbH',
    quantity: 20, transportMode: 'sea',
  } as unknown as Shipment

  const renderOrder = (s: Shipment, tools: ShipmentTools | undefined, open: string[] = []) =>
    render(
      <OrderStage
        shipment={s} companyProfile={profile} tools={tools}
        toolOpen={(id) => open.includes(id)} onToggleTool={vi.fn()}
      />,
    )

  it('shows the details grid labels, with the em dash for a missing value', () => {
    renderOrder({ ...full, buyerName: undefined, quantity: undefined, transportMode: undefined } as Shipment, toolsOf())
    for (const label of [
      'Product', 'Destination', 'Ship date', 'Status', 'Destination risk', 'HS code', 'Shipment value', 'Buyer', 'Quantity', 'Transport mode',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    for (const label of ['Buyer', 'Quantity', 'Transport mode']) {
      expect(screen.getByText(label).nextElementSibling).toHaveTextContent('—')
    }
    expect(screen.getByText('Shipment value').nextElementSibling).toHaveTextContent('EUR 1,000')
  })

  it('prints a shipment value as the em dash when there is none', () => {
    renderOrder({ ...full, shipmentValue: undefined } as Shipment, toolsOf())
    expect(screen.getByText('Shipment value').nextElementSibling).toHaveTextContent('—')
  })

  it('lists every line HS code when there are several', () => {
    renderOrder({ ...full, lineHsCodes: ['73041900', '73042900'] } as Shipment, toolsOf())
    const cell = screen.getByText('HS code').nextElementSibling as HTMLElement
    expect(cell).toHaveTextContent('73041900')
    expect(cell).toHaveTextContent('73042900')
  })

  it('without tools only the details show', () => {
    renderOrder(full, undefined)
    expect(screen.getByText('Product')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull()
  })

  describe('Landed cost panel', () => {
    it('reads Not calculated yet, and Calculate landed cost calls the handler', () => {
      const tools = toolsOf()
      renderOrder(full, tools, ['landed-cost'])
      expect(screen.getByRole('heading', { level: 3, name: 'Landed cost' })).toBeInTheDocument()
      expect(screen.getByText('Not calculated yet')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Calculate landed cost' }))
      expect(tools.landedCost.calculate).toHaveBeenCalledTimes(1)
    })

    it('with no currency the button is disabled and the panel says why', () => {
      const tools = toolsOf()
      renderOrder({ ...full, valueCurrency: undefined } as Shipment, tools, ['landed-cost'])
      expect(screen.getByText("Set the shipment's currency to calculate landed cost.")).toBeInTheDocument()
      const button = screen.getByRole('button', { name: 'Calculate landed cost' })
      expect(button).toBeDisabled()
      fireEvent.click(button)
      expect(tools.landedCost.calculate).not.toHaveBeenCalled()
    })

    it('a failure shows its fixed sentence with Retry landed cost', () => {
      const tools = toolsOf({ landedCost: { result: undefined, loading: false, failed: true, calculate: vi.fn() } })
      renderOrder(full, tools, ['landed-cost'])
      expect(screen.getByRole('alert')).toHaveTextContent('Landed cost is unavailable right now.')
      fireEvent.click(screen.getByRole('button', { name: 'Retry landed cost' }))
      expect(tools.landedCost.calculate).toHaveBeenCalledTimes(1)
    })

    it('lists duties, taxes, fees and the total in the currency the result carries, with the Zonos sentence', () => {
      const result = {
        duties: [{ amount: 50, currency: 'EUR', description: 'Customs duty', type: 'duty' }],
        taxes: [{ amount: 190, currency: 'EUR', description: 'VAT', type: 'tax' }],
        fees: [{ amount: 10, currency: 'EUR', description: 'Handling', type: 'fee' }],
        total_duties: 50, total_taxes: 190, total_fees: 10, grand_total: 1250, currency: 'EUR',
      }
      const tools = toolsOf({ landedCost: { result, loading: false, failed: false, calculate: vi.fn() } })
      renderOrder(full, tools, ['landed-cost'])
      expect(screen.getByText('Customs duty')).toBeInTheDocument()
      expect(screen.getByText('VAT')).toBeInTheDocument()
      expect(screen.getByText('Handling')).toBeInTheDocument()
      expect(screen.getByText('EUR 50')).toBeInTheDocument()
      expect(screen.getAllByText('EUR 1,250').length).toBeGreaterThanOrEqual(1)
      expect(screen.getByText(/Duty and tax estimates based on Zonos classification data/)).toBeInTheDocument()
    })

    it('while a calculation runs the button is disabled', () => {
      const tools = toolsOf({ landedCost: { result: undefined, loading: true, failed: false, calculate: vi.fn() } })
      renderOrder(full, tools, ['landed-cost'])
      expect(screen.getByRole('button', { name: /calculating/i })).toBeDisabled()
    })
  })

  describe('LC template panel', () => {
    it('is filled from the shipment and the newest issued invoice, and downloads with those values', () => {
      const tools = toolsOf({ facts: { invoiceNumber: 'INV-9', buyerName: 'Invoice buyer' } as never })
      renderOrder(full, tools, ['lc-template'])
      expect(screen.getByRole('heading', { level: 3, name: 'LC template' })).toBeInTheDocument()
      const body = within(document.getElementById('tool-lc-template-body') as HTMLElement)
      expect(body.getByText('Acme GmbH')).toBeInTheDocument()
      expect(body.getByText('INV-9')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Download LC template' }))
      expect(tools.lcTemplate.download).toHaveBeenCalledWith({ invoiceValue: '1000', buyerName: 'Acme GmbH', invoiceRef: 'INV-9' })
    })

    it('with no buyer, value or invoice it sends empty strings', () => {
      const tools = toolsOf({ facts: null })
      renderOrder({ ...full, buyerName: undefined, shipmentValue: undefined } as Shipment, tools, ['lc-template'])
      fireEvent.click(screen.getByRole('button', { name: 'Download LC template' }))
      expect(tools.lcTemplate.download).toHaveBeenCalledWith({ invoiceValue: '', buyerName: '', invoiceRef: '' })
    })

    it('the buyer falls back to the invoice buyer when the shipment has none', () => {
      const tools = toolsOf({ facts: { invoiceNumber: null, buyerName: 'Invoice buyer' } as never })
      renderOrder({ ...full, buyerName: undefined } as Shipment, tools, ['lc-template'])
      fireEvent.click(screen.getByRole('button', { name: 'Download LC template' }))
      expect(tools.lcTemplate.download).toHaveBeenCalledWith({ invoiceValue: '1000', buyerName: 'Invoice buyer', invoiceRef: '' })
    })
  })

  it('the Order stage on the page holds the details and both tools', () => {
    render(
      <ShipmentStages
        result={resultOf('docs')} shipment={full} companyProfile={profile} records={recordsOf()} tools={toolsOf()}
        disclosure={{ stages: { order: true }, tools: {} }} onToggleStage={vi.fn()} onToggleTool={vi.fn()}
      />,
    )
    const body = document.getElementById('stage-order-body') as HTMLElement
    expect(within(body).getByText('Transport mode')).toBeInTheDocument()
    expect(within(body).getByRole('button', { name: 'Open landed cost' })).toBeInTheDocument()
    expect(within(body).getByRole('button', { name: 'Open LC template' })).toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Checks stage (04-07 task 3)
// ---------------------------------------------------------------------------

describe('ChecksStage (04-07, D-05, HR-12)', () => {
  const eu = { ...shipment, country: 'EU', hsCode: '73041900', gateStatus: 'pending' } as unknown as Shipment

  const renderChecks = (s: Shipment, tools: ShipmentTools | undefined, open: string[] = ['gate'], current = true) =>
    render(
      <ChecksStage
        shipment={s} companyProfile={profile} tools={tools} current={current}
        toolOpen={(id) => open.includes(id)} onToggleTool={vi.fn()}
      />,
    )

  it('shows the CBAM notice line for a destination with CBAM in force, then both panels', () => {
    renderChecks(eu, toolsOf(), [])
    expect(screen.getByText('CBAM notice: This destination has active CBAM requirements. Ensure carbon emissions data is prepared.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Pre-shipment compliance gate' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'HS code check' })).toBeInTheDocument()
  })

  it('has no CBAM notice for a destination without it and no HS panel without an HS code', () => {
    renderChecks({ ...eu, country: 'US', hsCode: undefined } as Shipment, toolsOf(), [])
    expect(screen.queryByText(/CBAM notice/)).toBeNull()
    expect(screen.queryByRole('heading', { name: 'HS code check' })).toBeNull()
  })

  it('Checks current: Run compliance check is the primary; otherwise the same button is secondary', () => {
    const { unmount } = renderChecks(eu, toolsOf(), ['gate'], true)
    expect(screen.getByRole('button', { name: 'Run compliance check' })).toHaveAttribute('data-variant', 'primary')
    unmount()
    renderChecks(eu, toolsOf(), ['gate'], false)
    expect(screen.getByRole('button', { name: 'Run compliance check' })).toHaveAttribute('data-variant', 'secondary')
  })

  it('Run compliance check calls the handler', () => {
    const tools = toolsOf()
    renderChecks(eu, tools)
    fireEvent.click(screen.getByRole('button', { name: 'Run compliance check' }))
    expect(tools.gate.run).toHaveBeenCalledTimes(1)
  })

  it('a viewer sees Run compliance check greyed, not removed, with the reason, and the click does nothing (T-04-22)', () => {
    const tools = toolsOf()
    render(
      <ReadOnlyScope readOnly>
        <ChecksStage
          shipment={eu} companyProfile={profile} tools={tools} current
          toolOpen={() => true} onToggleTool={vi.fn()}
        />
      </ReadOnlyScope>,
    )
    const run = screen.getByRole('button', { name: 'Run compliance check' })
    expect(run).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('View only - ask the owner')).toBeInTheDocument()
    fireEvent.click(run)
    expect(tools.gate.run).not.toHaveBeenCalled()
  })

  it('past Customs there is no run button and the stored result stands (T-04-21)', () => {
    const tools = toolsOf({ gate: { result: undefined, loading: false, canRun: false, run: vi.fn() } })
    renderChecks({ ...eu, shippingBillNo: 'SB-1', gateStatus: 'blocked' } as Shipment, tools)
    expect(screen.queryByRole('button', { name: /Run compliance check/ })).toBeNull()
    expect(screen.getByText('Gate status on file: Blocked')).toBeInTheDocument()
    expect(screen.getByText('The stored result stands. The reasons were not saved.')).toBeInTheDocument()
  })

  it('a run shows the stamp, the check lines, the pointer to the CoO worksheet and the blocking reasons', () => {
    const result = {
      shipment_id: 'x', gate_status: 'blocked', blocking_reasons: ['Missing CoO'],
      hs_validation: { valid: true, description: 'ok' },
      fta_eligibility: { eligible: false, in_force: false, agreement: 'None', saving_note: 'n/a' },
      coo_requirement: { required: true, issuing_authority: 'EPC', document_type: 'Non-preferential CoO' },
      rules_of_origin: { applicable: false, rule_text: 'n/a' },
      checklist_progress: { completed_items: 1, total_items: 4, completion_percentage: 25, critical_pending: 2 },
      checked_at: '2026-10-28T00:00:00Z',
    } as never
    const tools = toolsOf({ gate: { result, loading: false, canRun: true, run: vi.fn() } })
    renderChecks(eu, tools)
    for (const line of ['HS code validation', 'FTA eligibility', 'Certificate of origin', 'Rules of origin', 'Checklist completion']) {
      // 04-09: the FTA eligibility panel has the same title, so the gate's lines are read inside the gate panel.
      expect(within(document.getElementById('tool-gate-body') as HTMLElement).getByText(line)).toBeInTheDocument()
    }
    expect(screen.getByText('Blocking reasons:')).toBeInTheDocument()
    expect(screen.getByText('Missing CoO')).toBeInTheDocument()
    expect(screen.getByText(/2 critical pending/)).toBeInTheDocument()
    // 04-08: the worksheet moved to Documents; the Checks line only points to it.
    expect(screen.getByText('The CoO application worksheet is under Documents.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /CoO application worksheet/ })).toBeNull()
  })

  it('HS code check: failure shows its sentence with Retry HS code check', () => {
    const tools = toolsOf({ hsMismatch: { result: undefined, loading: false, failed: true, check: vi.fn() } })
    renderChecks(eu, tools, ['hs-check'])
    expect(screen.getByRole('alert')).toHaveTextContent('This check is unavailable right now.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry HS code check' }))
    expect(tools.hsMismatch.check).toHaveBeenCalledTimes(1)
  })

  it('the gate panel is open by default on the page while Checks is current, and closed otherwise', () => {
    const props = {
      shipment: eu, companyProfile: profile, records: recordsOf(), tools: toolsOf(),
      disclosure: { stages: {}, tools: {} } as StageDisclosure, onToggleStage: vi.fn(), onToggleTool: vi.fn(),
    }
    const { rerender } = render(<ShipmentStages {...props} result={resultOf('checks')} />)
    expect(screen.getByRole('button', { name: 'Run compliance check' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Close compliance gate' })).toHaveAttribute('aria-expanded', 'true')
    rerender(<ShipmentStages {...props} result={resultOf('docs', { checks: 'done' })} disclosure={{ stages: { checks: true }, tools: {} }} />)
    expect(screen.getByRole('button', { name: 'Open compliance gate' })).toHaveAttribute('aria-expanded', 'false')
  })
})


// ---------------------------------------------------------------------------
// Documents stage (04-08 task 1)
// ---------------------------------------------------------------------------

describe('DocumentsStage (04-08, SHIP-02, D-05)', () => {
  const doc = (id: string, status: string, number: string | null, amount: number, currency: string) => ({
    invoice: { id, kind: 'commercial', status, invoiceNumber: number, currency },
    lines: [{ lineNo: 1, amount }],
  })
  const eu = { ...shipment, country: 'EU' } as unknown as Shipment

  const renderDocs = (
    s: Shipment, records: ShipmentRecords, tools: ShipmentTools | undefined, open: string[] = [],
    over: { onRetry?: () => void; onJumpToRecord?: () => void } = {},
  ) =>
    render(
      <DocumentsStage
        shipment={s} companyProfile={profile} records={records} tools={tools}
        toolOpen={(id) => open.includes(id)} onToggleTool={vi.fn()}
        onRetry={over.onRetry ?? vi.fn()} onJumpToRecord={over.onJumpToRecord ?? vi.fn()}
      />,
    )

  beforeEach(() => { vi.mocked(printPackingList).mockReset() })

  it('lists each invoice with number, kind, status and total in its own currency; the packing list is for the draft only', () => {
    const draft = doc('i1', 'draft', 'INV-2', 1250, 'USD')
    const cancelled = doc('i2', 'cancelled', 'INV-1', 300, 'EUR')
    renderDocs(eu, recordsOf({ invoices: ready([draft, cancelled] as never) }), toolsOf())
    expect(screen.getByText('INV-2')).toBeInTheDocument()
    expect(screen.getByText('INV-1')).toBeInTheDocument()
    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.getByText('USD 1,250')).toBeInTheDocument()
    expect(screen.getByText('EUR 300')).toBeInTheDocument()
    const prints = screen.getAllByRole('button', { name: 'Print packing list' })
    expect(prints).toHaveLength(1)
    fireEvent.click(prints[0])
    expect(printPackingList).toHaveBeenCalledTimes(1)
    expect(printPackingList).toHaveBeenCalledWith(draft)
  })

  it('with no invoice it says so and Link invoice jumps to the records section', () => {
    const onJumpToRecord = vi.fn()
    renderDocs(eu, recordsOf(), toolsOf(), [], { onJumpToRecord })
    expect(screen.getByText('No invoice linked.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Print packing list' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Link invoice' }))
    expect(onJumpToRecord).toHaveBeenCalledWith('invoices')
  })

  it('a failed invoices read says so with Retry loading, and a loading one shows the en dash', () => {
    const onRetry = vi.fn()
    const { unmount } = renderDocs(eu, recordsOf({ invoices: { state: 'failed' } }), toolsOf(), [], { onRetry })
    expect(screen.getByText("Couldn't load invoices.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(onRetry).toHaveBeenCalledWith('invoices')
    unmount()
    renderDocs(eu, recordsOf({ invoices: { state: 'loading' } }), toolsOf())
    expect(screen.queryByText('No invoice linked.')).toBeNull()
  })

  it('prints the destination packaging line when the destination has packaging rules', () => {
    renderDocs(eu, recordsOf(), toolsOf())
    expect(screen.getByText('Packaging:')).toBeInTheDocument()
    expect(screen.getByText(/EU Packaging & Packaging Waste Directive/)).toBeInTheDocument()
    cleanup()
    renderDocs({ ...eu, country: 'XX' } as unknown as Shipment, recordsOf(), toolsOf())
    expect(screen.queryByText('Packaging:')).toBeNull()
  })

  describe('Certificate of origin panel', () => {
    const required = {
      coo_requirement: { required: true, issuing_authority: 'EPC', document_type: 'Non-preferential CoO' },
    } as never

    it('without a gate result it tells the exporter to run the check, and offers no worksheet', () => {
      renderDocs(eu, recordsOf(), toolsOf(), ['coo'])
      expect(screen.getByRole('heading', { level: 3, name: 'Certificate of origin' })).toBeInTheDocument()
      expect(screen.getAllByText('Run the compliance check to see whether a certificate of origin is needed.').length).toBeGreaterThanOrEqual(1)
      expect(screen.queryByRole('button', { name: 'CoO application worksheet' })).toBeNull()
    })

    it('a requirement from the gate shows the authority and the worksheet button calls the download', () => {
      const tools = toolsOf({ gate: { result: required, loading: false, canRun: true, run: vi.fn() } })
      renderDocs(eu, recordsOf(), tools, ['coo'])
      expect(screen.getAllByText(/Required — EPC \(Non-preferential CoO\)/).length).toBeGreaterThanOrEqual(1)
      fireEvent.click(screen.getByRole('button', { name: 'CoO application worksheet' }))
      expect(tools.coo.download).toHaveBeenCalledTimes(1)
    })

    it('a gate result with no requirement says not required and offers no worksheet', () => {
      const none = { coo_requirement: { required: false } } as never
      renderDocs(eu, recordsOf(), toolsOf({ gate: { result: none, loading: false, canRun: true, run: vi.fn() } }), ['coo'])
      expect(screen.getAllByText('Not required').length).toBeGreaterThanOrEqual(1)
      expect(screen.queryByRole('button', { name: 'CoO application worksheet' })).toBeNull()
    })
  })

  it('Download deal pack calls the existing handler', () => {
    const tools = toolsOf()
    renderDocs(eu, recordsOf(), tools, ['deal-pack'])
    expect(screen.getByRole('heading', { level: 3, name: 'Deal pack' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Download deal pack' }))
    expect(tools.dealPack.generate).toHaveBeenCalledTimes(1)
  })

  it('without tools the invoices and packaging still show and no tool panel does', () => {
    renderDocs(eu, recordsOf(), undefined)
    expect(screen.getByText('No invoice linked.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull()
  })

  it('on the page Documents comes after Checks and before Customs', () => {
    render(<ShipmentStages {...{
      result: resultOf('docs', { checks: 'done' }), shipment: eu, companyProfile: profile, records: recordsOf(), tools: toolsOf(),
      disclosure: { stages: {}, tools: {} } as StageDisclosure, onToggleStage: vi.fn(), onToggleTool: vi.fn(),
    }} />)
    const ids = Array.from(document.querySelectorAll('section[id^="stage-"]')).map((s) => s.id)
    expect(ids.indexOf('stage-checks')).toBeLessThan(ids.indexOf('stage-docs'))
    expect(ids.indexOf('stage-docs')).toBeLessThan(ids.indexOf('stage-customs'))
    expect(within(document.getElementById('stage-docs') as HTMLElement).getByRole('heading', { level: 3, name: 'Deal pack' })).toBeInTheDocument()
  })
})


// ---------------------------------------------------------------------------
// Customs and Realisation stages (04-08 task 2)
// ---------------------------------------------------------------------------

const shipmentRow = (over: Record<string, unknown> = {}) => ({
  id: shipment.id, name: 'Steel pipes batch 7', date: '2026-07-15', date_source: 'shipping_bill', gate_status: null,
  shipping_bill_no: 'SB-77', hs_code: '7306', shipment_value: 1000, value_currency: 'USD',
  rodtep_rate: null, rodtep_match_type: null, rodtep_claimed: false, rodtep_claim_status: 'unclaimed', ...over,
}) as never
const brcRecord = (over: Record<string, unknown> = {}) => ({
  id: 'brc-1', shipment_id: shipment.id, document_type: 'brc', document_no: 'BRC-1', invoice_no: 'INV-1',
  invoice_date: '2026-07-20', invoice_amount: 5000, invoice_currency: 'USD', realized_amount: null,
  realized_currency: 'INR', realization_date: null, bank_name: null, ad_code: null, status: 'pending', notes: null,
  ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-08-01T00:00:00Z', ...over,
}) as never

describe('CustomsStage (04-08, SHIP-02, D-05)', () => {
  const billed = { ...shipment, shippingBillNo: 'SB-77' } as unknown as Shipment
  const draft = {
    status: 'payload_ready', reference_number: null, sample: true, missing: ['Container number', 'DSC signature'],
    note: 'Draft only.', payload: { master: { portOfDischarge: null } },
  }
  const renderCustoms = (
    s: Shipment, records: ShipmentRecords, tools: ShipmentTools | undefined, open: string[] = ['icegate'], onRetry = vi.fn(),
  ) =>
    render(
      <CustomsStage
        shipment={s} records={records} tools={tools}
        toolOpen={(id) => open.includes(id)} onToggleTool={vi.fn()} onRetry={onRetry}
      />,
    )

  it('the shipping bill row shows its number and the date only when the date came from the import (Q2)', () => {
    const { unmount } = renderCustoms(billed, recordsOf({ row: ready(shipmentRow()) }), toolsOf())
    expect(screen.getByText('SB-77')).toBeInTheDocument()
    expect(screen.getByText('15 Jul 2026')).toBeInTheDocument()
    unmount()
    renderCustoms(billed, recordsOf({ row: ready(shipmentRow({ date_source: 'entered' })) }), toolsOf())
    expect(screen.getByText('SB-77')).toBeInTheDocument()
    expect(screen.getByText('SB date not recorded')).toBeInTheDocument()
    expect(screen.queryByText('15 Jul 2026')).toBeNull()
  })

  it('with no shipping bill it says so, and the LEO row asks for it', () => {
    renderCustoms(shipment, recordsOf(), toolsOf())
    expect(screen.getByText('No shipping bill recorded.')).toBeInTheDocument()
    expect(screen.getByText('LEO').nextElementSibling).toHaveTextContent('Add the shipping bill first.')
  })

  it('a failed shipment read says so with Retry loading', () => {
    const onRetry = vi.fn()
    renderCustoms(billed, recordsOf({ row: { state: 'failed' } }), toolsOf(), [], onRetry)
    expect(screen.getByText("Couldn't load this shipment.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(onRetry).toHaveBeenCalledWith('row')
  })

  it('Generate filing payload calls the handler; while it runs the button is disabled', () => {
    const tools = toolsOf()
    const { unmount } = renderCustoms(shipment, recordsOf(), tools)
    expect(screen.getByRole('heading', { level: 3, name: 'ICEGATE payload' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Generate filing payload' }))
    expect(tools.filing.generate).toHaveBeenCalledTimes(1)
    unmount()
    renderCustoms(shipment, recordsOf(), toolsOf({ filing: { result: undefined, loading: true, failed: false, generate: vi.fn() } }))
    expect(screen.getByRole('button', { name: /generating payload/i })).toBeDisabled()
  })

  it('a sample draft is labelled Sample - not for filing, lists what is missing, and the payload is in the mono font', () => {
    renderCustoms(shipment, recordsOf(), toolsOf({ filing: { result: draft, loading: false, failed: false, generate: vi.fn() } }))
    expect(screen.getByText('Sample - not for filing')).toBeInTheDocument()
    expect(screen.getByText(/Missing:/)).toHaveTextContent('Container number, DSC signature')
    expect(screen.getByText('No ICEGATE reference issued')).toBeInTheDocument()
    const payload = screen.getByText(/portOfDischarge/)
    expect(payload.tagName).toBe('PRE')
    expect(payload.style.fontFamily).toContain('JetBrains Mono')
  })

  it('a response without the sample flag is still a sample; an accepted filing is not', () => {
    const { sample: _drop, ...noFlag } = draft
    void _drop
    const { unmount } = renderCustoms(shipment, recordsOf(), toolsOf({ filing: { result: noFlag, loading: false, failed: false, generate: vi.fn() } }))
    expect(screen.getByText('Sample - not for filing')).toBeInTheDocument()
    unmount()
    const accepted = { ...draft, status: 'submitted', reference_number: 'SB-2026-1', sample: false, missing: [] }
    renderCustoms(shipment, recordsOf(), toolsOf({ filing: { result: accepted, loading: false, failed: false, generate: vi.fn() } }))
    expect(screen.queryByText('Sample - not for filing')).toBeNull()
    expect(screen.getByText('Ref: SB-2026-1')).toBeInTheDocument()
  })

  it('a failure shows the fixed sentence with Retry ICEGATE payload, and the payload panel has no TReDS request', () => {
    const tools = toolsOf({ filing: { result: undefined, loading: false, failed: true, generate: vi.fn() } })
    renderCustoms(shipment, recordsOf(), tools)
    expect(screen.getByRole('alert')).toHaveTextContent('The customs draft could not be prepared right now.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry ICEGATE payload' }))
    expect(tools.filing.generate).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Prepare TReDS Financing Request')).toBeNull()
  })

  it('without tools only the shipping bill and LEO rows show', () => {
    renderCustoms(billed, recordsOf({ row: ready(shipmentRow()) }), undefined)
    expect(screen.getByText('LEO')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull()
  })
})

describe('RealisationStage (04-08, SHIP-02, D-11, Q4, Q13)', () => {
  const renderReal = (
    s: Shipment, records: ShipmentRecords, tools: ShipmentTools | undefined, open: string[] = [], onRetry = vi.fn(),
  ) =>
    render(
      <RealisationStage
        shipment={s} records={records} tools={tools}
        toolOpen={(id) => open.includes(id)} onToggleTool={vi.fn()} onRetry={onRetry}
      />,
    )
  // 10 Jan 2026 is inside the 14 Nov 2025 to 4 Jun 2026 window: 15 months is 10 Apr 2027, 9 months is 10 Oct 2026.
  const windowRecords = () => recordsOf({ row: ready(shipmentRow({ date: '2026-01-10' })), brc: ready([brcRecord()]) })

  it('no BRC record reads No BRC record.', () => {
    renderReal(shipment, recordsOf({ row: ready(shipmentRow({ date: '2026-10-15' })), invoices: ready([]) }), toolsOf())
    expect(screen.getByText('No BRC record.')).toBeInTheDocument()
  })

  it('one row per BRC record: label, status badge and the amount in its own currency', () => {
    const rows = [
      brcRecord({ id: 'b1', invoice_no: 'INV-1', status: 'realized', realized_amount: 4000, realized_currency: 'EUR', realization_date: '2026-08-03' }),
      brcRecord({ id: 'b2', invoice_no: 'INV-2', invoice_amount: 900, invoice_currency: 'GBP' }),
    ]
    renderReal(shipment, recordsOf({ row: ready(shipmentRow({ date: '2026-10-15' })), brc: ready(rows as never) }), toolsOf())
    const one = document.querySelector('[data-brc="b1"]') as HTMLElement
    const two = document.querySelector('[data-brc="b2"]') as HTMLElement
    expect(one).toHaveTextContent('INV-1')
    expect(one).toHaveTextContent('EUR 4,000')
    expect(one).toHaveTextContent('Realised')
    expect(two).toHaveTextContent('INV-2')
    expect(two).toHaveTextContent('GBP 900')
  })

  it('a window shipment shows both labelled dates, the confirm badge and the note, and never Overdue (T-04-24)', () => {
    renderReal(shipment, windowRecords(), toolsOf())
    const stage = document.querySelector('[data-brc="brc-1"]') as HTMLElement
    expect(stage).toHaveTextContent('15 months: 10 Apr 2027')
    expect(stage).toHaveTextContent('9 months: 10 Oct 2026')
    expect(stage).toHaveTextContent('Confirm with your AD bank')
    expect(screen.getByText(REALISATION_NOTE)).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/overdue/i)
  })

  it('outside the window it reads Payment due {date} with the existing badge and no note', () => {
    // 1 Jun 2025 is before the window: due 1 Mar 2026 (9 months), long past, so the badge is the overdue one.
    renderReal(shipment, recordsOf({ row: ready(shipmentRow({ date: '2025-06-01' })), brc: ready([brcRecord()]) }), toolsOf())
    const row = document.querySelector('[data-brc="brc-1"]') as HTMLElement
    expect(row).toHaveTextContent('Payment due 1 Mar 2026')
    expect(row).toHaveTextContent(/Overdue/)
    expect(screen.queryByText(REALISATION_NOTE)).toBeNull()
  })

  it('a failed BRC read says so with Retry loading', () => {
    const onRetry = vi.fn()
    renderReal(shipment, recordsOf({ brc: { state: 'failed' } }), toolsOf(), [], onRetry)
    expect(screen.getByText("Couldn't load BRC records.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(onRetry).toHaveBeenCalledWith('brc')
  })

  describe('Post-shipment finance panel', () => {
    it('shows the ITFS note and the ECGC link that opens in a new tab with noopener (T-04-25)', () => {
      renderReal(shipment, recordsOf(), toolsOf(), ['post-shipment-finance'])
      expect(screen.getByRole('heading', { level: 3, name: 'Post-shipment finance' })).toBeInTheDocument()
      expect(screen.getByText(/runs on an ITFS platform/)).toBeInTheDocument()
      expect(screen.getByText(/Coming when an ITFS partner is live/)).toBeInTheDocument()
      const link = screen.getByRole('link', { name: /Get a quote from ECGC/ })
      expect(link).toHaveAttribute('href', 'https://www.ecgc.in')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
    })

    it('offers the TReDS request only for an accepted filing, and the button calls the handler', () => {
      const none = toolsOf({ filing: { result: { status: 'payload_ready', reference_number: null }, loading: false, failed: false, generate: vi.fn() } })
      const { unmount } = renderReal(shipment, recordsOf(), none, ['post-shipment-finance'])
      expect(screen.queryByText('Prepare TReDS Financing Request')).toBeNull()
      unmount()
      const tools = toolsOf({ filing: { result: { status: 'submitted', reference_number: 'SB-1' }, loading: false, failed: false, generate: vi.fn() } })
      renderReal(shipment, recordsOf(), tools, ['post-shipment-finance'])
      expect(screen.getByText('Prepare TReDS Financing Request')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Generate TReDS Request' }))
      expect(tools.treds.submit).toHaveBeenCalledTimes(1)
    })

    it('a recorded request shows its badge, reference and message', () => {
      const tools = toolsOf({
        filing: { result: { status: 'submitted', reference_number: 'SB-1' }, loading: false, failed: false, generate: vi.fn() },
        treds: { result: { reference_id: 'FU-9', message: 'Recorded with RXIL.' }, loading: false, submit: vi.fn() },
      })
      renderReal(shipment, recordsOf(), tools, ['post-shipment-finance'])
      expect(screen.getByText('Request Recorded')).toBeInTheDocument()
      expect(screen.getByText('FU: FU-9')).toBeInTheDocument()
      expect(screen.getByText('Recorded with RXIL.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Generate TReDS Request' })).toBeNull()
    })
  })
})

describe('stage summaries for Customs and Realisation (04-08)', () => {
  const ctx = (records: ShipmentRecords, s: Shipment = shipment) => ({
    result: resultOf('realisation'), shipment: s, companyProfile: profile, records,
  })

  it('Realisation reads the realised amount and date, else the due date, else the window wording, else No BRC record.', () => {
    const realised = brcRecord({ status: 'realized', realized_amount: 4000, realized_currency: 'EUR', realization_date: '2026-08-03' })
    expect(stageSummary('realisation', ctx(recordsOf({ row: ready(shipmentRow()), brc: ready([realised]) })))).toBe('Realised EUR 4,000 on 3 Aug 2026.')
    expect(stageSummary('realisation', ctx(recordsOf({ row: ready(shipmentRow({ date: '2026-10-15' })), brc: ready([brcRecord()]) })))).toBe('Payment due 15 Jul 2027.')
    expect(stageSummary('realisation', ctx(recordsOf({ row: ready(shipmentRow({ date: '2026-01-10' })), brc: ready([brcRecord()]) })))).toBe('Confirm with your AD bank. Both dates shown.')
    expect(stageSummary('realisation', ctx(recordsOf()))).toBe('No BRC record.')
  })

  it('Customs reads the shipping bill with its date only when it came from the import', () => {
    const billed = { ...shipment, shippingBillNo: 'SB-77' } as unknown as Shipment
    expect(stageSummary('customs', ctx(recordsOf({ row: ready(shipmentRow()) }), billed))).toBe('Shipping bill SB-77, 15 Jul 2026. LEO not recorded.')
    expect(stageSummary('customs', ctx(recordsOf({ row: ready(shipmentRow({ date_source: 'entered' })) }), billed))).toBe('Shipping bill SB-77, SB date not recorded. LEO not recorded.')
    expect(stageSummary('customs', ctx(recordsOf()))).toBe('No shipping bill recorded.')
  })
})


// ---------------------------------------------------------------------------
// One primary per page, Checks before Documents, legacy detail gone (04-08 task 3)
// ---------------------------------------------------------------------------

describe('the page has one primary: the current stage next action (04-08, Q8)', () => {
  const props = (current: StageKey | null, over: Record<string, unknown> = {}) => ({
    result: resultOf(current),
    shipment: { ...shipment, country: 'US' } as unknown as Shipment,
    companyProfile: profile,
    records: recordsOf(),
    tools: toolsOf(),
    disclosure: { stages: {}, tools: {} } as StageDisclosure,
    onToggleStage: vi.fn(),
    onToggleTool: vi.fn(),
    onNavigate: vi.fn(),
    ...over,
  })
  const primaries = () => screen.getAllByRole('button').filter((b) => b.getAttribute('data-variant') === 'primary')

  it.each([
    ['checks', 'Run compliance check'],
    ['docs', 'Create invoice'],
    ['customs', 'Import shipping bill'],
    ['realisation', 'Add BRC record'],
  ] as const)('with %s current exactly one primary is on the page: %s', (current, name) => {
    render(<ShipmentStages {...props(current)} />)
    const found = primaries()
    expect(found).toHaveLength(1)
    expect(found[0]).toHaveAccessibleName(name)
  })

  it.each([['order'], ['shipped'], ['closure'], [null]] as const)('with %s current there is no primary', (current) => {
    render(<ShipmentStages {...props(current)} />)
    expect(screen.queryAllByRole('button').filter((b) => b.getAttribute('data-variant') === 'primary')).toHaveLength(0)
  })

  it('Create invoice, Import shipping bill and Add BRC record open Invoices, RoDTEP Recovery and BRC / FIRC', () => {
    const p = props('checks', { disclosure: { stages: { docs: true, customs: true, realisation: true }, tools: {} } })
    render(<ShipmentStages {...p} />)
    fireEvent.click(screen.getByRole('button', { name: 'Create invoice' }))
    expect(p.onNavigate).toHaveBeenLastCalledWith('invoices', expect.any(String))
    fireEvent.click(screen.getByRole('button', { name: 'Import shipping bill' }))
    expect(p.onNavigate).toHaveBeenLastCalledWith('rodtep')
    fireEvent.click(screen.getByRole('button', { name: 'Add BRC record' }))
    expect(p.onNavigate).toHaveBeenLastCalledWith('brc-firc')
  })

  it('when their stage is not current the same three actions are secondary, and only the gate button is primary', () => {
    render(<ShipmentStages {...props('checks', { disclosure: { stages: { docs: true, customs: true, realisation: true }, tools: {} } })} />)
    for (const name of ['Create invoice', 'Import shipping bill', 'Add BRC record']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('data-variant', 'secondary')
    }
    expect(primaries()).toHaveLength(1)
    expect(primaries()[0]).toHaveAccessibleName('Run compliance check')
  })

  it('Order, Shipped and Closure carry no next action', () => {
    render(<ShipmentStages {...props('checks', { disclosure: { stages: { order: true, shipped: true, closure: true }, tools: {} } })} />)
    for (const key of ['order', 'shipped', 'closure']) {
      const body = document.getElementById(`stage-${key}-body`) as HTMLElement
      for (const name of ['Create invoice', 'Import shipping bill', 'Add BRC record']) {
        expect(within(body).queryByRole('button', { name })).toBeNull()
      }
    }
  })

  it('stage order on the page is Order, Checks, Documents, Customs, Shipped, Realisation, Closure', () => {
    render(<ShipmentStages {...props('docs')} />)
    const ids = Array.from(document.querySelectorAll('section[id^="stage-"]')).map((e) => e.id)
    expect(ids).toEqual(['order', 'checks', 'docs', 'customs', 'shipped', 'realisation', 'closure'].map((k) => `stage-${k}`))
  })
})

describe('the page no longer carries the old opened-row detail (04-08)', () => {
  beforeEach(() => {
    rec.loadShipmentRow.mockReset().mockResolvedValue(null)
    rec.loadInvoicesFor.mockReset().mockResolvedValue([])
    rec.loadIgstClaimsFor.mockReset().mockResolvedValue([])
    rec.loadBrcRecordsFor.mockReset().mockResolvedValue([])
    rec.loadLineFiguresFor.mockReset().mockResolvedValue(null)
  })

  it('renders no element whose id starts with shipment-detail-, and every tool is inside a stage', async () => {
    render(<ShipmentPage companyProfile={profile} onBack={vi.fn()} shipment={shipment} loadStatus="ready" tools={toolsOf()} />)
    await waitFor(() => expect(toggleOf('Checks')).toHaveAttribute('aria-expanded', 'true'))
    expect(document.querySelector('[id^="shipment-detail-"]')).toBeNull()
    for (const h3 of Array.from(document.querySelectorAll('h3'))) {
      expect(h3.closest('section[id^="stage-"]')).not.toBeNull()
    }
  })

  it('Add BRC record on the page opens BRC / FIRC when Realisation is current', async () => {
    const onNavigate = vi.fn()
    rec.loadInvoicesFor.mockResolvedValue([{ invoice: { id: 'i', status: 'draft', kind: 'commercial', invoiceNumber: 'INV-1', currency: 'USD' }, lines: [] }])
    const billed = { ...shipment, shippingBillNo: 'SB-1', gateStatus: 'approved', leoDate: '2026-07-20', egmDate: '2026-07-22' } as unknown as Shipment
    render(<ShipmentPage companyProfile={profile} onBack={vi.fn()} shipment={billed} loadStatus="ready" onNavigate={onNavigate} tools={toolsOf()} />)
    const add = await screen.findByRole('button', { name: 'Add BRC record' })
    expect(add).toHaveAttribute('data-variant', 'primary')
    fireEvent.click(add)
    expect(onNavigate).toHaveBeenCalledWith('brc-firc')
  })
})

describe('locked tools shown in their stage (04-10, D-05, UI-SPEC plan rule)', () => {
  const locked = (...views: string[]) => ({
    lockedViews: new Set(views) as never, onUpgrade: vi.fn(), ftaMeta: undefined,
  })
  const inChecks = (ctx: ReturnType<typeof locked>, open: string[] = []) =>
    render(
      <ShipmentPageContext.Provider value={ctx}>
        <ChecksStage
          shipment={{ ...shipment, country: 'EU' } as Shipment} companyProfile={profile} tools={toolsOf()} current={false}
          toolOpen={(id) => open.includes(id)} onToggleTool={vi.fn()}
        />
      </ShipmentPageContext.Provider>,
    )

  it('a ToolPanel with a feature the context locks shows the locked card with the FEATURE_ACCESS sentence and Upgrade plan', () => {
    const ctx = locked('label-validator')
    render(
      <ShipmentPageContext.Provider value={ctx}>
        <ToolPanel id="x" name="x" title="Label check" result="r" open feature="label-validator" onToggle={vi.fn()}>
          <p>panel body</p>
        </ToolPanel>
      </ShipmentPageContext.Provider>,
    )
    expect(screen.getByRole('heading', { level: 3, name: 'Label check' })).toBeInTheDocument()
    expect(screen.getByText(FEATURE_ACCESS['label-validator'].description)).toBeInTheDocument()
    expect(screen.queryByText('panel body')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade plan' }))
    expect(ctx.onUpgrade).toHaveBeenCalledTimes(1)
  })

  it('with the default context (nothing locked) no panel is locked, feature or not', () => {
    render(
      <ToolPanel id="x" name="x" title="Label check" result="r" open feature="label-validator" onToggle={vi.fn()}>
        <p>panel body</p>
      </ToolPanel>,
    )
    expect(screen.getByText('panel body')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Upgrade plan' })).toBeNull()
  })

  it('Checks: a locked Label check stays in the stage as a locked card; the other four embedded tools are not locked', () => {
    inChecks(locked('label-validator'))
    expect(screen.getByRole('heading', { level: 3, name: 'Label check' })).toBeInTheDocument()
    expect(screen.getByText(FEATURE_ACCESS['label-validator'].description)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Upgrade plan' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Open label check' })).toBeNull()
    for (const name of ['Open FTA eligibility', 'Open contract review', 'Open CBAM and EU rules']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('Checks: each of the four Checks tools locks by its own feature key', () => {
    inChecks(locked('fta', 'contract-review', 'eu-compliance', 'label-validator'))
    expect(screen.getAllByRole('button', { name: 'Upgrade plan' })).toHaveLength(4)
    for (const key of ['fta', 'contract-review', 'eu-compliance', 'label-validator'] as const) {
      expect(screen.getByText(FEATURE_ACCESS[key].description)).toBeInTheDocument()
    }
    // The gate and the HS code check are not embedded screens: never locked by this plan.
    expect(screen.getByRole('button', { name: 'Open compliance gate' })).toBeInTheDocument()
  })

  it('Checks: with nothing locked no lock shows', () => {
    inChecks(locked())
    expect(screen.queryByRole('button', { name: 'Upgrade plan' })).toBeNull()
  })

  it('Documents: a locked Document review stays in the stage; Certificate of origin and Deal pack are not locked', () => {
    render(
      <ShipmentPageContext.Provider value={locked('doc-review')}>
        <DocumentsStage
          shipment={{ ...shipment, country: 'EU' } as Shipment} companyProfile={profile} records={recordsOf()} tools={toolsOf()}
          toolOpen={() => false} onToggleTool={vi.fn()} onRetry={vi.fn()} onJumpToRecord={vi.fn()}
        />
      </ShipmentPageContext.Provider>,
    )
    expect(screen.getByRole('heading', { level: 3, name: 'Document review' })).toBeInTheDocument()
    expect(screen.getByText(FEATURE_ACCESS['doc-review'].description)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Upgrade plan' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Open certificate of origin' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open deal pack' })).toBeInTheDocument()
  })

  it('the page provides the context from its props: a locked Label check shows and Upgrade plan calls onUpgrade', async () => {
    rec.loadShipmentRow.mockReset().mockResolvedValue(null)
    rec.loadInvoicesFor.mockReset().mockResolvedValue([])
    rec.loadIgstClaimsFor.mockReset().mockResolvedValue([])
    rec.loadBrcRecordsFor.mockReset().mockResolvedValue([])
    rec.loadLineFiguresFor.mockReset().mockResolvedValue(null)
    const onUpgrade = vi.fn()
    render(
      <ShipmentPage
        companyProfile={profile} onBack={vi.fn()} shipment={shipment} loadStatus="ready" tools={toolsOf()}
        lockedViews={new Set(['label-validator']) as never} onUpgrade={onUpgrade}
      />,
    )
    await waitFor(() => expect(toggleOf('Checks')).toHaveAttribute('aria-expanded', 'true'))
    const panel = document.getElementById('tool-label-check') as HTMLElement
    expect(within(panel).getByText(FEATURE_ACCESS['label-validator'].description)).toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: 'Upgrade plan' }))
    expect(onUpgrade).toHaveBeenCalledTimes(1)
  })
})

// ----------------------------------------------------------------------------
// Phase 9: typing LEO, EGM and a shipping bill
// ----------------------------------------------------------------------------
const billedShipment = { ...shipment, shippingBillNo: '7654321' } as Shipment
const writerOf = () => ({ save: vi.fn().mockResolvedValue(undefined), addShippingBill: vi.fn().mockResolvedValue(undefined) })
const typeDate = (label: string, text: string) => {
  const input = screen.getByLabelText(label)
  fireEvent.change(input, { target: { value: text } })
  fireEvent.blur(input)
}
const customsProps = { records: recordsOf({ row: ready({ id: shipment.id, hs_code: '7306', date: '2026-07-15' } as never) }), toolOpen: () => false, onToggleTool: vi.fn(), onRetry: vi.fn() }

describe('stage entry (Phase 9, STAGE-01, STAGE-02)', () => {
  it('saves a typed LEO date, and Customs then reads Done', async () => {
    const writer = writerOf()
    function Page() {
      const [s, setS] = useState(billedShipment)
      const result = stageStatusFor({ shipment: s, invoices: ready([]), brc: ready([]) })
      return (
        <>
          <span data-testid="customs">{result.stages.customs}</span>
          <CustomsStage {...customsProps} shipment={s} writer={writer} onSaved={() => setS({ ...s, leoDate: '2026-02-24' })} />
        </>
      )
    }
    render(<Page />)
    expect(screen.getByTestId('customs')).toHaveTextContent('in_progress')
    typeDate('LEO date', '24/02/2026')
    fireEvent.click(screen.getByRole('button', { name: 'Save LEO' }))
    await waitFor(() => expect(screen.getByTestId('customs')).toHaveTextContent('done'))
    expect(writer.save).toHaveBeenCalledTimes(1)
    expect(writer.save.mock.calls[0].slice(0, 2)).toEqual([[shipment.id], { leo_date: '2026-02-24' }])
  })
  it('refuses a future LEO date and writes nothing', () => {
    const writer = writerOf()
    render(<CustomsStage {...customsProps} shipment={billedShipment} writer={writer} />)
    typeDate('LEO date', '01/01/2099')
    fireEvent.click(screen.getByRole('button', { name: 'Save LEO' }))
    expect(screen.getByText('A LEO date cannot be in the future.')).toBeTruthy()
    expect(writer.save).not.toHaveBeenCalled()
  })
  it('clears a LEO date only after the confirmation', async () => {
    const writer = writerOf()
    render(<CustomsStage {...customsProps} shipment={{ ...billedShipment, leoDate: '2026-02-24' }} writer={writer} />)
    fireEvent.click(screen.getByRole('button', { name: 'Clear LEO date' }))
    expect(writer.save).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear LEO date' }))
    await waitFor(() => expect(writer.save.mock.calls[0]?.[1]).toEqual({ leo_date: null }))
  })
  it('saves EGM date and trimmed number; an empty number is null (D-03)', async () => {
    const writer = writerOf()
    render(<ShippedStage shipment={billedShipment} writer={writer} />)
    typeDate('EGM date', '01/03/2026')
    fireEvent.change(screen.getByLabelText('EGM number (optional)'), { target: { value: '  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save EGM' }))
    await waitFor(() => expect(writer.save).toHaveBeenCalledWith([shipment.id], { egm_date: '2026-03-01', egm_no: null }))
  })
  it('adds a shipping bill only after the confirmation that it is locked', async () => {
    const writer = writerOf()
    render(<CustomsStage {...customsProps} shipment={shipment} writer={writer} />)
    fireEvent.change(screen.getByLabelText('Shipping bill number'), { target: { value: '222' } })
    typeDate('SB date', '01/03/2026')
    fireEvent.click(screen.getByRole('button', { name: 'Add shipping bill' }))
    expect(writer.addShippingBill).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toHaveTextContent('cannot be changed afterwards')
    fireEvent.click(screen.getByRole('button', { name: 'Save shipping bill' }))
    await waitFor(() => expect(writer.addShippingBill).toHaveBeenCalledWith(shipment.id, '222', '2026-03-01', expect.objectContaining({ hs_code: '7306' })))
  })
  it('is open inside a read-only view only with the granted writer', () => {
    const { unmount } = render(
      <ReadOnlyScope readOnly><ShippedStage shipment={billedShipment} writer={writerOf()} unlock /></ReadOnlyScope>,
    )
    expect(screen.getByRole('button', { name: 'Save EGM' })).toBeEnabled()
    unmount()
    const viewer = render(<ReadOnlyScope readOnly><ShippedStage shipment={billedShipment} writer={writerOf()} /></ReadOnlyScope>)
    expect(screen.getByRole('button', { name: 'Save EGM' })).toHaveAttribute('aria-disabled', 'true')
    viewer.unmount()
    render(<ShippedStage shipment={billedShipment} />)
    expect(screen.queryByRole('button', { name: 'Save EGM' })).toBeNull()
  })
})

// ----------------------------------------------------------------------------
// Phase 9: EDPMS closure (STAGE-03)
// ----------------------------------------------------------------------------
const inrBilled = { ...billedShipment, valueCurrency: 'INR', shipmentValue: 900000 } as Shipment
const realisedRecords = recordsOf({ brc: ready([{ status: 'realized' }] as never) })
const closureProps = { companyProfile: profile, records: realisedRecords, onRetry: vi.fn() }
const closed = { ...inrBilled, edpmsClosedOn: '2026-05-04', edpmsClosedHow: 'bank_marked_off' } as Shipment

describe('ClosureStage (Phase 9, D-05 to D-09)', () => {
  it('records a declaration closure with the three fields, and the strip reads Done', async () => {
    const writer = writerOf()
    function Host() {
      const [s, setS] = useState(inrBilled)
      return (
        <>
          <div data-testid="closure">{stageStatusFor({ shipment: s, invoices: ready([]), brc: ready([{ status: 'realized' }]) }).stages.closure}</div>
          <ClosureStage {...closureProps} shipment={s} writer={writer} onSaved={() => setS({ ...s, edpmsClosedOn: '2026-05-04' })} />
        </>
      )
    }
    render(<Host />)
    fireEvent.click(screen.getByRole('button', { name: 'Record closure' }))
    expect(screen.getByText('Mark it closed only after your bank has closed the entry in EDPMS.')).toBeInTheDocument()
    typeDate('Closure date', '04/05/2026')
    fireEvent.click(screen.getByRole('button', { name: 'Closed on my declaration' }))
    fireEvent.change(screen.getByLabelText('Bank reference or note (optional)'), { target: { value: ' AD/77 ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save closure' }))
    await waitFor(() => expect(screen.getByTestId('closure')).toHaveTextContent('done'))
    expect(writer.save).toHaveBeenCalledWith([shipment.id], { edpms_closed_on: '2026-05-04', edpms_closed_how: 'exporter_declaration', edpms_closure_ref: 'AD/77' })
  })

  it('asks for the shipping bill first, then for realisation, and writes nothing', () => {
    const { rerender } = render(<ClosureStage {...closureProps} shipment={shipment} writer={writerOf()} />)
    expect(screen.getByText('Add the shipping bill first.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record closure' })).toBeDisabled()
    rerender(<ClosureStage {...closureProps} records={recordsOf()} shipment={inrBilled} writer={writerOf()} />)
    expect(screen.getByText('Mark the buyer payment realised on its BRC record first.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record closure' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Print declaration' })).toBeNull()
  })

  it('over the limit, or with no rupee value, the declaration option is disabled and says why', () => {
    const { rerender } = render(<ClosureStage {...closureProps} shipment={{ ...inrBilled, shipmentValue: 1000001 }} writer={writerOf()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Record closure' }))
    expect(screen.getByRole('button', { name: 'Closed on my declaration' })).toBeDisabled()
    expect(screen.getByText('Over Rs 10 lakh: your bank marks it off after realisation.')).toBeInTheDocument()
    rerender(<ClosureStage {...closureProps} shipment={{ ...inrBilled, valueCurrency: 'USD' }} writer={writerOf()} />)
    expect(screen.getByText('Type the rupee value on the shipping bill in Customs first.')).toBeInTheDocument()
  })

  it('prints the one-bill declaration and writes nothing', () => {
    const doc = { write: vi.fn(), close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue({ document: doc } as unknown as Window)
    const writer = writerOf()
    render(<ClosureStage {...closureProps} shipment={inrBilled} writer={writer} />)
    fireEvent.click(screen.getByRole('button', { name: 'Print declaration' }))
    expect(doc.write).toHaveBeenCalledWith(expect.stringContaining('7654321'))
    expect(writer.save).not.toHaveBeenCalled()
    open.mockRestore()
  })

  it('reopens only after the confirmation, clearing all three fields', async () => {
    const writer = writerOf()
    render(<ClosureStage {...closureProps} shipment={closed} writer={writer} />)
    expect(screen.getByText('Closed on 4 May 2026, marked off by bank')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reopen entry' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep closed' }))
    expect(writer.save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reopen entry' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reopen entry' }))
    await waitFor(() => expect(writer.save).toHaveBeenCalledWith([shipment.id], { edpms_closed_on: null, edpms_closed_how: null, edpms_closure_ref: null }))
  })

  it('a foreign-currency bill takes the typed rupee value in Customs', async () => {
    const writer = writerOf()
    render(<CustomsStage {...customsProps} shipment={{ ...billedShipment, valueCurrency: 'USD' }} writer={writer} />)
    fireEvent.change(screen.getByLabelText('Value on shipping bill (Rs)'), { target: { value: '9,50,000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save value' }))
    await waitFor(() => expect(writer.save).toHaveBeenCalledWith([shipment.id], { sb_value_inr: 950000 }))
  })
})
