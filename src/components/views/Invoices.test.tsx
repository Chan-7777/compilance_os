// Invoices screen (list and editor). Written at 7eb7179 as a characterization of the screen
// before the restyle (02.3-02); the list cases were rewritten RED-first for the design-system
// list in 02.3-05, and the editor cases are rewritten RED-first in 02.3-06.
// Every path a user can take is pinned by what they see and by the exact arguments of every
// write and every print. The lib's own apply helpers and invoiceDocumentFromRows run for
// real, so the editor is filled and the printed document is built exactly as in the app;
// only the network functions and the three print functions are replaced. 02.3-05 to 02.3-07
// rewrite the selectors RED-first; this suite is what proves every save, issue, cancel,
// delete, link and print still works after them.
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, within, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'
import type { CompanyProfile } from '@/types'
import type { InvoiceListItem, ShipmentOption } from '@/lib/invoices'
import type { Masters as MasterData } from '@/lib/masters'
import { invoiceDocumentFromRows, type InvoiceDocument } from '@/lib/invoice-documents'
import { PAGE_TITLES } from '@/components/page-titles'
import { isoDatesIn, pageText } from '@/test/rendered-dates'

vi.mock('@/lib/invoices', () => ({
  listInvoices: vi.fn(),
  fetchInvoiceDocument: vi.fn(),
  saveInvoiceDraft: vi.fn(),
  issueInvoice: vi.fn(),
  cancelInvoice: vi.fn(),
  deleteInvoiceDraft: vi.fn(),
  linkInvoiceToShipment: vi.fn(),
  listShipmentOptions: vi.fn(),
}))
vi.mock('@/lib/invoice-documents', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/invoice-documents')>()
  return { ...actual, printCommercialInvoice: vi.fn(), printProformaInvoice: vi.fn(), printPackingList: vi.fn() }
})
vi.mock('@/lib/masters', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/masters')>()
  return { ...actual, loadMasters: vi.fn(), addBuyer: vi.fn() }
})

import {
  listInvoices, fetchInvoiceDocument, saveInvoiceDraft, issueInvoice, cancelInvoice, deleteInvoiceDraft,
  linkInvoiceToShipment, listShipmentOptions,
} from '@/lib/invoices'
import { printCommercialInvoice, printProformaInvoice, printPackingList } from '@/lib/invoice-documents'
import { addBuyer, loadMasters, NO_MASTERS } from '@/lib/masters'
import { Invoices } from './Invoices'

const list = vi.mocked(listInvoices)
const fetchDoc = vi.mocked(fetchInvoiceDocument)
const saveDraft = vi.mocked(saveInvoiceDraft)
const issue = vi.mocked(issueInvoice)
const cancel = vi.mocked(cancelInvoice)
const del = vi.mocked(deleteInvoiceDraft)
const link = vi.mocked(linkInvoiceToShipment)
const shipments = vi.mocked(listShipmentOptions)
const mastersLoad = vi.mocked(loadMasters)
const printInvoice = vi.mocked(printCommercialInvoice)
const printProforma = vi.mocked(printProformaInvoice)
const printPacking = vi.mocked(printPackingList)

const GSTIN = '27AAACX0000X1Z5'
const SUBTITLE = 'Multi-line commercial and proforma invoices with a matching packing list.'
// The owner's wording, verbatim: the CBIC rate note in the editor, and the numbering note under the list header.
const CBIC = "Use the CBIC notified export rate for the shipping bill date. The app's built-in rates are placeholders and can't be used to issue."
const NOTE = 'Use your own invoice number (the one that goes on GSTR-1 and the shipping bill); ComplianceOS never generates one. Issued invoices are frozen.'

const profile: CompanyProfile = {
  name: 'Exports Ltd', size: 'small', gstin: GSTIN, iec: 'ABCDE12345', stateCode: '27',
  address: '12 Dock Road', city: 'Mumbai', state: 'Maharashtra', pin: '400001', portOfLoading: 'Nhava Sheva',
}

const draft: InvoiceListItem = {
  id: 'i1', shipmentId: null, kind: 'commercial', status: 'draft', invoiceNumber: 'EXP/26-27/014',
  invoiceDate: '2026-11-02', buyerName: 'Acme', exporterGstin: GSTIN, currency: 'USD', updatedAt: '2026-11-02T10:00:00Z',
}
const issuedProforma: InvoiceListItem = {
  id: 'i2', shipmentId: 's1', kind: 'proforma', status: 'issued', invoiceNumber: 'EXP/26-27/010',
  invoiceDate: '2026-10-20', buyerName: 'Globex', exporterGstin: GSTIN, currency: 'EUR', updatedAt: '2026-10-20T10:00:00Z',
}
const cancelled: InvoiceListItem = {
  id: 'i3', shipmentId: null, kind: 'commercial', status: 'cancelled', invoiceNumber: 'EXP/26-27/009',
  invoiceDate: '2026-10-05', buyerName: 'Initech', exporterGstin: GSTIN, currency: 'USD', updatedAt: '2026-10-05T10:00:00Z',
}
const unnumbered: InvoiceListItem = {
  id: 'i4', shipmentId: null, kind: 'commercial', status: 'draft', invoiceNumber: null,
  invoiceDate: null, buyerName: null, exporterGstin: null, currency: 'USD', updatedAt: '2026-11-03T10:00:00Z',
}
const ROWS = [draft, issuedProforma, cancelled, unnumbered]

const SHIPMENTS: ShipmentOption[] = [{ id: 's1', name: 'Shipment to Hamburg', date: '2026-10-30' }]

/** A fetched invoice document, built from database-shaped rows by the real mapper. */
function docFor(item: InvoiceListItem, over: Record<string, unknown> = {}): InvoiceDocument {
  return invoiceDocumentFromRows({
    id: item.id, kind: item.kind, status: item.status, invoice_number: item.invoiceNumber,
    invoice_date: item.invoiceDate, buyer_name: item.buyerName, buyer_country: 'DE', exporter_gstin: item.exporterGstin,
    exporter_name: 'Exports Ltd', exporter_iec: 'ABCDE12345', exporter_address: '12 Dock Road',
    incoterm: 'FOB', currency: item.currency, fx_rate_inr: 83.1, fx_rate_date: '2026-11-01', shipment_id: item.shipmentId,
    ...over,
  }, [
    { line_no: 1, description: 'Cotton yarn', hs_code: '520512', quantity: 100, uom: 'KGS', unit_price: 2.5, amount: 250 },
  ])
}
const DOCS: Record<string, InvoiceDocument> = {
  i1: docFor(draft), i2: docFor(issuedProforma), i3: docFor(cancelled), i4: docFor(unnumbered),
  // what the editor reads back after its first save (the saveInvoiceDraft mock returns this id)
  'i-new': docFor({ ...draft, id: 'i-new' }),
}

beforeEach(() => {
  list.mockReset(); fetchDoc.mockReset(); saveDraft.mockReset(); issue.mockReset(); cancel.mockReset()
  del.mockReset(); link.mockReset(); shipments.mockReset(); mastersLoad.mockReset()
  printInvoice.mockReset(); printProforma.mockReset(); printPacking.mockReset()
  list.mockResolvedValue(ROWS)
  shipments.mockResolvedValue(SHIPMENTS)
  mastersLoad.mockResolvedValue(NO_MASTERS)
  fetchDoc.mockImplementation(async id => DOCS[id])
  saveDraft.mockResolvedValue('i-new')
  issue.mockResolvedValue(undefined)
  cancel.mockResolvedValue(undefined)
  del.mockResolvedValue(undefined)
  link.mockResolvedValue(undefined)
  setViewport(1280)
})
afterEach(() => {
  // Unmount first, while the matchMedia stub still answers; restoreAllMocks wipes it.
  cleanup()
  vi.restoreAllMocks()
  resetViewport()
})

async function openList() {
  const user = userEvent.setup()
  render(<Invoices companyProfile={profile} companyId="c1" />)
  await screen.findByText('EXP/26-27/014')
  return user
}

/** The table row that holds a number ("unnumbered" for a draft without one). */
const rowOf = (number: string) => {
  const row = screen.getByText(number).closest('tr')
  if (!row) throw new Error(`no table row holds ${number}`)
  return row
}

/** Message banners only: the numbering note (list) and the CBIC rate note (editor) are status banners too, so they are left out. */
function bannerTexts(): string[] {
  return screen.queryAllByRole('status').concat(screen.queryAllByRole('alert'))
    .map(el => el.textContent ?? '').filter(t => t.trim() !== NOTE && t.trim() !== CBIC)
}

/** A promise the test settles itself, to hold a write in flight. */
function deferred() {
  let resolve!: () => void
  let reject!: (e: unknown) => void
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('Invoices page frame', () => {
  it('without a company: one h1, the subtitle, the sign-in note, no action, nothing loaded', () => {
    render(<Invoices companyProfile={profile} companyId={null} />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(PAGE_TITLES.invoices)
    expect(screen.queryByRole('heading', { level: 2, name: 'Invoices' })).not.toBeInTheDocument()
    expect(screen.getByText(SUBTITLE)).toBeInTheDocument()
    expect(screen.getByText('Sign in to create invoices.').closest('[role="status"]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'New invoice' })).not.toBeInTheDocument()
    expect(list).not.toHaveBeenCalled()
  })

  it('with a company: one h1 "Invoices", the subtitle (at most 90 characters), the numbering note verbatim in a status banner, no h2', async () => {
    await openList()
    expect(list).toHaveBeenCalledWith('c1')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(PAGE_TITLES.invoices)
    expect(screen.queryByRole('heading', { level: 2, name: 'Invoices' })).not.toBeInTheDocument()
    expect(SUBTITLE.length).toBeLessThanOrEqual(90)
    expect(screen.getByText(SUBTITLE)).toBeInTheDocument()
    expect(screen.getByText(NOTE).closest('[role="status"]')).not.toBeNull()
  })

  it('has one primary button on the page: the header New invoice', async () => {
    await openList()
    const primaries = Array.from(document.querySelectorAll('button[data-variant="primary"]'))
    expect(primaries).toHaveLength(1)
    expect(primaries[0]).toHaveTextContent('New invoice')
  })

  it('prints no ISO date anywhere on the loaded list (rows and shipment options)', async () => {
    await openList()
    expect(isoDatesIn(pageText())).toEqual([])
  })
})

describe('Invoices loading, failure and empty states', () => {
  it('while the invoices load: StateLoading, never "No invoices yet"', () => {
    list.mockReturnValue(new Promise(() => {}))
    render(<Invoices companyProfile={profile} companyId="c1" />)
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(screen.queryByText('No invoices yet')).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('a failed load shows only the header, the raw error and Retry loading: no empty state, no table, no action', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    list.mockRejectedValue(new Error('permission denied'))
    render(<Invoices companyProfile={profile} companyId="c1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('permission denied')
    expect(button('Retry loading')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(PAGE_TITLES.invoices)
    expect(screen.queryByText('No invoices yet')).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New invoice' })).not.toBeInTheDocument()
    expect(log).toHaveBeenCalledWith('Invoices load failed', expect.any(Error))
  })

  it('Retry loading reads again and shows the rows with no error left', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    list.mockRejectedValueOnce(new Error('permission denied'))
    const user = userEvent.setup()
    render(<Invoices companyProfile={profile} companyId="c1" />)
    await screen.findByRole('alert')
    await user.click(button('Retry loading'))
    expect(await screen.findByText('EXP/26-27/014')).toBeInTheDocument()
    expect(list).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('an empty list shows the empty state with a secondary New invoice, and still one primary on the page', async () => {
    list.mockResolvedValue([])
    render(<Invoices companyProfile={profile} companyId="c1" />)
    expect(await screen.findByRole('heading', { name: 'No invoices yet' })).toBeInTheDocument()
    expect(screen.getByText('Create a commercial or proforma invoice with a matching packing list, then link it to a shipment.')).toBeInTheDocument()
    const adds = screen.getAllByRole('button', { name: 'New invoice' })
    expect(adds.map(a => a.getAttribute('data-variant')).sort()).toEqual(['primary', 'secondary'])
    expect(document.querySelectorAll('button[data-variant="primary"]')).toHaveLength(1)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText(NOTE)).toBeInTheDocument()
  })

  it('the empty state New invoice opens the editor like the header one', async () => {
    list.mockResolvedValue([])
    const user = userEvent.setup()
    render(<Invoices companyProfile={profile} companyId="c1" />)
    await screen.findByRole('heading', { name: 'No invoices yet' })
    const secondary = screen.getAllByRole('button', { name: 'New invoice' }).find(b => b.getAttribute('data-variant') === 'secondary')!
    await user.click(secondary)
    expect(await screen.findByRole('heading', { name: 'New draft - Commercial invoice' })).toBeInTheDocument()
  })
})

describe('Invoices ledger', () => {
  it('has the seven columns in order', async () => {
    await openList()
    expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual([
      'Number', 'Type', 'Date', 'Buyer', 'Status', 'Shipment', 'Actions',
    ])
  })

  // Seen live at 1280/1440px: with overflow-wrap anywhere and no floor, the pinned actions squeezed
  // the Buyer column to 65px and the name broke every few letters. The column keeps 160px and the
  // name breaks between words; the table scrolls inside its wrap instead.
  it('keeps the Buyer column at least 160px wide and breaks the name between words', async () => {
    await openList()
    const header = screen.getAllByRole('columnheader').find(h => h.textContent === 'Buyer')!
    expect(header).toHaveStyle({ minWidth: '160px' })
    const name = within(rowOf('EXP/26-27/014')).getByText('Acme')
    expect(name.style.overflowWrap).toBe('break-word')
  })

  it('lists every invoice with its number, GSTIN, type, date as 2 Nov 2026, buyer and a status Badge', async () => {
    await openList()
    const badge = (row: ReturnType<typeof within>, word: string) => row.getByText(word).closest('.ds-badge')

    const first = within(rowOf('EXP/26-27/014'))
    expect(first.getByText(GSTIN)).toBeInTheDocument()
    expect(first.getByText('Commercial')).toBeInTheDocument()
    expect(first.getByText('2 Nov 2026')).toBeInTheDocument()
    expect(first.getByText('Acme')).toBeInTheDocument()
    expect(badge(first, 'Draft')).toHaveAttribute('data-variant', 'warning')

    const second = within(rowOf('EXP/26-27/010'))
    expect(second.getByText('Proforma')).toBeInTheDocument()
    expect(second.getByText('20 Oct 2026')).toBeInTheDocument()
    expect(second.getByText('Globex')).toBeInTheDocument()
    expect(badge(second, 'Issued')).toHaveAttribute('data-variant', 'success')

    const third = within(rowOf('EXP/26-27/009'))
    expect(third.getByText('Initech')).toBeInTheDocument()
    expect(badge(third, 'Cancelled')).toHaveAttribute('data-variant', 'neutral')
  })

  it('prints an unnumbered invoice as plain muted "unnumbered" (not italic) and a missing date or buyer as "—"', async () => {
    await openList()
    const row = rowOf('unnumbered')
    const text = within(row).getByText('unnumbered')
    expect(text.tagName).not.toBe('EM')
    expect(row.querySelector('em')).toBeNull()
    expect(text.style.fontStyle).not.toBe('italic')
    expect(text).not.toHaveClass('ds-id')
    expect(within(row).getByText('Draft').closest('.ds-badge')).toHaveAttribute('data-variant', 'warning')
    expect(within(row).getAllByText('—')).toHaveLength(2) // no date, no buyer
  })

  it('prints the number as a .ds-id span at most 160px wide with the full number in its title', async () => {
    await openList()
    const number = screen.getByText('EXP/26-27/014')
    expect(number).toHaveClass('ds-id')
    expect(number.style.maxWidth).toBe('160px')
    expect(number).toHaveAttribute('title', 'EXP/26-27/014')
  })

  it('never slices a long number: the text is whole and the title holds it', async () => {
    const long = 'EXP/2026-27/EXPORT/INVOICE/0000000000014'
    list.mockResolvedValue([{ ...draft, invoiceNumber: long }])
    render(<Invoices companyProfile={profile} companyId="c1" />)
    const number = await screen.findByText(long)
    expect(number.textContent).toBe(long)
    expect(number).toHaveAttribute('title', long)
  })

  it('tells two invoices with the same number apart by the exporter GSTIN under the number', async () => {
    const other = '29AAACX0000X1Z3'
    list.mockResolvedValue([draft, { ...draft, id: 'i9', exporterGstin: other }])
    render(<Invoices companyProfile={profile} companyId="c1" />)
    const numbers = await screen.findAllByText('EXP/26-27/014')
    expect(numbers).toHaveLength(2)
    expect(within(numbers[0].closest('td')!).getByText(GSTIN)).toBeInTheDocument()
    expect(within(numbers[1].closest('td')!).getByText(other)).toBeInTheDocument()
  })

  it('keeps the order the list returns and prints no count sentence', async () => {
    await openList()
    const firstCells = Array.from(document.querySelectorAll('tbody tr')).map(tr => tr.querySelector('td')!.textContent ?? '')
    const expected = ['EXP/26-27/014', 'EXP/26-27/010', 'EXP/26-27/009', 'unnumbered']
    expect(firstCells).toHaveLength(4)
    firstCells.forEach((cell, n) => expect(cell.startsWith(expected[n])).toBe(true))
    expect(screen.queryByText(/\d+ invoices?\b/i)).not.toBeInTheDocument()
  })

  it('uses the same row for a single invoice, with no count sentence', async () => {
    list.mockResolvedValue([draft])
    render(<Invoices companyProfile={profile} companyId="c1" />)
    await screen.findByText('EXP/26-27/014')
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(screen.queryByText(/\d+ invoices?\b/i)).not.toBeInTheDocument()
  })
})

describe('Invoices row actions', () => {
  const labels = (row: HTMLElement) => within(row).getAllByRole('button').map(b => b.getAttribute('aria-label'))
  const visible = (row: HTMLElement) => within(row).getAllByRole('button').map(b => b.textContent)

  it('offers each action by status with a name that carries the invoice', async () => {
    await openList()
    expect(labels(rowOf('EXP/26-27/014'))).toEqual([
      'Edit draft EXP/26-27/014', 'Print invoice EXP/26-27/014', 'Print packing list EXP/26-27/014', 'Delete draft EXP/26-27/014',
    ])
    expect(visible(rowOf('EXP/26-27/014'))).toEqual(['Edit', 'Print invoice', 'Print packing list', 'Delete draft'])
    expect(labels(rowOf('EXP/26-27/010'))).toEqual([
      'Print proforma EXP/26-27/010', 'Print packing list EXP/26-27/010', 'Cancel invoice EXP/26-27/010',
    ])
    expect(visible(rowOf('EXP/26-27/010'))).toEqual(['Print proforma', 'Print packing list', 'Cancel invoice'])
    expect(labels(rowOf('EXP/26-27/009'))).toEqual(['Print invoice EXP/26-27/009', 'Print packing list EXP/26-27/009'])
    expect(labels(rowOf('unnumbered'))).toEqual([
      'Edit this unnumbered draft', 'Print invoice for this unnumbered draft', 'Print packing list for this unnumbered draft', 'Delete this unnumbered draft',
    ])
  })

  it('never says "without a number" in a row action label', async () => {
    await openList()
    for (const number of ['EXP/26-27/014', 'EXP/26-27/010', 'EXP/26-27/009', 'unnumbered']) {
      for (const label of labels(rowOf(number))) expect(label).not.toMatch(/without a number/)
    }
  })

  it('makes every row action a ghost size sm button', async () => {
    await openList()
    for (const number of ['EXP/26-27/014', 'EXP/26-27/010', 'EXP/26-27/009', 'unnumbered']) {
      for (const b of within(rowOf(number)).getAllByRole('button')) {
        expect(b).toHaveAttribute('data-variant', 'ghost')
        expect(b).toHaveAttribute('data-size', 'sm')
      }
    }
  })

  it('prints a commercial invoice: fetches the saved document first, then prints it', async () => {
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Print invoice EXP/26-27/014' }))
    await waitFor(() => expect(printInvoice).toHaveBeenCalledTimes(1))
    expect(fetchDoc).toHaveBeenCalledWith('i1')
    expect(printInvoice).toHaveBeenCalledWith(DOCS.i1)
    expect(fetchDoc.mock.invocationCallOrder[0]).toBeLessThan(printInvoice.mock.invocationCallOrder[0])
    expect(printProforma).not.toHaveBeenCalled()
    expect(printPacking).not.toHaveBeenCalled()
  })

  it('prints a proforma with the proforma printer and a packing list with the packing printer', async () => {
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/010')).getByRole('button', { name: 'Print proforma EXP/26-27/010' }))
    await waitFor(() => expect(printProforma).toHaveBeenCalledTimes(1))
    expect(fetchDoc).toHaveBeenCalledWith('i2')
    expect(printProforma).toHaveBeenCalledWith(DOCS.i2)
    expect(printInvoice).not.toHaveBeenCalled()

    await user.click(within(rowOf('EXP/26-27/010')).getByRole('button', { name: 'Print packing list EXP/26-27/010' }))
    await waitFor(() => expect(printPacking).toHaveBeenCalledTimes(1))
    expect(fetchDoc).toHaveBeenLastCalledWith('i2')
    expect(printPacking).toHaveBeenCalledWith(DOCS.i2)
  })

  it('shows a failed print as the raw error text and logs it with the screen label', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    printInvoice.mockImplementation(() => { throw new Error('Your browser blocked the print window.') })
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Print invoice EXP/26-27/014' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your browser blocked the print window.')
    expect(log).toHaveBeenCalledWith('[Invoices] action failed', expect.any(Error))
  })

  it('opens Edit on a draft through fetchInvoiceDocument', async () => {
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Edit draft EXP/26-27/014' }))
    expect(await screen.findByRole('heading', { name: 'Edit draft - Commercial invoice' })).toBeInTheDocument()
    expect(fetchDoc).toHaveBeenCalledWith('i1')
  })

  it('disables every row control while an action runs', async () => {
    const hold = deferred()
    link.mockReturnValue(hold.promise)
    const user = await openList()
    await user.selectOptions(within(rowOf('EXP/26-27/014')).getByLabelText('Shipment for EXP/26-27/014'), 's1')
    await waitFor(() => expect(link).toHaveBeenCalledTimes(1))

    for (const number of ['EXP/26-27/014', 'EXP/26-27/010', 'EXP/26-27/009', 'unnumbered']) {
      const row = within(rowOf(number))
      for (const control of [...row.getAllByRole('button'), ...row.getAllByRole('combobox')]) expect(control).toBeDisabled()
    }
    hold.resolve()
    expect(await screen.findByText('Linked to shipment')).toBeInTheDocument()
    await waitFor(() => expect(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Edit draft EXP/26-27/014' })).toBeEnabled())
  })
})

describe('Invoices shipment select', () => {
  it('is a bare ds-control select named for the invoice, at most 220px wide, with formatted shipment dates', async () => {
    await openList()
    const select = within(rowOf('EXP/26-27/014')).getByLabelText('Shipment for EXP/26-27/014')
    expect(select.tagName).toBe('SELECT')
    expect(select).toHaveClass('ds-control')
    expect((select as HTMLSelectElement).style.maxWidth).toBe('220px')
    expect(within(select).getAllByRole('option').map(o => o.textContent)).toEqual(['No shipment', 'Shipment to Hamburg · 30 Oct 2026'])
    expect(within(rowOf('unnumbered')).getByLabelText('Shipment for unnumbered invoice')).toBeInTheDocument()
  })

  it('links an invoice to a shipment and shows "Linked to shipment"', async () => {
    const user = await openList()
    await user.selectOptions(within(rowOf('EXP/26-27/014')).getByLabelText('Shipment for EXP/26-27/014'), 's1')
    expect(await screen.findByText('Linked to shipment')).toBeInTheDocument()
    expect(link).toHaveBeenCalledTimes(1)
    expect(link).toHaveBeenCalledWith('i1', 's1')
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('unlinks with "No shipment" (null) and shows "Unlinked from shipment"', async () => {
    const user = await openList()
    const select = within(rowOf('EXP/26-27/010')).getByLabelText('Shipment for EXP/26-27/010')
    expect(select).toHaveValue('s1')
    await user.selectOptions(select, '')
    expect(await screen.findByText('Unlinked from shipment')).toBeInTheDocument()
    expect(link).toHaveBeenCalledTimes(1)
    expect(link).toHaveBeenCalledWith('i2', null)
  })

  it('shows a rejected link as the raw error in the page banner and the select still shows the saved shipment', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    link.mockRejectedValue(new Error('shipment not found'))
    const user = await openList()
    const select = within(rowOf('EXP/26-27/014')).getByLabelText('Shipment for EXP/26-27/014')
    await user.selectOptions(select, 's1')
    expect(await screen.findByRole('alert')).toHaveTextContent('shipment not found')
    expect(select).toHaveValue('')
    expect(list).toHaveBeenCalledTimes(1)
  })
})

describe('Invoices delete-draft dialog', () => {
  const openDialog = async (user: ReturnType<typeof userEvent.setup>, number = 'EXP/26-27/014') => {
    const name = number === 'unnumbered' ? 'Delete this unnumbered draft' : `Delete draft ${number}`
    await user.click(within(rowOf(number)).getByRole('button', { name }))
    return screen.getByRole('dialog', { name: 'Delete this draft?' })
  }

  it('opens a ds dialog naming the draft, Keep focused first, and never calls the native confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    const user = await openList()
    const dialog = await openDialog(user)
    expect(dialog).toHaveTextContent("This removes draft EXP/26-27/014. It can't be undone.")
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Keep draft' })).toHaveFocus())
    expect(within(dialog).getByRole('button', { name: 'Delete draft' })).toHaveAttribute('data-variant', 'danger')
    expect(confirm).not.toHaveBeenCalled()
    expect(del).not.toHaveBeenCalled()
  })

  it('names an unnumbered draft "this unnumbered draft"', async () => {
    const user = await openList()
    const dialog = await openDialog(user, 'unnumbered')
    expect(dialog).toHaveTextContent("This removes this unnumbered draft. It can't be undone.")
    expect(dialog.textContent).not.toMatch(/without a number/)
  })

  it('Keep and Escape write nothing and close the dialog', async () => {
    const user = await openList()
    await openDialog(user)
    await user.click(screen.getByRole('button', { name: 'Keep draft' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await openDialog(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(del).not.toHaveBeenCalled()
    expect(list).toHaveBeenCalledTimes(1)
    expect(bannerTexts()).toEqual([])
  })

  it('deletes the named draft, closes, the row disappears and no message is shown', async () => {
    list.mockReset()
    list.mockResolvedValueOnce(ROWS).mockResolvedValueOnce(ROWS.filter(r => r.id !== 'i1'))
    const user = await openList()
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Delete draft' }))
    await waitFor(() => expect(screen.queryByText('EXP/26-27/014')).not.toBeInTheDocument())
    expect(del).toHaveBeenCalledTimes(1)
    expect(del).toHaveBeenCalledWith('i1')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(list).toHaveBeenCalledTimes(2)
    expect(bannerTexts()).toEqual([])
  })

  it('while the delete runs the confirm shows loading and Keep and Escape do nothing', async () => {
    const hold = deferred()
    del.mockReturnValue(hold.promise)
    const user = await openList()
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Delete draft' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Delete draft' })).toHaveAttribute('aria-busy', 'true'))
    await user.click(within(dialog).getByRole('button', { name: 'Keep draft' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Delete this draft?' })).toBeInTheDocument()
    hold.resolve()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(del).toHaveBeenCalledTimes(1)
  })

  it('a rejected delete closes the dialog, keeps the row and shows the raw error in the page banner', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    del.mockRejectedValue(new Error('draft already issued'))
    const user = await openList()
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Delete draft' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('draft already issued')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('EXP/26-27/014')).toBeInTheDocument()
  })
})

describe('Invoices cancel-invoice dialog', () => {
  const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(within(rowOf('EXP/26-27/010')).getByRole('button', { name: 'Cancel invoice EXP/26-27/010' }))
    return screen.getByRole('dialog', { name: 'Cancel this invoice?' })
  }

  it('opens a ds dialog naming the invoice with a reason field, Keep focused first, and never calls the native prompt', async () => {
    const prompt = vi.spyOn(window, 'prompt')
    const user = await openList()
    const dialog = await openDialog(user)
    expect(dialog).toHaveTextContent('This cancels invoice EXP/26-27/010. The number stays reserved and cannot be reused.')
    expect(within(dialog).getByLabelText('Reason for cancelling')).toBeInTheDocument()
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Keep invoice' })).toHaveFocus())
    expect(within(dialog).getByRole('button', { name: 'Cancel invoice' })).toHaveAttribute('data-variant', 'danger')
    expect(prompt).not.toHaveBeenCalled()
    expect(cancel).not.toHaveBeenCalled()
  })

  it('keeps Cancel invoice disabled while the reason is empty or only spaces', async () => {
    const user = await openList()
    const dialog = await openDialog(user)
    const confirm = within(dialog).getByRole('button', { name: 'Cancel invoice' })
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByLabelText('Reason for cancelling'), '   ')
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByLabelText('Reason for cancelling'), 'x')
    expect(confirm).toBeEnabled()
    expect(cancel).not.toHaveBeenCalled()
  })

  it('Keep and Escape write nothing', async () => {
    const user = await openList()
    await openDialog(user)
    await user.click(screen.getByRole('button', { name: 'Keep invoice' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await openDialog(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(cancel).not.toHaveBeenCalled()
    expect(list).toHaveBeenCalledTimes(1)
    expect(bannerTexts()).toEqual([])
  })

  it('cancels the named invoice with the reason exactly as typed (not trimmed) and shows "Invoice cancelled"', async () => {
    const user = await openList()
    const dialog = await openDialog(user)
    await user.type(within(dialog).getByLabelText('Reason for cancelling'), ' damaged goods ')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel invoice' }))
    expect(await screen.findByText('Invoice cancelled')).toBeInTheDocument()
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledWith('i2', ' damaged goods ')
    expect(list).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a rejected cancel closes the dialog and shows the raw error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    cancel.mockRejectedValue(new Error('invoice already cancelled'))
    const user = await openList()
    const dialog = await openDialog(user)
    await user.type(within(dialog).getByLabelText('Reason for cancelling'), 'damaged goods')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel invoice' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('invoice already cancelled')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('never calls a native prompt or confirm from the list', async () => {
    const prompt = vi.spyOn(window, 'prompt')
    const confirm = vi.spyOn(window, 'confirm')
    const user = await openList()
    const dialog = await openDialog(user)
    await user.type(within(dialog).getByLabelText('Reason for cancelling'), 'damaged goods')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel invoice' }))
    await screen.findByText('Invoice cancelled')
    expect(prompt).not.toHaveBeenCalled()
    expect(confirm).not.toHaveBeenCalled()
  })
})

describe('Invoices on a phone', () => {
  it('shows one card per invoice instead of a table: number, Badge, Type, Date, Buyer, GSTIN, Shipment and the actions', async () => {
    setViewport(390)
    await openList()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const cards = within(screen.getByRole('list', { name: 'Invoices' })).getAllByRole('listitem')
    expect(cards).toHaveLength(4)

    const first = within(cards[0])
    expect(first.getByText('EXP/26-27/014')).toHaveClass('ds-id')
    expect(first.getByText('Draft').closest('.ds-badge')).toHaveAttribute('data-variant', 'warning')
    expect(Array.from(cards[0].querySelectorAll('dt')).map(t => t.textContent)).toEqual(['Type', 'Date', 'Buyer', 'GSTIN', 'Shipment'])
    expect(first.getByText('Commercial')).toBeInTheDocument()
    expect(first.getByText('2 Nov 2026')).toBeInTheDocument()
    expect(first.getByText('Acme')).toBeInTheDocument()
    expect(first.getByText(GSTIN)).toBeInTheDocument()
    const select = first.getByLabelText('Shipment for EXP/26-27/014') as HTMLSelectElement
    expect(select.style.width).toBe('100%')
    expect(first.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual([
      'Edit draft EXP/26-27/014', 'Print invoice EXP/26-27/014', 'Print packing list EXP/26-27/014', 'Delete draft EXP/26-27/014',
    ])

    const issued = within(cards[1])
    expect(issued.getByText('Issued').closest('.ds-badge')).toHaveAttribute('data-variant', 'success')
    expect(issued.getByRole('button', { name: 'Cancel invoice EXP/26-27/010' })).toBeInTheDocument()

    const bare = within(cards[3])
    expect(bare.getByText('unnumbered')).toBeInTheDocument()
    expect(bare.getAllByText('—')).toHaveLength(3) // no date, no buyer, no GSTIN
    expect(bare.getByLabelText('Shipment for unnumbered invoice')).toBeInTheDocument()
  })

  it('prints no ISO date on the phone cards', async () => {
    setViewport(390)
    await openList()
    expect(isoDatesIn(pageText())).toEqual([])
  })
})

// ── Editor ───────────────────────────────────────────────────────────────────

const MASTERS: MasterData = {
  buyers: [{
    id: 'b1', name: 'Acme GmbH', address: '1 Harbour Road', country: 'DE', taxId: 'DE123456789',
    paymentTerms: '30 days', currency: 'EUR', incoterm: null,
  }],
  products: [{ id: 'p1', description: 'Cotton yarn', hsCode: '520512', uom: 'KGS', unitPrice: 2.5 }],
  banks: [
    { id: 'k1', bankName: 'State Bank', branch: 'Fort', accountNumber: '111222333', ifsc: 'SBIN0001234', swift: 'SBININBB', adCode: null, isDefault: true },
    { id: 'k2', bankName: 'HDFC Bank', branch: null, accountNumber: '444555666', ifsc: null, swift: null, adCode: null, isDefault: false },
  ],
  signatories: [{ id: 'sg1', name: 'R Shah', designation: 'Director', isDefault: true }],
}

const NEW_TITLE = 'New draft - Commercial invoice'
const EDIT_TITLE = 'Edit draft - Commercial invoice'

/** Open the list, wait for Masters to land (the defaults are read when the button is pressed), start a new draft. */
async function openNewDraft(masters: MasterData = MASTERS) {
  mastersLoad.mockResolvedValue(masters)
  const user = await openList()
  await act(async () => { await Promise.resolve() })
  await user.click(screen.getByRole('button', { name: 'New invoice' }))
  await screen.findByRole('heading', { name: NEW_TITLE })
  return user
}

/** Open the draft row's editor through Edit. */
async function openEditDraft() {
  mastersLoad.mockResolvedValue(MASTERS)
  const user = await openList()
  await act(async () => { await Promise.resolve() })
  await user.click(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Edit draft EXP/26-27/014' }))
  await screen.findByRole('heading', { name: EDIT_TITLE })
  return user
}

const field = (label: string) => screen.getByLabelText(label)
const button = (name: string) => screen.getByRole('button', { name })
const FORMAT_ERROR = 'Enter a date as dd/mm/yyyy.'

/** Replace a DateInput's text with what the user types (dd/mm/yyyy). */
async function typeDate(user: ReturnType<typeof userEvent.setup>, label: string, text: string) {
  await user.clear(field(label))
  if (text) await user.type(field(label), text)
}

const HEADER_LABELS = [
  'Document', 'Invoice number (your own series)', 'Invoice date', 'IRN (if e-invoiced)',
  'Name', 'IEC', 'GSTIN', 'Address', 'State code',
  'Bank', 'Branch', 'Account number', 'IFSC', 'SWIFT / BIC', 'AD code',
  'Buyer name', 'Buyer address', 'Buyer country', 'Tax ID / EORI / VAT',
  'Consignee name (blank = same as buyer)', 'Consignee address', 'Consignee country',
  'Incoterm', 'Incoterm place', 'Port of loading', 'Port of discharge', 'Final destination', 'Country of origin',
  'Payment terms', 'Currency', 'INR per 1 USD', 'Rate date',
  'Name (printed under the signature)', 'Designation',
]

describe('Invoices editor', () => {
  // 06:00 UTC is the same calendar day in UTC and in IST. Only Date is faked, so user-event
  // and the async finds keep real timers.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-17T06:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })

  describe('frame and fields', () => {
    it('keeps the page header (one h1, the subtitle) with Back to list as its only action, not New invoice', async () => {
      await openNewDraft()
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(PAGE_TITLES.invoices)
      expect(screen.getByText(SUBTITLE)).toBeInTheDocument()
      const back = button('Back to list')
      expect(back).toHaveAttribute('data-variant', 'ghost')
      expect(back.closest('header')).not.toBeNull()
      expect(screen.queryByRole('button', { name: 'New invoice' })).not.toBeInTheDocument()
    })

    it('opens one panel under a level-2 heading with a spaced hyphen, focused, no em dash', async () => {
      await openNewDraft()
      const h2 = screen.getByRole('heading', { level: 2, name: NEW_TITLE })
      expect(h2).toHaveFocus()
      expect(h2).toHaveAttribute('tabindex', '-1')
      expect(h2.textContent).not.toContain('—')
      const panel = h2.closest('section')
      expect(panel).not.toBeNull()
      expect(panel).toHaveAttribute('aria-labelledby', h2.id)
      expect(document.querySelector('.ds-form-panel')).toBeNull()
    })

    it('names the document in the heading: Proforma invoice after switching Document', async () => {
      const user = await openNewDraft()
      await user.selectOptions(field('Document'), 'proforma')
      expect(screen.getByRole('heading', { level: 2, name: 'New draft - Proforma invoice' })).toBeInTheDocument()
    })

    it('shows the field groups as level-3 sentence-case titles in today\'s order (Freight and insurance only for CFR, CPT, CIF, CIP)', async () => {
      await openNewDraft()
      expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual([
        'Exporter (copied onto this invoice)', 'Bank for payment', 'Buyer and consignee', 'Shipment and terms',
        'Currency and exchange rate', 'Authorised signatory', 'Lines',
      ])
      for (const h3 of screen.getAllByRole('heading', { level: 3 })) {
        expect(h3.style.textTransform).toBe('')
        expect(h3.style.letterSpacing).toBe('')
      }
    })

    it('keeps every header field, each found by its label and each a ds control', async () => {
      await openNewDraft()
      for (const label of HEADER_LABELS) {
        const control = field(label)
        expect(control, label).toHaveClass('ds-control')
      }
    })

    it('puts the number-style fields in the ds-num class (INR per 1, Freight, Insurance)', async () => {
      const user = await openNewDraft()
      expect(field('INR per 1 USD')).toHaveClass('ds-num')
      await user.selectOptions(field('Incoterm'), 'CIF')
      expect(field('Freight (USD)')).toHaveClass('ds-num')
      expect(field('Insurance (USD)')).toHaveClass('ds-num')
      expect(field('Freight (USD)')).toHaveAttribute('inputmode', 'decimal')
    })

    it('keeps the invoice number limited to 16 characters with its placeholder, never filled by the app', async () => {
      await openNewDraft()
      const number = field('Invoice number (your own series)')
      expect(number).toHaveAttribute('maxlength', '16')
      expect(number).toHaveAttribute('placeholder', 'e.g. EXP/26-27/014')
      expect(number).toHaveValue('')
    })

    it('lays the header fields in a fluid grid on desktop and one column at 640px and under, panel padding 24px / 16px', async () => {
      await openNewDraft()
      const panel = () => screen.getByRole('heading', { level: 2, name: NEW_TITLE }).closest('section') as HTMLElement
      expect(panel().style.padding).toBe('24px')
      const grid = () => field('IEC').parentElement!.parentElement as HTMLElement
      expect(grid()).toHaveAttribute('data-columns', 'fluid')
      cleanup()
      setViewport(390)
      await openNewDraft()
      expect(panel().style.padding).toBe('16px')
      expect(grid()).toHaveAttribute('data-columns', '1')
    })
  })

  describe('new draft and defaults', () => {
    it('opens a new commercial draft prefilled from the company profile and the default bank and signatory', async () => {
      await openNewDraft()
      expect(field('Invoice date')).toHaveValue('17/11/2026')
      expect(field('Invoice number (your own series)')).toHaveValue('')
      expect(field('Name')).toHaveValue('Exports Ltd')
      expect(field('GSTIN')).toHaveValue(GSTIN)
      expect(field('IEC')).toHaveValue('ABCDE12345')
      expect(field('Address')).toHaveValue('12 Dock Road\nMumbai, Maharashtra\n400001')
      expect(field('State code')).toHaveValue('27')
      expect(field('Port of loading')).toHaveValue('Nhava Sheva')
      expect(field('Incoterm')).toHaveValue('FOB')
      expect(field('Currency')).toHaveValue('USD')
      expect(field('Country of origin')).toHaveValue('India')
      // applyDefaults: the default bank and signatory, not the other bank
      expect(field('Bank')).toHaveValue('State Bank')
      expect(field('Branch')).toHaveValue('Fort')
      expect(field('Account number')).toHaveValue('111222333')
      expect(field('IFSC')).toHaveValue('SBIN0001234')
      expect(field('SWIFT / BIC')).toHaveValue('SBININBB')
      expect(field('Name (printed under the signature)')).toHaveValue('R Shah')
      expect(field('Designation')).toHaveValue('Director')
      // one blank line
      expect(field('Line 1 description')).toHaveValue('')
      expect(screen.queryByLabelText('Line 2 description')).not.toBeInTheDocument()
    })

    it('opens a new draft with blank bank and signatory when Masters has none', async () => {
      await openNewDraft({ buyers: [], products: [], banks: [], signatories: [] })
      expect(field('Bank')).toHaveValue('')
      expect(field('Name (printed under the signature)')).toHaveValue('')
      for (const label of ['Fill bank', 'Fill buyer', 'Fill consignee', 'Fill signatory', 'Fill from product']) {
        expect(screen.queryByLabelText(label)).not.toBeInTheDocument()
      }
    })

    it('without Masters or shipments (both fail to load) the pickers are absent, there is no banner and the form still saves', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      mastersLoad.mockRejectedValue(new Error('masters down'))
      shipments.mockRejectedValue(new Error('shipments down'))
      const user = await openList()
      await act(async () => { await Promise.resolve() })
      await user.click(button('New invoice'))
      await screen.findByRole('heading', { name: NEW_TITLE })
      for (const label of ['Fill bank', 'Fill buyer', 'Fill consignee', 'Fill signatory', 'Fill from product']) {
        expect(screen.queryByLabelText(label)).not.toBeInTheDocument()
      }
      expect(bannerTexts()).toEqual([])
      await user.type(field('Invoice number (your own series)'), 'EXP/26-27/021')
      await user.click(button('Save draft'))
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      expect(saveDraft).toHaveBeenCalledTimes(1)
    })

    it('discards unsaved edits on Back to list: a new draft starts blank again', async () => {
      const user = await openNewDraft()
      await user.type(field('Invoice number (your own series)'), 'EXP/26-27/099')
      await user.click(button('Back to list'))
      await user.click(button('New invoice'))
      await screen.findByRole('heading', { name: NEW_TITLE })
      expect(field('Invoice number (your own series)')).toHaveValue('')
      expect(saveDraft).not.toHaveBeenCalled()
    })
  })

  describe('save, preview and dates', () => {
    it('saves a draft: exact arguments, "Draft saved", the list loaded again, the draft now has an id', async () => {
      const user = await openNewDraft()
      await user.type(field('Invoice number (your own series)'), 'EXP/26-27/020')
      await user.type(field('Line 1 description'), 'Cotton yarn')
      await user.click(button('Save draft'))

      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      expect(saveDraft).toHaveBeenCalledTimes(1)
      const [companyId, id, header, lines, gstin] = saveDraft.mock.calls[0]
      expect(companyId).toBe('c1')
      expect(id).toBeNull()
      expect(header).toMatchObject({
        kind: 'commercial', invoiceNumber: 'EXP/26-27/020', invoiceDate: '2026-11-17', fxRateDate: '',
        exporterName: 'Exports Ltd', exporterGstin: GSTIN, exporterIec: 'ABCDE12345', exporterStateCode: '27',
        exporterAddress: '12 Dock Road\nMumbai, Maharashtra\n400001',
        exporterBankName: 'State Bank', exporterBankAccount: '111222333',
        signatoryName: 'R Shah', signatoryDesignation: 'Director',
        incoterm: 'FOB', portOfLoading: 'Nhava Sheva', originCountry: 'India', currency: 'USD',
      })
      expect(lines).toHaveLength(1)
      expect(lines[0]).toMatchObject({ description: 'Cotton yarn' })
      expect(gstin).toBe(GSTIN)
      expect(list).toHaveBeenCalledTimes(2)
      // the editor stays open on the saved draft; a second save updates that id
      expect(screen.getByRole('heading', { name: EDIT_TITLE })).toBeInTheDocument()
      await user.click(button('Save draft'))
      await waitFor(() => expect(saveDraft).toHaveBeenCalledTimes(2))
      expect(saveDraft.mock.calls[1][1]).toBe('i-new')
    })

    it('a double click on Save draft saves once', async () => {
      const gate = deferred()
      saveDraft.mockImplementation(async () => { await gate.promise; return 'i-new' })
      const user = await openNewDraft()
      await user.dblClick(button('Save draft'))
      gate.resolve()
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      expect(saveDraft).toHaveBeenCalledTimes(1)
    })

    it('shows a rejected save as the raw error and keeps every typed value', async () => {
      saveDraft.mockRejectedValue(new Error('Exporter GSTIN does not match'))
      const user = await openNewDraft()
      await user.type(field('Invoice number (your own series)'), 'EXP/26-27/020')
      await user.type(field('Line 1 description'), 'Cotton yarn')
      await user.click(button('Save draft'))

      expect(await screen.findByRole('alert')).toHaveTextContent('Exporter GSTIN does not match')
      expect(screen.getByRole('heading', { name: NEW_TITLE })).toBeInTheDocument()
      expect(field('Invoice number (your own series)')).toHaveValue('EXP/26-27/020')
      expect(field('Line 1 description')).toHaveValue('Cotton yarn')
      expect(list).toHaveBeenCalledTimes(1)
    })

    it('"Save & preview invoice" saves, fetches the saved document, then prints it', async () => {
      const user = await openNewDraft()
      await user.type(field('Line 1 description'), 'Cotton yarn')
      await user.click(button('Save & preview invoice'))

      await waitFor(() => expect(printInvoice).toHaveBeenCalledTimes(1))
      expect(saveDraft).toHaveBeenCalledTimes(1)
      expect(fetchDoc).toHaveBeenCalledWith('i-new')
      expect(printInvoice).toHaveBeenCalledWith(DOCS['i-new'])
      expect(saveDraft.mock.invocationCallOrder[0]).toBeLessThan(fetchDoc.mock.invocationCallOrder[0])
      expect(fetchDoc.mock.invocationCallOrder[0]).toBeLessThan(printInvoice.mock.invocationCallOrder[0])
      expect(printPacking).not.toHaveBeenCalled()
      expect(bannerTexts()).toEqual([])
    })

    it('prints a saved proforma with the proforma printer', async () => {
      fetchDoc.mockImplementation(async () => docFor({ ...draft, id: 'i-new', kind: 'proforma' }))
      const user = await openNewDraft()
      await user.click(button('Save & preview invoice'))
      await waitFor(() => expect(printProforma).toHaveBeenCalledTimes(1))
      expect(printInvoice).not.toHaveBeenCalled()
    })

    it('"Save & preview packing list" saves, fetches the saved document, then prints the packing list', async () => {
      const user = await openNewDraft()
      await user.type(field('Line 1 description'), 'Cotton yarn')
      await user.click(button('Save & preview packing list'))

      await waitFor(() => expect(printPacking).toHaveBeenCalledTimes(1))
      expect(saveDraft).toHaveBeenCalledTimes(1)
      expect(fetchDoc).toHaveBeenCalledWith('i-new')
      expect(printPacking).toHaveBeenCalledWith(DOCS['i-new'])
      expect(printInvoice).not.toHaveBeenCalled()
    })

    it('shows both dates as dd/mm/yyyy and saves them as ISO: typing 01/04/2026 in Rate date saves fxRateDate 2026-04-01', async () => {
      const user = await openNewDraft()
      expect(field('Invoice date')).toHaveAttribute('type', 'text')
      expect(field('Invoice date')).toHaveAttribute('placeholder', 'dd/mm/yyyy')
      expect(field('Rate date')).toHaveValue('')
      await typeDate(user, 'Rate date', '01/04/2026')
      expect(field('Rate date')).toHaveValue('01/04/2026')
      await user.click(button('Save draft'))
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      expect(saveDraft.mock.calls[0][2]).toMatchObject({ invoiceDate: '2026-11-17', fxRateDate: '2026-04-01' })
    })

    it.each(['Save draft', 'Save & preview invoice', 'Save & preview packing list'])(
      'a half-typed Rate date blocks %s: nothing is saved or printed, the error shows and Rate date has focus', async name => {
      const user = await openNewDraft()
      await user.type(field('Rate date'), '01/0')
      await user.click(button(name))
      expect(saveDraft).not.toHaveBeenCalled()
      expect(fetchDoc).not.toHaveBeenCalled()
      expect(printInvoice).not.toHaveBeenCalled()
      expect(printProforma).not.toHaveBeenCalled()
      expect(printPacking).not.toHaveBeenCalled()
      expect(screen.getAllByText(FORMAT_ERROR)).toHaveLength(1)
      expect(field('Rate date')).toHaveFocus()
      expect(field('Rate date')).toHaveAttribute('aria-invalid', 'true')
    })

    it('flags both half-typed dates, focuses the first (Invoice date), and clears each error as the date is completed', async () => {
      const user = await openNewDraft()
      await typeDate(user, 'Invoice date', '1/1')
      await user.type(field('Rate date'), '01/0')
      await user.click(button('Save draft'))
      expect(saveDraft).not.toHaveBeenCalled()
      expect(screen.getAllByText(FORMAT_ERROR)).toHaveLength(2)
      expect(field('Invoice date')).toHaveFocus()

      await typeDate(user, 'Invoice date', '02/11/2026')
      expect(screen.getAllByText(FORMAT_ERROR)).toHaveLength(1)
      await user.type(field('Rate date'), '4/2026')
      expect(field('Rate date')).toHaveValue('01/04/2026')
      expect(screen.queryByText(FORMAT_ERROR)).not.toBeInTheDocument()

      await user.click(button('Save draft'))
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      expect(saveDraft.mock.calls[0][2]).toMatchObject({ invoiceDate: '2026-11-02', fxRateDate: '2026-04-01' })
    })
  })

  describe('Masters pickers', () => {
    it('"Fill bank" is a select whose first option is "Choose from Masters…" and whose value stays empty after it copies the bank', async () => {
      const user = await openNewDraft()
      const pick = screen.getByLabelText('Fill bank') as HTMLSelectElement
      expect(pick.tagName).toBe('SELECT')
      expect(pick).toHaveClass('ds-control')
      expect(pick.options[0]).toHaveTextContent('Choose from Masters…')
      expect(pick).toHaveValue('')
      // The default bank reads " - Default" after a spaced hyphen; the other bank has no suffix.
      expect(Array.from(pick.options).map(o => o.textContent)).toEqual([
        'Choose from Masters…', 'State Bank · 111222333 - Default', 'HDFC Bank · 444555666',
      ])
      await user.selectOptions(pick, 'k2')
      expect(field('Bank')).toHaveValue('HDFC Bank')
      expect(pick).toHaveValue('')
    })

    it('prints no ISO date on the editor of a saved draft (the invoice date and rate date show as dd/mm/yyyy)', async () => {
      await openEditDraft()
      expect(field('Invoice date')).toHaveValue('02/11/2026')
      expect(field('Rate date')).toHaveValue('01/11/2026')
      expect(isoDatesIn(pageText())).toEqual([])
    })

    it('edits a draft: loads it through fetchInvoiceDocument, fills the form and saves under the same id', async () => {
      const user = await openEditDraft()
      expect(screen.getByRole('heading', { level: 2, name: EDIT_TITLE })).toHaveFocus()
      expect(fetchDoc).toHaveBeenCalledWith('i1')
      expect(field('Invoice number (your own series)')).toHaveValue('EXP/26-27/014')
      expect(field('Invoice date')).toHaveValue('02/11/2026')
      expect(field('Rate date')).toHaveValue('01/11/2026')
      expect(field('Buyer name')).toHaveValue('Acme')
      expect(field('Buyer country')).toHaveValue('DE')
      expect(field('INR per 1 USD')).toHaveValue('83.1')
      expect(field('Line 1 description')).toHaveValue('Cotton yarn')
      expect(field('Line 1 HS code')).toHaveValue('520512')
      expect(field('Line 1 quantity')).toHaveValue('100')
      expect(field('Line 1 unit price')).toHaveValue('2.5')

      await user.click(button('Save draft'))
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      expect(saveDraft).toHaveBeenCalledTimes(1)
      expect(saveDraft.mock.calls[0][1]).toBe('i1')
      expect(saveDraft.mock.calls[0][2]).toMatchObject({
        invoiceNumber: 'EXP/26-27/014', invoiceDate: '2026-11-02', fxRateDate: '2026-11-01', buyerName: 'Acme', fxRateInr: '83.1',
      })
    })

    it('Edit never refills the default bank and signatory', async () => {
      await openEditDraft()
      expect(field('Bank')).toHaveValue('')
      expect(field('Name (printed under the signature)')).toHaveValue('')
    })

    it('"Fill buyer" copies the buyer and, when it changes the currency of a draft with a rate, clears the rate and says so', async () => {
      const user = await openEditDraft()
      await user.selectOptions(screen.getByLabelText('Fill buyer'), 'b1')

      expect(field('Buyer name')).toHaveValue('Acme GmbH')
      expect(field('Buyer address')).toHaveValue('1 Harbour Road')
      expect(field('Buyer country')).toHaveValue('DE')
      expect(field('Tax ID / EORI / VAT')).toHaveValue('DE123456789')
      expect(field('Payment terms')).toHaveValue('30 days')
      expect(field('Currency')).toHaveValue('EUR')
      expect(field('INR per 1 EUR')).toHaveValue('')
      expect(screen.getByText("Currency changed to EUR, the buyer's default. The exchange rate was cleared: enter INR per 1 EUR."))
        .toBeInTheDocument()
    })

    it('"Fill buyer" on a draft with no rate changes the currency without the note', async () => {
      const user = await openNewDraft()
      await user.selectOptions(screen.getByLabelText('Fill buyer'), 'b1')
      expect(field('Buyer name')).toHaveValue('Acme GmbH')
      expect(field('Currency')).toHaveValue('EUR')
      expect(screen.queryByText(/Currency changed to/)).not.toBeInTheDocument()
    })

    it('fills the consignee, a different bank and a line from Masters', async () => {
      const user = await openNewDraft()
      await user.selectOptions(screen.getByLabelText('Fill consignee'), 'b1')
      expect(field('Consignee name (blank = same as buyer)')).toHaveValue('Acme GmbH')
      expect(field('Consignee country')).toHaveValue('DE')
      expect(field('Buyer name')).toHaveValue('')

      await user.selectOptions(screen.getByLabelText('Fill bank'), 'k2')
      expect(field('Bank')).toHaveValue('HDFC Bank')
      expect(field('Account number')).toHaveValue('444555666')

      await user.selectOptions(screen.getByLabelText('Fill from product'), 'p1')
      expect(field('Line 1 description')).toHaveValue('Cotton yarn')
      expect(field('Line 1 HS code')).toHaveValue('520512')
      expect(field('Line 1 unit')).toHaveValue('KGS')
      expect(field('Line 1 unit price')).toHaveValue('2.5')
    })

    it('fills the signatory from Masters', async () => {
      const user = await openNewDraft({ ...MASTERS, signatories: [{ id: 'sg2', name: 'A Rao', designation: null, isDefault: false }] })
      const pick = screen.getByLabelText('Fill signatory')
      await user.selectOptions(pick, 'sg2')
      expect(field('Name (printed under the signature)')).toHaveValue('A Rao')
      expect(pick).toHaveValue('')
    })
  })

  describe('terms and lines', () => {
    it('shows Freight for CFR only and Freight with Insurance for CIF, never for FOB', async () => {
      const user = await openNewDraft()
      const incoterm = field('Incoterm')
      expect(screen.queryByLabelText('Freight (USD)')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Insurance (USD)')).not.toBeInTheDocument()

      await user.selectOptions(incoterm, 'CFR')
      expect(screen.getByLabelText('Freight (USD)')).toBeInTheDocument()
      expect(screen.queryByLabelText('Insurance (USD)')).not.toBeInTheDocument()

      await user.selectOptions(incoterm, 'CIF')
      expect(screen.getByLabelText('Freight (USD)')).toBeInTheDocument()
      expect(screen.getByLabelText('Insurance (USD)')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 3, name: 'Freight and insurance' })).toBeInTheDocument()

      await user.selectOptions(incoterm, 'FOB')
      expect(screen.queryByLabelText('Freight (USD)')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Insurance (USD)')).not.toBeInTheDocument()
    })

    const STEEL = { description: 'Steel coil', hsCode: '72081000', quantity: '10', uom: 'MT', unitPrice: '640' }

    /** Type the same line into whichever layout is showing; both layouts name the inputs 'Line 1 ...'. */
    async function typeSteelLine(user: ReturnType<typeof userEvent.setup>) {
      await user.type(field('Line 1 description'), 'Steel coil')
      await user.type(field('Line 1 HS code'), '72081000')
      await user.type(field('Line 1 quantity'), '10')
      await user.type(field('Line 1 unit'), 'MT')
      await user.type(field('Line 1 unit price'), '640')
    }

    it('shows lines as cards at 1280px: no table, a bordered card per line, Remove line n is a text button disabled with one line left', async () => {
      const user = await openNewDraft()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      const label = screen.getByText('Line 1')
      const card = label.closest('[data-part="line-card"]') as HTMLElement
      expect(card).toBeInTheDocument()
      expect(card.style.borderRadius).toBe('4px')
      expect(card.style.border).toContain('1px solid')
      expect(label.style.fontWeight).toBe('600')
      const remove = button('Remove line 1')
      expect(remove).toHaveTextContent('Remove')
      expect(remove).toBeDisabled()

      await user.click(button('Add line'))
      expect(screen.getByText('Line 2')).toBeInTheDocument()
      expect(field('Line 2 description')).toHaveValue('')
      expect(button('Remove line 1')).toBeEnabled()
      expect(button('Remove line 2')).toBeEnabled()

      await user.type(field('Line 2 description'), 'Second line')
      await user.click(button('Remove line 1'))
      expect(screen.queryByText('Line 2')).not.toBeInTheDocument()
      expect(field('Line 1 description')).toHaveValue('Second line')
      expect(button('Remove line 1')).toBeDisabled()
    })

    it('card: "Fill from product" is a select whose first option is "Choose from Masters…", and the fields are ds fields with visible labels and numeric classes', async () => {
      await openNewDraft()
      const pick = screen.getByLabelText('Fill from product') as HTMLSelectElement
      expect(pick.tagName).toBe('SELECT')
      expect(pick).toHaveClass('ds-control')
      expect(pick.options[0]).toHaveTextContent('Choose from Masters…')
      const card = screen.getByText('Line 1').closest('[data-part="line-card"]') as HTMLElement
      expect(within(card).getByText('Description')).toBeInTheDocument()
      expect(within(card).getByText('Net kg')).toBeInTheDocument()
      expect(field('Line 1 description')).toHaveClass('ds-control')
      for (const label of ['Line 1 HS code', 'Line 1 quantity', 'Line 1 unit price', 'Line 1 packages', 'Line 1 net weight kg', 'Line 1 gross weight kg']) {
        expect(field(label)).toHaveClass('ds-num')
      }
      expect(field('Line 1 unit')).not.toHaveClass('ds-num')
    })

    it('card: no "Fill from product" when Masters has no products', async () => {
      await openNewDraft({ ...MASTERS, products: [] })
      expect(screen.queryByLabelText('Fill from product')).not.toBeInTheDocument()
    })

    it('card: the fields sit in two columns above 640px and in one column at 390px', async () => {
      await openNewDraft()
      const cols = () => field('Line 1 HS code').closest('[data-part="line-fields"]') as HTMLElement
      expect(cols()).toHaveAttribute('data-columns', '2')
      cleanup()
      setViewport(390)
      await openNewDraft()
      expect(cols()).toHaveAttribute('data-columns', '1')
      expect(field('Line 1 description')).toHaveClass('ds-control')
    })

    it('card: what is typed into a line saves unchanged', async () => {
      const user = await openNewDraft()
      await typeSteelLine(user)
      await user.click(button('Save draft'))
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      const lines = saveDraft.mock.calls[0][3]
      expect(lines).toHaveLength(1)
      expect(lines[0]).toMatchObject(STEEL)
    })

    it('card: Fill from product copies the product description, HS code and unit', async () => {
      const user = await openNewDraft()
      await user.selectOptions(screen.getByLabelText('Fill from product'), 'p1')
      expect(field('Line 1 description')).toHaveValue('Cotton yarn')
      expect(field('Line 1 HS code')).toHaveValue('520512')
      expect(field('Line 1 unit')).toHaveValue('KGS')
      expect(field('Line 1 unit price')).toHaveValue('2.5')
    })

    it('shows lines as a table at 1440px inside .ds-table-wrap, with Product after # when Masters has products and Actions last', async () => {
      setViewport(1440)
      await openNewDraft()
      const table = screen.getByRole('table')
      expect(table).toHaveClass('ds-table')
      expect(table.style.minWidth).toBe('1100px')
      expect(table.parentElement).toHaveClass('ds-table-wrap')
      expect(within(table).getAllByRole('columnheader').map(th => th.textContent)).toEqual([
        '#', 'Product', 'Description', 'HS code', 'Qty', 'Unit', 'Unit price', 'Marks & nos.', 'Pkgs', 'Pkg kind', 'Net kg', 'Gross kg', 'Actions',
      ])
      cleanup()
      await openNewDraft({ ...MASTERS, products: [] })
      expect(within(screen.getByRole('table')).getAllByRole('columnheader').map(th => th.textContent)).toEqual([
        '#', 'Description', 'HS code', 'Qty', 'Unit', 'Unit price', 'Marks & nos.', 'Pkgs', 'Pkg kind', 'Net kg', 'Gross kg', 'Actions',
      ])
    })

    it('table: line cells are bare ds-control inputs, numeric ones carry ds-num and align right, Remove line n shows the text Remove', async () => {
      setViewport(1440)
      await openNewDraft()
      const qty = field('Line 1 quantity')
      expect(qty).toHaveClass('ds-control')
      expect(qty).toHaveClass('ds-num')
      expect(qty.style.textAlign).toBe('right')
      for (const label of ['Line 1 HS code', 'Line 1 unit price', 'Line 1 packages', 'Line 1 net weight kg', 'Line 1 gross weight kg']) {
        expect(field(label)).toHaveClass('ds-num')
      }
      expect(field('Line 1 description')).toHaveClass('ds-control')
      expect(field('Line 1 description')).not.toHaveClass('ds-num')
      expect(field('Line 1 unit')).not.toHaveClass('ds-num')
      const select = field('Line 1 fill from product') as HTMLSelectElement
      expect(select).toHaveClass('ds-control')
      expect(select.options[0]).toHaveTextContent('Choose from Masters…')
      const remove = button('Remove line 1')
      expect(remove).toHaveTextContent('Remove')
      expect(remove).toBeDisabled()
      expect(button('Add line')).toHaveTextContent('Add line')
    })

    it('table: Add line adds a row, Remove line n removes it, Remove is disabled with one line left', async () => {
      setViewport(1440)
      const user = await openNewDraft()
      await user.click(button('Add line'))
      expect(field('Line 2 description')).toBeInTheDocument()
      expect(button('Remove line 1')).toBeEnabled()
      expect(button('Remove line 2')).toBeEnabled()
      await user.click(button('Remove line 2'))
      expect(screen.queryByLabelText('Line 2 description')).not.toBeInTheDocument()
      expect(button('Remove line 1')).toBeDisabled()
    })

    it('table: what is typed into a line saves unchanged', async () => {
      setViewport(1440)
      const user = await openNewDraft()
      await typeSteelLine(user)
      await user.click(button('Save draft'))
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      const lines = saveDraft.mock.calls[0][3]
      expect(lines).toHaveLength(1)
      expect(lines[0]).toMatchObject(STEEL)
    })

    it('table: Fill from product copies the product description, HS code and unit', async () => {
      setViewport(1440)
      const user = await openNewDraft()
      await user.selectOptions(field('Line 1 fill from product'), 'p1')
      expect(field('Line 1 description')).toHaveValue('Cotton yarn')
      expect(field('Line 1 HS code')).toHaveValue('520512')
      expect(field('Line 1 unit')).toHaveValue('KGS')
      expect(field('Line 1 unit price')).toHaveValue('2.5')
    })
  })

  describe('notes', () => {
    const FREIGHT = 'The amounts included in this CIF value. RoDTEP is paid on FOB, so they are taken off, split across the lines by line value.'

    it('shows the CBIC exchange-rate sentence, unchanged, as an info Banner spanning the grid row', async () => {
      await openNewDraft()
      const banner = screen.getByText(CBIC).closest('[role="status"]') as HTMLElement | null
      expect(banner).not.toBeNull()
      expect(banner!.tagName).toBe('DIV')
      expect(banner!.querySelector('svg')).not.toBeNull()
      expect(banner!.parentElement!.style.gridColumn).toBe('1 / -1')
    })

    it('shows the freight and insurance sentence, unchanged, as an info Banner spanning the grid row (CIF)', async () => {
      const user = await openNewDraft()
      expect(screen.queryByText(FREIGHT)).not.toBeInTheDocument()
      await user.selectOptions(field('Incoterm'), 'CIF')
      const banner = screen.getByText(FREIGHT).closest('[role="status"]') as HTMLElement | null
      expect(banner).not.toBeNull()
      expect(banner!.tagName).toBe('DIV')
      expect(banner!.parentElement!.style.gridColumn).toBe('1 / -1')
    })

    it('shows the "Currency changed" note as a warn Banner while the rate is empty, and not once a rate is typed', async () => {
      const user = await openEditDraft()
      await user.selectOptions(screen.getByLabelText('Fill buyer'), 'b1')
      const text = "Currency changed to EUR, the buyer's default. The exchange rate was cleared: enter INR per 1 EUR."
      const banner = screen.getByText(text).closest('[role="status"]') as HTMLElement | null
      expect(banner).not.toBeNull()
      expect(banner!.tagName).toBe('DIV')
      expect(banner!.querySelector('svg')).not.toBeNull()
      await user.type(field('INR per 1 EUR'), '90')
      expect(screen.queryByText(text)).not.toBeInTheDocument()
    })
  })

  describe('footer', () => {
    const FOOTER = ['Save draft', 'Save & preview invoice', 'Save & preview packing list', 'Issue invoice']
    const footerOf = () => button('Save draft').parentElement as HTMLElement

    it('has Save draft as the one primary, then the two Save & preview buttons and Issue invoice as secondary, in this order', async () => {
      await openNewDraft()
      const buttons = Array.from(footerOf().querySelectorAll('button'))
      expect(buttons.map(b => b.textContent)).toEqual(FOOTER)
      expect(buttons.map(b => b.getAttribute('data-variant'))).toEqual(['primary', 'secondary', 'secondary', 'secondary'])
      const panel = screen.getByRole('heading', { level: 2, name: NEW_TITLE }).closest('section') as HTMLElement
      expect(panel.querySelectorAll('button[data-variant="primary"]')).toHaveLength(1)
    })

    it('sits under the message Banner, which shows the raw error of a rejected save', async () => {
      saveDraft.mockRejectedValue(new Error('Exporter GSTIN does not match'))
      const user = await openNewDraft()
      await user.click(button('Save draft'))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Exporter GSTIN does not match')
      expect(alert.compareDocumentPosition(footerOf()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('disables all four while an action runs, Save draft showing loading, and writes once', async () => {
      const gate = deferred()
      saveDraft.mockImplementation(async () => { await gate.promise; return 'i-new' })
      const user = await openNewDraft()
      await user.click(button('Save draft'))
      await waitFor(() => expect(button('Save draft')).toHaveAttribute('aria-busy', 'true'))
      for (const name of FOOTER) expect(button(name)).toBeDisabled()
      gate.resolve()
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      for (const name of FOOTER) expect(button(name)).toBeEnabled()
      expect(saveDraft).toHaveBeenCalledTimes(1)
    })

    it('at 390px stacks the four buttons full width, in the same order', async () => {
      setViewport(390)
      await openNewDraft()
      const footer = footerOf()
      expect(footer.style.flexDirection).toBe('column')
      const buttons = Array.from(footer.querySelectorAll('button'))
      expect(buttons.map(b => b.textContent)).toEqual(FOOTER)
      for (const b of buttons) expect(b.style.width).toBe('100%')
    })

    it('wraps in a row with 8px gaps on desktop', async () => {
      await openNewDraft()
      const footer = footerOf()
      expect(footer.style.flexWrap).toBe('wrap')
      expect(footer.style.gap).toBe('8px')
      expect(footer.style.flexDirection).toBe('')
    })
  })

  describe('issue', () => {
    const BODY = 'Once issued it can never be edited: corrections mean cancelling it and issuing a new one.'
    const dialog = () => screen.getByRole('dialog', { name: 'Issue this invoice?' })

    it('Issue invoice opens the ds dialog with the sentence, Keep as draft focused first and a danger Issue invoice; nothing is written; the native confirm is never called', async () => {
      const confirm = vi.spyOn(window, 'confirm')
      const user = await openNewDraft()
      await user.click(button('Issue invoice'))
      expect(dialog()).toHaveTextContent(BODY)
      await waitFor(() => expect(within(dialog()).getByRole('button', { name: 'Keep as draft' })).toHaveFocus())
      expect(within(dialog()).getByRole('button', { name: 'Issue invoice' })).toHaveAttribute('data-variant', 'danger')
      expect(saveDraft).not.toHaveBeenCalled()
      expect(issue).not.toHaveBeenCalled()
      expect(confirm).not.toHaveBeenCalled()
    })

    it('Keep as draft and Escape close the dialog without any write and keep the editor', async () => {
      const user = await openNewDraft()
      await user.type(field('Invoice number (your own series)'), 'EXP/26-27/020')
      await user.click(button('Issue invoice'))
      await user.click(within(dialog()).getByRole('button', { name: 'Keep as draft' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(button('Issue invoice'))
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(saveDraft).not.toHaveBeenCalled()
      expect(issue).not.toHaveBeenCalled()
      expect(screen.getByRole('heading', { name: NEW_TITLE })).toBeInTheDocument()
      expect(field('Invoice number (your own series)')).toHaveValue('EXP/26-27/020')
      expect(bannerTexts()).toEqual([])
    })

    it('confirming saves, issues the saved id, closes the editor, refreshes the list, shows "Invoice issued" and focuses New invoice', async () => {
      const confirm = vi.spyOn(window, 'confirm')
      const user = await openNewDraft()
      await user.type(field('Line 1 description'), 'Cotton yarn')
      await user.click(button('Issue invoice'))
      await user.click(within(dialog()).getByRole('button', { name: 'Issue invoice' }))

      expect(await screen.findByText('Invoice issued')).toBeInTheDocument()
      expect(saveDraft).toHaveBeenCalledTimes(1)
      expect(issue).toHaveBeenCalledTimes(1)
      expect(issue).toHaveBeenCalledWith('i-new')
      expect(saveDraft.mock.invocationCallOrder[0]).toBeLessThan(issue.mock.invocationCallOrder[0])
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Invoices' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: /draft/ })).not.toBeInTheDocument()
      expect(list).toHaveBeenCalledTimes(3) // load, after the save, after the issue
      expect(button('New invoice')).toHaveFocus()
      expect(confirm).not.toHaveBeenCalled()
    })

    it('while it runs the confirm shows loading and Keep as draft and Escape do nothing', async () => {
      const gate = deferred()
      issue.mockImplementation(() => gate.promise)
      const user = await openNewDraft()
      await user.click(button('Issue invoice'))
      await user.click(within(dialog()).getByRole('button', { name: 'Issue invoice' }))
      await waitFor(() => expect(within(dialog()).getByRole('button', { name: 'Issue invoice' })).toHaveAttribute('aria-busy', 'true'))
      await user.click(within(dialog()).getByRole('button', { name: 'Keep as draft' }))
      await user.keyboard('{Escape}')
      expect(dialog()).toBeInTheDocument()
      gate.resolve()
      expect(await screen.findByText('Invoice issued')).toBeInTheDocument()
      expect(issue).toHaveBeenCalledTimes(1)
    })

    it('a rejected issue closes the dialog, keeps the editor with every typed value and shows the raw error above the footer', async () => {
      issue.mockRejectedValue(new Error('To issue, fill in invoice number, invoice date, exporter name, IEC, buyer name, buyer country and Incoterm.'))
      const user = await openNewDraft()
      await user.type(field('Invoice number (your own series)'), 'EXP/26-27/020')
      await user.type(field('Line 1 description'), 'Cotton yarn')
      await user.click(button('Issue invoice'))
      await user.click(within(dialog()).getByRole('button', { name: 'Issue invoice' }))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('To issue, fill in invoice number')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(issue).toHaveBeenCalledWith('i-new')
      expect(screen.getByRole('heading', { name: EDIT_TITLE })).toBeInTheDocument()
      expect(field('Invoice number (your own series)')).toHaveValue('EXP/26-27/020')
      expect(field('Line 1 description')).toHaveValue('Cotton yarn')
      expect(alert.compareDocumentPosition(button('Save draft')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('a rejected save inside the issue closes the dialog and issues nothing', async () => {
      saveDraft.mockRejectedValue(new Error('Exporter GSTIN does not match'))
      const user = await openNewDraft()
      await user.click(button('Issue invoice'))
      await user.click(within(dialog()).getByRole('button', { name: 'Issue invoice' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Exporter GSTIN does not match')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(issue).not.toHaveBeenCalled()
    })

    it('a half-typed date blocks Issue invoice: no dialog opens, nothing is written, the error shows and the date has focus', async () => {
      const user = await openNewDraft()
      await user.type(field('Rate date'), '01/0')
      await user.click(button('Issue invoice'))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(saveDraft).not.toHaveBeenCalled()
      expect(issue).not.toHaveBeenCalled()
      expect(screen.getAllByText(FORMAT_ERROR)).toHaveLength(1)
      expect(field('Rate date')).toHaveFocus()
    })
  })

  describe('leaving the editor', () => {
    it('"Back to list" returns to the list, clears the message and puts focus on New invoice', async () => {
      saveDraft.mockRejectedValue(new Error('Exporter GSTIN does not match'))
      const user = await openNewDraft()
      await user.click(button('Save draft'))
      expect(await screen.findByRole('alert')).toBeInTheDocument()

      await user.click(button('Back to list'))
      expect(screen.getByRole('heading', { name: 'Invoices' })).toBeInTheDocument()
      expect(screen.getByText('EXP/26-27/014')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(bannerTexts()).toEqual([])
      expect(button('New invoice')).toHaveFocus()
    })

    it('opened from Edit and left with Back to list, focus lands on New invoice (the Edit button is gone)', async () => {
      const user = await openEditDraft()
      await user.click(button('Back to list'))
      expect(button('New invoice')).toHaveFocus()
    })

    it('opened from the empty state and left with Back to list, focus lands on the header New invoice', async () => {
      list.mockResolvedValue([])
      const user = userEvent.setup()
      render(<Invoices companyProfile={profile} companyId="c1" />)
      await screen.findByRole('heading', { name: 'No invoices yet' })
      const secondary = screen.getAllByRole('button', { name: 'New invoice' }).find(b => b.getAttribute('data-variant') === 'secondary')!
      await user.click(secondary)
      await screen.findByRole('heading', { name: NEW_TITLE })
      await user.click(button('Back to list'))
      const primary = screen.getAllByRole('button', { name: 'New invoice' }).find(b => b.getAttribute('data-variant') === 'primary')!
      expect(primary).toHaveFocus()
    })
  })

  // The invoice date is the user's own calendar day (localToday), not the UTC day: at 00:30 IST on
  // 17 Nov the UTC day is still 16 Nov.
  describe('invoice date in India time', () => {
    const originalTz = process.env.TZ
    beforeAll(() => { process.env.TZ = 'Asia/Kolkata' })
    afterAll(() => {
      if (originalTz === undefined) delete process.env.TZ
      else process.env.TZ = originalTz
    })
    beforeEach(() => { vi.setSystemTime(new Date('2026-11-16T19:00:00Z')) }) // 00:30 IST on 17 Nov

    it('a new draft is dated the local day: 17/11/2026 at 00:30 IST on 17 Nov, saved as 2026-11-17', async () => {
      const user = await openNewDraft()
      expect(field('Invoice date')).toHaveValue('17/11/2026')
      await user.click(button('Save draft'))
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      expect(saveDraft.mock.calls[0][2]).toMatchObject({ invoiceDate: '2026-11-17' })
    })

    it('the prefilled date stays editable', async () => {
      const user = await openNewDraft()
      await typeDate(user, 'Invoice date', '16/11/2026')
      await user.click(button('Save draft'))
      expect(await screen.findByText('Draft saved')).toBeInTheDocument()
      expect(saveDraft.mock.calls[0][2]).toMatchObject({ invoiceDate: '2026-11-16' })
    })
  })
})

describe('Invoices buyer offer (COLL-04)', () => {
  const add = vi.mocked(addBuyer)
  beforeEach(() => {
    add.mockReset()
    add.mockImplementation(async (_company, row) => ({ ...MASTERS.buyers[0], id: 'b9', name: String(row.name), country: String(row.country) }))
  })

  async function saveTyped(name: string) {
    const user = await openNewDraft()
    await user.type(field('Buyer name'), name)
    await user.type(field('Buyer country'), 'germany')
    expect(screen.queryByText(/to Masters\?|already in Masters/)).toBeNull()
    await user.click(button('Save draft'))
    await screen.findByText('Draft saved')
    return user
  }

  it('offers a typed buyer after the save, with the invoice country, and adds only on click', async () => {
    const user = await saveTyped('Globex SA')
    expect(screen.getByText('Add Globex SA to Masters?')).toBeInTheDocument()
    expect(add).not.toHaveBeenCalled()
    await user.click(button('Add to Masters'))
    expect(field('Buyer country (Masters)')).toHaveValue('Germany')
    await user.click(button('Save buyer'))
    expect(add).toHaveBeenCalledWith('c1', expect.objectContaining({ name: 'Globex SA', country: 'Germany' }))
    await waitFor(() => expect(screen.queryByText('Add Globex SA to Masters?')).toBeNull())
  })

  it('suggests the existing master for a near-duplicate and takes its name', async () => {
    const user = await saveTyped('acme gmbh.')
    expect(screen.getByText('Acme GmbH is already in Masters. Use it?')).toBeInTheDocument()
    await user.click(button('Use it'))
    expect(field('Buyer name')).toHaveValue('Acme GmbH')
    expect(add).not.toHaveBeenCalled()
  })

  it("starts a shipment's invoice with its linked buyer and links the first save to the shipment", async () => {
    shipments.mockResolvedValue([{ ...SHIPMENTS[0], buyer_id: 'b1' }])
    mastersLoad.mockResolvedValue(MASTERS)
    const user = userEvent.setup()
    render(<Invoices companyProfile={profile} companyId="c1" startShipmentId="s1" />)
    await screen.findByText('A new invoice here is for shipment Shipment to Hamburg.')
    await act(async () => { await Promise.resolve() })
    await user.click(button('New invoice'))
    expect(field('Buyer name')).toHaveValue('Acme GmbH')
    expect(field('Buyer address')).toHaveValue('1 Harbour Road')
    expect(field('Buyer country')).toHaveValue('DE')
    expect(field('Tax ID / EORI / VAT')).toHaveValue('DE123456789')
    await user.click(button('Save draft'))
    await screen.findByText('Draft saved')
    expect(link).toHaveBeenCalledWith('i-new', 's1')
    expect(screen.queryByText(/to Masters\?/)).toBeNull()
    await user.click(button('Save draft'))
    expect(link).toHaveBeenCalledTimes(1)
  })
})
