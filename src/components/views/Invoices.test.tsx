// Characterization of the Invoices screen (list and editor) as it stands at 7eb7179, before
// the restyle and before the action wrapper moves onto the shared useRun hook (02.3-02).
// Every path a user can take is pinned by what they see and by the exact arguments of every
// write and every print. The lib's own apply helpers and invoiceDocumentFromRows run for
// real, so the editor is filled and the printed document is built exactly as in the app;
// only the network functions and the three print functions are replaced. 02.3-05 to 02.3-07
// rewrite the selectors RED-first; this suite is what proves every save, issue, cancel,
// delete, link and print still works after them.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'
import type { CompanyProfile } from '@/types'
import type { InvoiceListItem, ShipmentOption } from '@/lib/invoices'
import { invoiceDocumentFromRows, type InvoiceDocument } from '@/lib/invoice-documents'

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
  return { ...actual, loadMasters: vi.fn() }
})

import {
  listInvoices, fetchInvoiceDocument, saveInvoiceDraft, issueInvoice, cancelInvoice, deleteInvoiceDraft,
  linkInvoiceToShipment, listShipmentOptions,
} from '@/lib/invoices'
import { printCommercialInvoice, printProformaInvoice, printPackingList } from '@/lib/invoice-documents'
import { loadMasters, NO_MASTERS } from '@/lib/masters'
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

/** Banner text only: the status badges also have role "status", so they are left out. */
function bannerTexts(): string[] {
  const badgeWords = new Set(['draft', 'issued', 'cancelled'])
  return screen.queryAllByRole('status').concat(screen.queryAllByRole('alert'))
    .map(el => el.textContent ?? '').filter(t => !badgeWords.has(t.trim()))
}

/** A promise the test settles itself, to hold a write in flight. */
function deferred() {
  let resolve!: () => void
  let reject!: (e: unknown) => void
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('Invoices list, before the restyle (characterization)', () => {
  it('asks to sign in and loads nothing without a company', () => {
    render(<Invoices companyProfile={profile} companyId={null} />)
    expect(screen.getByText('Sign in to create invoices.')).toBeInTheDocument()
    expect(list).not.toHaveBeenCalled()
  })

  it('lists every invoice with its number, GSTIN, type, date, buyer and raw status word', async () => {
    await openList()
    expect(list).toHaveBeenCalledWith('c1')
    expect(screen.getByRole('heading', { name: 'Invoices' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New invoice' })).toBeInTheDocument()

    const first = within(rowOf('EXP/26-27/014'))
    expect(first.getByText(GSTIN)).toBeInTheDocument()
    expect(first.getByText('Commercial')).toBeInTheDocument()
    expect(first.getByText('2026-11-02')).toBeInTheDocument() // the date as stored; the list prints it raw today
    expect(first.getByText('Acme')).toBeInTheDocument()
    expect(first.getByText('draft')).toBeInTheDocument()

    const second = within(rowOf('EXP/26-27/010'))
    expect(second.getAllByText('Proforma')).toHaveLength(2) // the type column and the print button
    expect(second.getByText('Globex')).toBeInTheDocument()
    expect(second.getByText('issued')).toBeInTheDocument()

    const third = within(rowOf('EXP/26-27/009'))
    expect(third.getByText('Initech')).toBeInTheDocument()
    expect(third.getByText('cancelled')).toBeInTheDocument()

    const fourth = within(rowOf('unnumbered'))
    expect(fourth.getByText('draft')).toBeInTheDocument()
    expect(fourth.getAllByText('—')).toHaveLength(2) // no date, no buyer
  })

  it('offers Edit and Delete on drafts only, Cancel on the issued invoice only, both print buttons on every row', async () => {
    await openList()
    for (const number of ['EXP/26-27/014', 'unnumbered']) {
      const row = within(rowOf(number))
      expect(row.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
      expect(row.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
      expect(row.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
      expect(row.getByRole('button', { name: 'Invoice' })).toBeInTheDocument()
      expect(row.getByRole('button', { name: 'Packing list' })).toBeInTheDocument()
    }
    const issued = within(rowOf('EXP/26-27/010'))
    expect(issued.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(issued.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(issued.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(issued.getByRole('button', { name: 'Proforma' })).toBeInTheDocument()
    expect(issued.queryByRole('button', { name: 'Invoice' })).not.toBeInTheDocument()
    expect(issued.getByRole('button', { name: 'Packing list' })).toBeInTheDocument()

    const gone = within(rowOf('EXP/26-27/009'))
    for (const name of ['Edit', 'Delete', 'Cancel']) expect(gone.queryByRole('button', { name })).not.toBeInTheDocument()
    expect(gone.getByRole('button', { name: 'Invoice' })).toBeInTheDocument()
    expect(gone.getByRole('button', { name: 'Packing list' })).toBeInTheDocument()
  })

  it('prints a commercial invoice: fetches the saved document first, then prints it', async () => {
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Invoice' }))
    await waitFor(() => expect(printInvoice).toHaveBeenCalledTimes(1))
    expect(fetchDoc).toHaveBeenCalledWith('i1')
    expect(printInvoice).toHaveBeenCalledWith(DOCS.i1)
    expect(fetchDoc.mock.invocationCallOrder[0]).toBeLessThan(printInvoice.mock.invocationCallOrder[0])
    expect(printProforma).not.toHaveBeenCalled()
    expect(printPacking).not.toHaveBeenCalled()
  })

  it('prints a proforma with the proforma printer and a packing list with the packing printer', async () => {
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/010')).getByRole('button', { name: 'Proforma' }))
    await waitFor(() => expect(printProforma).toHaveBeenCalledTimes(1))
    expect(fetchDoc).toHaveBeenCalledWith('i2')
    expect(printProforma).toHaveBeenCalledWith(DOCS.i2)
    expect(printInvoice).not.toHaveBeenCalled()

    await user.click(within(rowOf('EXP/26-27/010')).getByRole('button', { name: 'Packing list' }))
    await waitFor(() => expect(printPacking).toHaveBeenCalledTimes(1))
    expect(fetchDoc).toHaveBeenLastCalledWith('i2')
    expect(printPacking).toHaveBeenCalledWith(DOCS.i2)
  })

  it('shows a failed print as the raw error text', async () => {
    printInvoice.mockImplementation(() => { throw new Error('Your browser blocked the print window.') })
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Invoice' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your browser blocked the print window.')
  })

  it('links an invoice to a shipment and shows "Linked to shipment"', async () => {
    const user = await openList()
    await user.selectOptions(within(rowOf('EXP/26-27/014')).getByLabelText('Shipment'), 's1')
    expect(await screen.findByText('Linked to shipment')).toBeInTheDocument()
    expect(link).toHaveBeenCalledTimes(1)
    expect(link).toHaveBeenCalledWith('i1', 's1')
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('unlinks with "No shipment" (null) and shows "Unlinked from shipment"', async () => {
    const user = await openList()
    const select = within(rowOf('EXP/26-27/010')).getByLabelText('Shipment')
    expect(select).toHaveValue('s1')
    await user.selectOptions(select, '')
    expect(await screen.findByText('Unlinked from shipment')).toBeInTheDocument()
    expect(link).toHaveBeenCalledTimes(1)
    expect(link).toHaveBeenCalledWith('i2', null)
  })

  it('shows a rejected link as the raw error text', async () => {
    link.mockRejectedValue(new Error('shipment not found'))
    const user = await openList()
    await user.selectOptions(within(rowOf('EXP/26-27/014')).getByLabelText('Shipment'), 's1')
    expect(await screen.findByRole('alert')).toHaveTextContent('shipment not found')
  })

  it('writes nothing when the cancel reason is dismissed or blank', async () => {
    const prompt = vi.spyOn(window, 'prompt')
    const user = await openList()
    const cancelButton = () => within(rowOf('EXP/26-27/010')).getByRole('button', { name: 'Cancel' })

    prompt.mockReturnValue(null)
    await user.click(cancelButton())
    prompt.mockReturnValue('   ')
    await user.click(cancelButton())

    expect(prompt).toHaveBeenCalledTimes(2)
    expect(prompt).toHaveBeenCalledWith('Reason for cancelling? The number stays reserved and cannot be reused.')
    expect(cancel).not.toHaveBeenCalled()
    expect(bannerTexts()).toEqual([])
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('cancels with the reason exactly as typed (not trimmed) and shows "Invoice cancelled"', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue(' damaged goods ')
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/010')).getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText('Invoice cancelled')).toBeInTheDocument()
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledWith('i2', ' damaged goods ')
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('writes nothing when the delete confirmation is declined', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Delete' }))
    expect(confirm).toHaveBeenCalledWith('Delete this draft?')
    expect(del).not.toHaveBeenCalled()
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('deletes a draft when confirmed, loads the list again and shows no message', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = await openList()
    await user.click(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(del).toHaveBeenCalledTimes(1)
    expect(del).toHaveBeenCalledWith('i1')
    expect(bannerTexts()).toEqual([])
  })

  it('disables every row control while an action runs', async () => {
    const hold = deferred()
    link.mockReturnValue(hold.promise)
    const user = await openList()
    await user.selectOptions(within(rowOf('EXP/26-27/014')).getByLabelText('Shipment'), 's1')
    await waitFor(() => expect(link).toHaveBeenCalledTimes(1))

    for (const number of ['EXP/26-27/014', 'EXP/26-27/010', 'EXP/26-27/009', 'unnumbered']) {
      const row = within(rowOf(number))
      for (const control of [...row.getAllByRole('button'), ...row.getAllByRole('combobox')]) expect(control).toBeDisabled()
    }
    hold.resolve()
    expect(await screen.findByText('Linked to shipment')).toBeInTheDocument()
    await waitFor(() => expect(within(rowOf('EXP/26-27/014')).getByRole('button', { name: 'Edit' })).toBeEnabled())
  })

  it('shows cards instead of a table on a phone, with the same numbers and actions', async () => {
    setViewport(390)
    await openList()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    // number span -> its header row -> the card
    const card = (number: string) => within(screen.getByText(number).closest('span')!.parentElement!.parentElement!)

    const first = card('EXP/26-27/014')
    expect(first.getByText('draft')).toBeInTheDocument()
    expect(first.getByText(GSTIN)).toBeInTheDocument()
    expect(first.getByText(/Commercial · 2026-11-02 · Acme/)).toBeInTheDocument()
    for (const name of ['Edit', 'Invoice', 'Packing list', 'Delete']) expect(first.getByRole('button', { name })).toBeInTheDocument()
    expect(first.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
    expect(first.getByLabelText('Shipment')).toBeInTheDocument()

    const issued = card('EXP/26-27/010')
    expect(issued.getByText('issued')).toBeInTheDocument()
    expect(issued.getByRole('button', { name: 'Proforma' })).toBeInTheDocument()
    expect(issued.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()

    const bare = card('unnumbered')
    expect(bare.getByText(/Commercial · no date · no buyer/)).toBeInTheDocument()
  })

  it('shows the description and "No invoices yet." for an empty list', async () => {
    list.mockResolvedValue([])
    render(<Invoices companyProfile={profile} companyId="c1" />)
    expect(await screen.findByText('No invoices yet.')).toBeInTheDocument()
    expect(screen.getByText(/ComplianceOS never generates one/)).toBeInTheDocument()
  })

  it('known gap (02.3-05): a failed load shows the error and "No invoices yet." together', async () => {
    list.mockRejectedValue(new Error('permission denied'))
    render(<Invoices companyProfile={profile} companyId="c1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('permission denied')
    expect(screen.getByText('No invoices yet.')).toBeInTheDocument()
  })

  it('known gap (02.3-05): a shipment option prints a raw YYYY-MM-DD date', async () => {
    await openList()
    const select = within(rowOf('EXP/26-27/014')).getByLabelText('Shipment')
    expect(within(select).getByRole('option', { name: 'No shipment' })).toBeInTheDocument()
    expect(within(select).getByRole('option', { name: /2026-10-30/ })).toHaveTextContent('Shipment to Hamburg · 2026-10-30')
  })
})
