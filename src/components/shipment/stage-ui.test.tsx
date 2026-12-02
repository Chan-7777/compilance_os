import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { useState } from 'react'

const rec = vi.hoisted(() => ({
  loadShipmentRow: vi.fn(), loadInvoicesFor: vi.fn(), loadIgstClaimsFor: vi.fn(),
  loadBrcRecordsFor: vi.fn(), loadLineFiguresFor: vi.fn(),
}))
vi.mock('./records', async () => ({ ...(await vi.importActual<typeof import('./records')>('./records')), ...rec }))

import { StageSection } from './StageSection'
import { ToolPanel } from './ToolPanel'
import { ShipmentStages, type StageDisclosure } from './ShipmentStages'
import { ShipmentPage } from './ShipmentPage'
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

  it('Shipped and Closure read No data yet with their captions and carry no tools', () => {
    const props = baseProps()
    props.disclosure = { stages: { shipped: true, closure: true }, tools: {} }
    render(<ShipmentStages {...props} />)
    expect(screen.getAllByText('No data yet.').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('ComplianceOS does not record EGM or transit for this shipment yet.')).toBeInTheDocument()
    expect(screen.getByText('ComplianceOS does not record EDPMS closure for this shipment yet.')).toBeInTheDocument()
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
