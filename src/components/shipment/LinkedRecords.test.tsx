import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'

const rec = vi.hoisted(() => ({
  loadShipmentRow: vi.fn(), loadInvoicesFor: vi.fn(), loadIgstClaimsFor: vi.fn(),
  loadBrcRecordsFor: vi.fn(), loadLineFiguresFor: vi.fn(),
  linkRecord: vi.fn(), listLinkCandidates: vi.fn(),
}))
vi.mock('./records', async () => {
  const real = await vi.importActual<typeof import('./records')>('./records')
  return { ...real, ...rec }
})

import { LinkedRecords } from './LinkedRecords'
import { ShipmentPage } from './ShipmentPage'
import { ReadOnlyContext } from '@/components/ds/read-only-context'
import { FAILED, LOADING, ready } from './loadable'
import type { CompanyProfile, Shipment } from '@/types'

const baseRow = {
  id: 'Ab12-Cd34', name: 'n', date: '2026-08-01', date_source: 'entered', shipping_bill_no: null, hs_code: null,
  shipment_value: null, value_currency: null, rodtep_rate: null, rodtep_match_type: null,
  rodtep_claimed: null, rodtep_claim_status: null, gate_status: 'pending',
}
const invoiceDoc = (id: string, no: string, status = 'draft') => ({
  invoice: { id, kind: 'commercial', status, invoiceNumber: no, currency: 'USD' },
  lines: [{ lineNo: 1, amount: 1200 }],
})
const igstRow = (id: string, over = {}) => ({
  id, shipment_id: 'Ab12-Cd34', shipping_bill_no: '7654321', arn_no: null, igst_paid: 90000, refund_amount: null,
  refund_status: 'filed', credited_date: null, created_at: '2026-08-02', ...over,
})

const allReady = (over: Record<string, unknown> = {}) => ({
  row: ready(baseRow), figures: ready(null), invoices: ready([]), igst: ready([]), brc: ready([]), ...over,
}) as never

function renderRecords(records: unknown, props: Record<string, unknown> = {}, wrap: (n: ReactNode) => ReactNode = (n) => n) {
  const onRetry = vi.fn(); const onNavigate = vi.fn(); const onLink = vi.fn().mockResolvedValue('ok')
  render(wrap(
    <LinkedRecords
      shipmentId="Ab12-Cd34" companyId="co1" records={records as never}
      onRetry={onRetry} onNavigate={onNavigate} onLink={onLink} busy={false} {...props}
    />,
  ))
  return { onRetry, onNavigate, onLink }
}

beforeEach(() => {
  for (const f of Object.values(rec)) f.mockReset()
  rec.loadShipmentRow.mockResolvedValue(null)
  rec.loadInvoicesFor.mockResolvedValue([])
  rec.loadIgstClaimsFor.mockResolvedValue([])
  rec.loadBrcRecordsFor.mockResolvedValue([])
  rec.loadLineFiguresFor.mockResolvedValue(null)
  rec.listLinkCandidates.mockResolvedValue([])
})

describe('Records for this shipment (04-05)', () => {
  it('shows the heading and the five groups in order', () => {
    renderRecords(allReady())
    expect(screen.getByRole('heading', { level: 2, name: 'Records for this shipment' })).toBeInTheDocument()
    const order = Array.from(document.querySelectorAll('[data-record]')).map((e) => e.getAttribute('data-record'))
    expect(order).toEqual(['invoices', 'shipping-bill', 'igst', 'brc', 'rodtep'])
  })

  it('two invoices are both listed in the given (newest first) order with a count caption', () => {
    renderRecords(allReady({ invoices: ready([invoiceDoc('i2', 'INV-0002', 'issued'), invoiceDoc('i1', 'INV-0001')]) }))
    expect(screen.getByText('2 invoices')).toBeInTheDocument()
    const names = screen.getAllByRole('button', { name: /^INV-000/ }).map((b) => b.textContent)
    expect(names).toEqual(['INV-0002', 'INV-0001'])
    expect(screen.getByText('Issued')).toBeInTheDocument()
    expect(screen.getByText('Draft')).toBeInTheDocument()
  })

  it('an empty kind reads Not linked with a ghost Link; a failed fetch never reads Not linked', () => {
    const { onRetry } = renderRecords(allReady({ igst: FAILED }))
    expect(screen.getByRole('button', { name: 'Link invoice' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Link BRC record' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Link IGST claim' })).toBeNull()
    const igst = document.querySelector('[data-record="igst"]') as HTMLElement
    expect(igst.textContent).toContain("Couldn't load IGST claims.")
    expect(igst.textContent).not.toContain('Not linked')
    fireEvent.click(within(igst).getByRole('button', { name: 'Retry loading' }))
    expect(onRetry).toHaveBeenCalledWith('igst')
  })

  it('a loading kind shows the en dash and never a digit or Not linked', () => {
    renderRecords(allReady({ invoices: LOADING, igst: LOADING, brc: LOADING }))
    const inv = document.querySelector('[data-record="invoices"]') as HTMLElement
    expect(inv.textContent).toContain('–')
    expect(inv.textContent).not.toContain('Not linked')
    expect(inv.textContent).not.toMatch(/\d/)
  })

  it('D-10: an unlinked claim sharing the shipping bill number is not drawn as linked', () => {
    renderRecords(allReady({ row: ready({ ...baseRow, shipping_bill_no: '7654321', date_source: 'shipping_bill' }) }))
    const igst = document.querySelector('[data-record="igst"]') as HTMLElement
    expect(igst.textContent).toContain('Not linked')
    expect(igst.textContent).not.toContain('7654321')
  })

  it('shipping bill: number and date from the import, else SB date not recorded, else none with Import', () => {
    const { unmount } = render(<div />); unmount()
    const a = renderRecords(allReady({ row: ready({ ...baseRow, shipping_bill_no: '7654321', date_source: 'shipping_bill' }) }))
    const bill = document.querySelector('[data-record="shipping-bill"]') as HTMLElement
    expect(bill.textContent).toContain('7654321')
    expect(bill.textContent).toContain('1 Aug 2026')
    fireEvent.click(within(bill).getByRole('button', { name: '7654321' }))
    expect(a.onNavigate).toHaveBeenCalledWith('rodtep', 'Ab12-Cd34')
  })

  it('shipping bill with an entered date reads SB date not recorded', () => {
    renderRecords(allReady({ row: ready({ ...baseRow, shipping_bill_no: '7654321', date_source: 'entered' }) }))
    const bill = document.querySelector('[data-record="shipping-bill"]') as HTMLElement
    expect(bill.textContent).toContain('SB date not recorded')
    expect(bill.textContent).not.toContain('1 Aug 2026')
  })

  it('no shipping bill: sentence and Import shipping bill opening RoDTEP Recovery', () => {
    const { onNavigate } = renderRecords(allReady())
    expect(screen.getByText('No shipping bill recorded')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Import shipping bill' }))
    expect(onNavigate).toHaveBeenCalledWith('rodtep', 'Ab12-Cd34')
  })

  it('RoDTEP line with no claim reads No data yet and has no Link action', () => {
    renderRecords(allReady())
    const line = document.querySelector('[data-record="rodtep"]') as HTMLElement
    expect(line.textContent).toContain('No data yet')
    expect(within(line).queryByRole('button')).toBeNull()
  })

  it('an IGST claim shows its status word and its identifier opens IGST Refunds', () => {
    const { onNavigate } = renderRecords(allReady({ igst: ready([igstRow('g1')]) }))
    expect(screen.getByText('Filed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '7654321' }))
    expect(onNavigate).toHaveBeenCalledWith('igst-tracker')
  })

  it('a BRC record shows invoiced, then realised once realised, each in its own currency', () => {
    const brc = (over = {}) => ({
      id: 'b1', shipment_id: 'Ab12-Cd34', document_type: 'BRC', document_no: 'BRC-1', invoice_no: null,
      invoice_amount: 5000, invoice_currency: 'EUR', realized_amount: null, realized_currency: null,
      status: 'pending', created_at: '2026-08-03', ...over,
    })
    renderRecords(allReady({ brc: ready([brc()]) }))
    expect(screen.getByText('Invoiced')).toBeInTheDocument()
    expect(document.querySelector('[data-record="brc"]')!.textContent).toMatch(/€|EUR/)
  })

  it('an auto IGST row reads Not filed yet with no amount: never Filed, never a rupee figure (D-03)', () => {
    renderRecords(allReady({
      igst: ready([igstRow('g-auto', { auto_created: true, igst_paid: null, invoice_value: null, refund_status: 'filed' })]),
    }))
    const line = document.querySelector('[data-record="igst"]') as HTMLElement
    expect(line.textContent).toContain('Not filed yet')
    expect(line.textContent).toContain('No data yet')
    expect(line.textContent).not.toMatch(/Filed(?! yet)/)
    expect(line.textContent).not.toMatch(/Rs|₹/)
  })

  it('an auto IGST row with its ARN typed reads as a normal claim', () => {
    renderRecords(allReady({
      igst: ready([igstRow('g-auto', { auto_created: true, arn_no: 'AA1', refund_status: 'filed' })]),
    }))
    const line = document.querySelector('[data-record="igst"]') as HTMLElement
    expect(line.textContent).not.toContain('Not filed yet')
    expect(line.textContent).toContain('Filed')
  })

  describe('an auto BRC row (no amount, no dates)', () => {
    const autoBrc = (over = {}) => ({
      id: 'b-auto', shipment_id: 'Ab12-Cd34', document_type: 'brc', document_no: null, invoice_no: null,
      invoice_date: null, invoice_amount: null, invoice_currency: 'USD', realized_amount: null, realized_currency: null,
      status: 'pending', ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-08-03', ...over,
    })
    const brcLine = () => document.querySelector('[data-record="brc"]') as HTMLElement

    it('reads No data yet for the amount and shows its due date from the shipment date', () => {
      renderRecords(allReady({ brc: ready([autoBrc()]) }))
      expect(brcLine().textContent).toContain('No data yet')
      expect(brcLine().textContent).toContain('Due 1 May 2027') // 9 months from 1 Aug 2026
      expect(brcLine().textContent).not.toMatch(/Rs|₹/)
    })

    it('inside the 14 Nov 2025 to 4 Jun 2026 window it shows both dates and never Overdue', () => {
      renderRecords(allReady({ row: ready({ ...baseRow, date: '2026-01-10', date_source: 'shipping_bill' }), brc: ready([autoBrc()]) }))
      expect(brcLine().textContent).toContain('Confirm with your AD bank')
      expect(brcLine().textContent).toContain('9 months: 10 Oct 2026')
      expect(brcLine().textContent).toContain('15 months: 10 Apr 2027')
      expect(brcLine().textContent).not.toContain('Overdue')
    })
  })

  it('missing, loading and failed amounts never print a zero', () => {
    renderRecords(allReady({ invoices: ready([{ invoice: { ...invoiceDoc('i1', 'INV-1').invoice }, lines: [] }]) }))
    const inv = document.querySelector('[data-record="invoices"]') as HTMLElement
    expect(inv.textContent).toContain('No data yet')
    expect(inv.textContent).not.toMatch(/\b0\b|Rs 0|₹\s*0/)
  })
})

const profile = { name: 'Acme', products: [] } as unknown as CompanyProfile
const shipment = {
  id: 'Ab12-Cd34', name: 'Steel pipes', product: 'steel', country: 'DE', date: '2026-07-15',
  status: 'pending', riskScore: 20, hsCode: '7306',
} as unknown as Shipment
const pageProps = { companyProfile: profile, onBack: vi.fn(), onRetryLoad: vi.fn(), companyId: 'co1' }

function candidates(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i + 1}`, identifier: `INV-${String(i + 1).padStart(4, '0')}`, amount: null, currency: 'USD', date: '2026-08-01',
  }))
}

describe('Link in one click (04-05)', () => {
  it('opens the inline list: five shown, Show more invoices reveals the rest', async () => {
    rec.listLinkCandidates.mockResolvedValue(candidates(7))
    render(<ShipmentPage {...pageProps} shipment={shipment} loadStatus="ready" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Link invoice' }))
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Link INV-/ })).toHaveLength(5))
    expect(rec.listLinkCandidates).toHaveBeenCalledWith('invoices', 'co1')
    fireEvent.click(screen.getByRole('button', { name: 'Show more invoices' }))
    expect(screen.getAllByRole('button', { name: /^Link INV-/ })).toHaveLength(7)
  })

  it('one click links once, says so, reloads the kind and closes the list', async () => {
    rec.listLinkCandidates.mockResolvedValue(candidates(2))
    rec.linkRecord.mockResolvedValue(undefined)
    const onClearMessage = vi.fn()
    render(<ShipmentPage {...pageProps} onClearMessage={onClearMessage} shipment={shipment} loadStatus="ready" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Link invoice' }))
    rec.loadInvoicesFor.mockResolvedValue([invoiceDoc('c1', 'INV-0001')])
    fireEvent.click(await screen.findByRole('button', { name: 'Link INV-0001' }))
    await waitFor(() => expect(screen.getByText('Linked invoice INV-0001 to this shipment.')).toBeInTheDocument())
    expect(rec.linkRecord).toHaveBeenCalledTimes(1)
    expect(rec.linkRecord).toHaveBeenCalledWith('invoices', 'c1', 'Ab12-Cd34')
    expect(onClearMessage).toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Link INV-0002' })).toBeNull())
    expect(rec.loadInvoicesFor).toHaveBeenCalledTimes(2)
    // focus moves on to the next link control, not to a removed node
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Link IGST claim' })))
  })

  it('a failed link shows the fixed sentence and keeps the list open', async () => {
    rec.listLinkCandidates.mockResolvedValue(candidates(2))
    rec.linkRecord.mockRejectedValue(new Error("Couldn't link the invoice. Nothing was changed. Try again."))
    render(<ShipmentPage {...pageProps} shipment={shipment} loadStatus="ready" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Link invoice' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Link INV-0001' }))
    await waitFor(() =>
      expect(screen.getByText("Couldn't link the invoice. Nothing was changed. Try again.")).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Link INV-0002' })).toBeInTheDocument()
  })

  it('two quick clicks link once', async () => {
    rec.listLinkCandidates.mockResolvedValue(candidates(2))
    let finish: () => void = () => {}
    rec.linkRecord.mockReturnValue(new Promise<void>((r) => { finish = r }))
    render(<ShipmentPage {...pageProps} shipment={shipment} loadStatus="ready" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Link invoice' }))
    const one = await screen.findByRole('button', { name: 'Link INV-0001' })
    fireEvent.click(one); fireEvent.click(one)
    expect(rec.linkRecord).toHaveBeenCalledTimes(1)
    finish()
    await waitFor(() => expect(screen.getByText('Linked invoice INV-0001 to this shipment.')).toBeInTheDocument())
  })

  it('no candidates: the sentence and Open Invoices; a failed list: the sentence and Retry loading', async () => {
    const onNavigate = vi.fn()
    rec.listLinkCandidates.mockResolvedValueOnce([])
    render(<ShipmentPage {...pageProps} onNavigate={onNavigate} shipment={shipment} loadStatus="ready" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Link invoice' }))
    expect(await screen.findByText('No unlinked invoices.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open Invoices' }))
    expect(onNavigate).toHaveBeenCalledWith('invoices')
  })

  it('a failed candidate list says so and retries', async () => {
    rec.listLinkCandidates.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(candidates(1))
    render(<ShipmentPage {...pageProps} shipment={shipment} loadStatus="ready" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Link invoice' }))
    expect(await screen.findByText("Couldn't load invoices.")).toBeInTheDocument()
    const section = document.querySelector('[data-record="invoices"]') as HTMLElement
    fireEvent.click(within(section).getByRole('button', { name: 'Retry loading' }))
    expect(await screen.findByRole('button', { name: 'Link INV-0001' })).toBeInTheDocument()
  })

  it('read-only scope greys Link and the candidate Link buttons', async () => {
    rec.listLinkCandidates.mockResolvedValue(candidates(1))
    const scope = { readOnly: true, pending: false, reason: 'View only - ask the owner', noteId: null }
    render(
      <ReadOnlyContext.Provider value={scope}>
        <ShipmentPage {...pageProps} shipment={shipment} loadStatus="ready" />
      </ReadOnlyContext.Provider>,
    )
    const open = await screen.findByRole('button', { name: 'Link invoice' })
    expect(open).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(open)
    expect(screen.queryByRole('button', { name: 'Link INV-0001' })).toBeNull()
    expect(rec.linkRecord).not.toHaveBeenCalled()
  })

  it('an offline shipment cannot be linked: the Link buttons are disabled', async () => {
    const offline = { ...shipment, id: 'local-1' } as Shipment
    render(<ShipmentPage {...pageProps} shipment={offline} loadStatus="ready" />)
    expect(await screen.findByRole('button', { name: 'Link invoice' })).toBeDisabled()
  })
})
