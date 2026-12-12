// Release B-2 plan 02.1-07 (D-17, D-11): Contract review and Document review carry no
// emoji. Meaningful glyphs became labelled lucide line icons; decorative ones were
// deleted. Wording, handlers and next steps are unchanged.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { invoiceDocumentFromRows, type InvoiceDocument } from '@/lib/invoice-documents'

const { reviewExportContract } = vi.hoisted(() => ({ reviewExportContract: vi.fn() }))

// The standalone screens read the company's shipments (RLS-scoped) and the picked one's invoices.
const h = vi.hoisted(() => ({
  list: { shipments: [] as unknown[], loadFailed: false, loading: false },
  loadInvoicesFor: vi.fn(),
}))
vi.mock('@/components/views/ShipmentPicker', async () => {
  const actual = await vi.importActual<typeof import('@/components/views/ShipmentPicker')>('@/components/views/ShipmentPicker')
  return { ...actual, useToolShipments: () => h.list }
})
vi.mock('@/components/shipment/records', async () => {
  const actual = await vi.importActual<typeof import('@/components/shipment/records')>('@/components/shipment/records')
  return { ...actual, loadInvoicesFor: h.loadInvoicesFor }
})

vi.mock('@/lib/api', () => ({
  reviewExportContract,
  reviewDocuments: vi.fn(),
}))

import { reviewDocuments } from '@/lib/api'
import { ContractReview, ContractReviewForShipment } from './ContractReview'
import { DocumentReview, DocumentReviewForShipment } from './DocumentReview'

const profile = { companyName: 'Acme Exports' } as never

const CONTRACT_RESULT = {
  verdict: 'review',
  risk_score: 40,
  contract_type_detected: 'sale_contract',
  summary: 'Looks fine overall.',
  red_flags: [],
  key_terms: [],
  missing_provisions: [],
  negotiability: [],
  protective_clauses: [{ name: 'Advance payment clause', purpose: 'Protect proceeds', language: 'Buyer shall pay 30% in advance.' }],
  rbi_fema_flags: [],
  incoterms_notes: null,
}

async function uploadFile(container: HTMLElement, name: string) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File(['x'], name, { type: 'application/pdf' })
  fireEvent.change(input, { target: { files: [file] } })
}

beforeEach(() => {
  reviewExportContract.mockReset()
})

describe('ContractReview without emoji', () => {
  it('keeps the empty state text with no decorative glyph', () => {
    render(<ContractReview />)
    expect(screen.getByText('Protect your export proceeds before you sign')).toBeInTheDocument()
    expect(screen.getByText(/Paste contract text or upload an image/)).toBeInTheDocument()
  })

  it('the uploaded-file remove button is a labelled lucide X', async () => {
    const { container } = render(<ContractReview />)
    fireEvent.click(screen.getByRole('button', { name: 'Upload file' }))
    await uploadFile(container, 'contract.pdf')
    const remove = await screen.findByRole('button', { name: 'Remove file' })
    expect(remove.querySelector('svg.lucide-x')).not.toBeNull()
    expect(remove.textContent).toBe('')
    fireEvent.click(remove)
    expect(screen.queryByRole('button', { name: 'Remove file' })).toBeNull()
  })

  it('the third tab reads "Protect Me (n)" and Copy shows a lucide Check beside the word Copied', async () => {
    reviewExportContract.mockResolvedValue(CONTRACT_RESULT)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    render(<ContractReview />)
    fireEvent.change(screen.getByPlaceholderText(/Paste the contract text here/), {
      target: { value: 'This export sale contract is long enough to pass the fifty character minimum.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Review contract' }))

    const tab = await screen.findByRole('tab', { name: 'Protect me (1)' })
    expect(tab.textContent).toBe('Protect me (1)')
    fireEvent.click(tab)

    const copy = await screen.findByRole('button', { name: 'Copy' })
    expect(copy.querySelector('svg.lucide-check')).toBeNull()
    fireEvent.click(copy)

    const copied = await screen.findByRole('button', { name: /Copied/ })
    await waitFor(() => expect(copied.querySelector('svg.lucide-check')).not.toBeNull())
    expect(copied.textContent).toBe('Copied')
    expect(writeText).toHaveBeenCalledWith('Buyer shall pay 30% in advance.')
  })
})

describe('DocumentReview without emoji', () => {
  const props = { companyProfile: profile, selectedProduct: 'steel', selectedCountries: ['EU'] as const }

  it('keeps the empty state and the protection note text with no decorative glyph', () => {
    render(<DocumentReview {...props} />)
    expect(screen.getByText('Drop documents here or click to upload')).toBeInTheDocument()
    expect(screen.getByText('One rejected shipment costs ₹2–15 lakh')).toBeInTheDocument()
  })

  it.each([
    ['commercial-invoice.pdf', 'lucide-file-text'],
    ['packing-list.pdf', 'lucide-package'],
    ['shipping-bill.pdf', 'lucide-ship'],
    ['notes.pdf', 'lucide-file'],
  ])('a row for %s shows %s beside its name', async (fileName, iconClass) => {
    const { container } = render(<DocumentReview {...props} />)
    await uploadFile(container, fileName)
    await screen.findByText(fileName)
    const icon = screen.getByTestId('doc-type-icon').querySelector('svg') as SVGElement
    expect(icon.classList.contains(iconClass)).toBe(true)
    expect(icon.getAttribute('width')).toBe('16')
  })
})

// ---------------------------------------------------------------------------
// 02.6-01 task 3: characterisation before the 02.6 restyle. Cases labelled
// 'known gap (02.6-NN)' pin today's behaviour that plan NN deliberately changes.
// ---------------------------------------------------------------------------

const LONG_TEXT = 'This export sale contract is long enough to pass the fifty character minimum.'

const RICH_RESULT = {
  verdict: 'review',
  risk_score: 40,
  contract_type_detected: 'sale_contract',
  summary: 'Mixed contract.',
  red_flags: [{ severity: 'critical', clause: 'Payment terms', current_text: 'Payment within 180 days', risk: 'Beyond the FEMA realisation period.' }],
  key_terms: [{ term: 'Incoterm', value: 'FOB Mumbai', market_standard: 'FOB or CIF is usual', rating: 'favourable' }],
  missing_provisions: [{ importance: 'critical', provision: 'Force majeure', why: 'No relief if a port closes.', suggested_language: 'Neither party is liable for events beyond control.' }],
  negotiability: [{ clause: 'Late payment', current: 'No interest', suggested_change: '1.5% per month', realistic: 'high', reason: 'Common in the trade.' }],
  protective_clauses: [{ name: 'Advance payment clause', purpose: 'Protect proceeds', language: 'Buyer shall pay 30% in advance.' }],
  rbi_fema_flags: ['Repatriate proceeds within 9 months'],
  incoterms_notes: 'FOB suits a buyer-nominated carrier.',
}

async function runContract(result: unknown, selectedCountries: readonly string[] = ['EU']) {
  if (result !== undefined) reviewExportContract.mockResolvedValue(result)
  const utils = render(<ContractReview selectedCountries={selectedCountries} />)
  fireEvent.change(screen.getByPlaceholderText(/Paste the contract text here/), { target: { value: LONG_TEXT } })
  fireEvent.click(screen.getByRole('button', { name: 'Review contract' }))
  await waitFor(() => expect(reviewExportContract).toHaveBeenCalled())
  return utils
}

describe('Characterisation before the 02.6 restyle (Contract review)', () => {
  beforeEach(() => {
    reviewExportContract.mockReset()
  })

  it('the review button needs more than 50 trimmed characters', () => {
    render(<ContractReview />)
    const box = screen.getByPlaceholderText(/Paste the contract text here/)
    const button = screen.getByRole('button', { name: 'Review contract' })
    expect(button).toBeDisabled()
    fireEvent.change(box, { target: { value: 'a'.repeat(50) } })
    expect(button).toBeDisabled()
    fireEvent.change(box, { target: { value: 'a'.repeat(50) + '    ' } })
    expect(button).toBeDisabled()
    fireEvent.change(box, { target: { value: 'a'.repeat(51) } })
    expect(button).toBeEnabled()
  })

  it('an uploaded file enables the button and the upload payload carries the data URL and file name', async () => {
    reviewExportContract.mockResolvedValue(CONTRACT_RESULT)
    const { container } = render(<ContractReview selectedCountries={['EU']} />)
    fireEvent.click(screen.getByRole('button', { name: 'Upload file' }))
    expect(screen.getByRole('button', { name: 'Review contract' })).toBeDisabled()
    await uploadFile(container, 'contract.pdf')
    await screen.findByRole('button', { name: 'Remove file' })
    fireEvent.click(screen.getByRole('button', { name: 'Review contract' }))
    await waitFor(() => expect(reviewExportContract).toHaveBeenCalledTimes(1))
    expect(reviewExportContract).toHaveBeenCalledWith({
      contractText: undefined,
      base64: expect.stringMatching(/^data:/),
      fileName: 'contract.pdf',
      contractType: 'sale_contract',
      partyPosition: 'exporter',
      counterpartyCountry: 'EU',
    })
  })

  it('text mode sends the defaults, then the chosen options with the counterparty cleared', async () => {
    reviewExportContract.mockResolvedValue(CONTRACT_RESULT)
    render(<ContractReview selectedCountries={['EU']} />)
    fireEvent.change(screen.getByPlaceholderText(/Paste the contract text here/), { target: { value: LONG_TEXT } })
    fireEvent.click(screen.getByRole('button', { name: 'Review contract' }))
    await waitFor(() => expect(reviewExportContract).toHaveBeenCalledTimes(1))
    expect(reviewExportContract).toHaveBeenLastCalledWith({
      contractText: LONG_TEXT,
      base64: undefined,
      fileName: undefined,
      contractType: 'sale_contract',
      partyPosition: 'exporter',
      counterpartyCountry: 'EU',
    })
    const [typeSelect, positionSelect] = screen.getAllByRole('combobox')
    fireEvent.change(typeSelect, { target: { value: 'letter_of_credit' } })
    fireEvent.change(positionSelect, { target: { value: 'buyer' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. UAE, USA, Germany'), { target: { value: '' } })
    fireEvent.change(screen.getByPlaceholderText(/Paste the contract text here/), { target: { value: LONG_TEXT } })
    fireEvent.click(screen.getByRole('button', { name: 'Review contract' }))
    await waitFor(() => expect(reviewExportContract).toHaveBeenCalledTimes(2))
    expect(reviewExportContract).toHaveBeenLastCalledWith({
      contractText: LONG_TEXT,
      base64: undefined,
      fileName: undefined,
      contractType: 'letter_of_credit',
      partyPosition: 'buyer',
      counterpartyCountry: undefined,
    })
  })

  it('a rejected review shows the fixed sentence, never the raw message, and logs the error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const boom = new Error('quota')
    reviewExportContract.mockRejectedValue(boom)
    const first = await runContract(undefined)
    expect(await screen.findByRole('alert')).toHaveTextContent('Review failed - please try again')
    expect(screen.queryByText('quota')).toBeNull()
    expect(log).toHaveBeenCalledWith(expect.anything(), boom)
    first.unmount()

    reviewExportContract.mockReset()
    reviewExportContract.mockRejectedValue('nope')
    await runContract(undefined)
    expect(await screen.findByRole('alert')).toHaveTextContent('Review failed - please try again')
    log.mockRestore()
  })

  it('an unreadable file shows the fixed message, logs, and adds no file row', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const spy = vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      queueMicrotask(() => this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>))
    })
    const { container } = render(<ContractReview />)
    fireEvent.click(screen.getByRole('button', { name: 'Upload file' }))
    await uploadFile(container, 'contract.pdf')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read that file. Try another one.')
    expect(log).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Remove file' })).toBeNull()
    spy.mockRestore()
    log.mockRestore()
  })

  it('the mode buttons are pressed toggles in a group named Contract input, and upload mode has one file input', () => {
    const { container } = render(<ContractReview />)
    expect(screen.getByRole('group', { name: 'Contract input' })).toBeInTheDocument()
    const paste = screen.getByRole('button', { name: 'Paste text' })
    const upload = screen.getByRole('button', { name: 'Upload file' })
    expect(paste).toHaveAttribute('aria-pressed', 'true')
    expect(upload).toHaveAttribute('aria-pressed', 'false')
    expect(container.querySelectorAll('input[type="file"]')).toHaveLength(0)
    fireEvent.click(upload)
    expect(upload).toHaveAttribute('aria-pressed', 'true')
    expect(container.querySelectorAll('input[type="file"]')).toHaveLength(1)
  })

  it('the fields are labelled and the counterparty is prefilled', () => {
    render(<ContractReview selectedCountries={['EU']} />)
    expect(screen.getByLabelText('Contract type')).toBeInTheDocument()
    expect(screen.getByLabelText('Your position')).toBeInTheDocument()
    expect(screen.getByLabelText('Counterparty country')).toHaveValue('EU')
  })

  it('shows one h1 with the subtitle, no h2 title', () => {
    render(<ContractReview />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Contract Review')
    expect(screen.getByText(/AI review tailored to Indian export law/)).toBeInTheDocument()
    expect(screen.queryByText('Export Contract Review')).toBeNull()
  })

  it('while reviewing, a busy loading area shows and the button reads Reviewing…', async () => {
    reviewExportContract.mockReturnValue(new Promise(() => {}))
    const { container } = render(<ContractReview />)
    fireEvent.change(screen.getByPlaceholderText(/Paste the contract text here/), { target: { value: LONG_TEXT } })
    fireEvent.click(screen.getByRole('button', { name: 'Review contract' }))
    await screen.findByText('Reviewing…')
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
  })

  it('a Copy that is rejected keeps the label Copy and logs', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await runContract(RICH_RESULT)
    fireEvent.click(await screen.findByRole('tab', { name: 'Protect me (1)' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }))
    await waitFor(() => expect(log).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    log.mockRestore()
  })

  it('typing after a result hides the verdict and any error', async () => {
    await runContract(CONTRACT_RESULT)
    expect(await screen.findByText('Review needed')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/Paste the contract text here/), { target: { value: LONG_TEXT + ' more' } })
    expect(screen.queryByText('Review needed')).toBeNull()

    reviewExportContract.mockReset()
    reviewExportContract.mockRejectedValue(new Error('boom'))
    fireEvent.click(screen.getByRole('button', { name: 'Review contract' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/Paste the contract text here/), { target: { value: LONG_TEXT + ' again' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['clear', 'Clear to sign'],
    ['review', 'Review needed'],
    ['risky', 'Do not sign'],
  ])('verdict %s reads %s', async (verdict, label) => {
    await runContract({ ...CONTRACT_RESULT, verdict })
    expect(await screen.findByText(label)).toBeInTheDocument()
  })

  it('shows the count badges, score line, detected type, RBI/FEMA list and INCOTERMS note', async () => {
    await runContract({
      ...RICH_RESULT,
      red_flags: [
        { severity: 'critical', clause: 'A', current_text: '', risk: 'r1' },
        { severity: 'high', clause: 'B', current_text: '', risk: 'r2' },
        { severity: 'high', clause: 'C', current_text: '', risk: 'r3' },
      ],
    })
    expect(await screen.findByText('1 critical')).toBeInTheDocument()
    expect(screen.getByText('2 high-risk')).toBeInTheDocument()
    expect(screen.getByText('1 RBI/FEMA')).toBeInTheDocument()
    expect(screen.queryByText('No red flags')).toBeNull()
    expect(screen.getByText('40/100').parentElement?.textContent).toBe('Risk score: 40/100')
    expect(screen.getByText('sale_contract').parentElement?.textContent).toBe('Detected: sale_contract')
    expect(screen.getByText('Repatriate proceeds within 9 months')).toBeInTheDocument()
    expect(screen.getByText('FOB suits a buyer-nominated carrier.')).toBeInTheDocument()
  })

  it('the flag section headings read RBI / FEMA compliance flags and INCOTERMS analysis', async () => {
    await runContract(RICH_RESULT)
    expect(await screen.findByText('RBI / FEMA compliance flags')).toBeInTheDocument()
    expect(screen.getByText('INCOTERMS analysis')).toBeInTheDocument()
  })

  it('an empty red flag list shows No red flags', async () => {
    await runContract(CONTRACT_RESULT)
    expect(await screen.findByText('No red flags')).toBeInTheDocument()
  })

  it('the tab labels carry counts and are tabs', async () => {
    await runContract(RICH_RESULT)
    for (const name of ['Red flags (1)', 'Key terms (1)', 'Missing provisions (1)', 'Negotiate (1)', 'Protect me (1)']) {
      expect(await screen.findByRole('tab', { name })).toBeInTheDocument()
    }
  })

  it('each tab shows its own content', async () => {
    await runContract(RICH_RESULT)
    await screen.findByText('Payment terms')
    expect(screen.getByText('Payment within 180 days')).toBeVisible()
    expect(screen.getByText('Beyond the FEMA realisation period.')).toBeVisible()

    fireEvent.click(screen.getByText(/key terms \(\d+\)/i))
    for (const t of ['Incoterm', 'FOB Mumbai', 'FOB or CIF is usual', 'Favourable']) expect(screen.getByText(t)).toBeVisible()

    fireEvent.click(screen.getByText(/missing provisions \(\d+\)/i))
    for (const t of ['Force majeure', 'No relief if a port closes.', 'Neither party is liable for events beyond control.']) expect(screen.getByText(t)).toBeVisible()

    fireEvent.click(screen.getByText(/negotiate \(\d+\)/i))
    for (const t of ['Late payment', 'No interest', '1.5% per month', 'Common in the trade.', 'high chance']) expect(screen.getByText(t)).toBeVisible()

    fireEvent.click(screen.getByText(/protect me \(\d+\)/i))
    for (const t of ['Advance payment clause', 'Protect proceeds', 'Buyer shall pay 30% in advance.']) expect(screen.getByText(t)).toBeVisible()
  })

  it('every empty array shows its sentence, and a missing protective_clauses reads (0)', async () => {
    const { protective_clauses: _omit, ...withoutProtect } = CONTRACT_RESULT
    void _omit
    await runContract(withoutProtect)
    expect(await screen.findByText('No red flags identified.')).toBeInTheDocument()
    fireEvent.click(screen.getByText(/key terms \(\d+\)/i))
    expect(screen.getByText('No key terms extracted.')).toBeInTheDocument()
    fireEvent.click(screen.getByText(/missing provisions \(\d+\)/i))
    expect(screen.getByText('No missing provisions identified.')).toBeInTheDocument()
    fireEvent.click(screen.getByText(/negotiate \(\d+\)/i))
    expect(screen.getByText('No negotiation suggestions.')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Protect me (0)'))
    expect(screen.getByText('No protective clauses generated.')).toBeInTheDocument()
  })

  it('the empty state is absent while loading and when a result shows, and lists six topics', async () => {
    const { unmount } = render(<ContractReview />)
    for (const t of ['Export realisation period', 'LC soft clauses', 'INCOTERMS 2020', 'DGFT obligations', 'Arbitration risk', 'Force majeure']) {
      expect(screen.getByText(t)).toBeInTheDocument()
    }
    unmount()

    let resolve: (v: unknown) => void = () => {}
    reviewExportContract.mockReturnValue(new Promise(r => { resolve = r }))
    render(<ContractReview />)
    fireEvent.change(screen.getByPlaceholderText(/Paste the contract text here/), { target: { value: LONG_TEXT } })
    fireEvent.click(screen.getByRole('button', { name: 'Review contract' }))
    await screen.findByText('Reviewing…')
    expect(screen.queryByText('Protect your export proceeds before you sign')).toBeNull()
    resolve(CONTRACT_RESULT)
    await screen.findByText('Review needed')
    expect(screen.queryByText('Protect your export proceeds before you sign')).toBeNull()
  })
})

const DOCUMENT_RESULT = {
  verdict: 'flag',
  score: 55,
  summary: 'Two documents disagree.',
  issues: [
    { severity: 'critical', field: 'Invoice value', finding: 'Value differs from the shipping bill.', fix: 'Align the invoice value.' },
    { severity: 'warning', field: 'HS code', finding: 'Code is only six digits.', fix: 'Use the eight digit code.' },
    { severity: 'info', field: 'Marks', finding: 'Marks are missing.', fix: 'Add shipping marks.' },
  ],
}

function pickFiles(container: HTMLElement, files: File[]) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files } })
}

const pdf = (name: string, size = 1) => new File(['x'.repeat(size)], name, { type: 'application/pdf' })

describe('Characterisation before the 02.6 restyle (Document review)', () => {
  const props = { companyProfile: profile, selectedProduct: 'steel', selectedCountries: ['EU'] as const }
  const mockedReview = vi.mocked(reviewDocuments)

  beforeEach(() => {
    mockedReview.mockReset()
  })

  async function addAndReview(name: string, extra?: { selectedProduct?: string }) {
    mockedReview.mockResolvedValue(DOCUMENT_RESULT as never)
    const utils = render(<DocumentReview {...props} {...extra} />)
    pickFiles(utils.container, [pdf(name)])
    await screen.findByText(name)
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    await waitFor(() => expect(mockedReview).toHaveBeenCalled())
    return utils
  }

  it('sends the documents and the options, with the HS code only when typed', async () => {
    await addAndReview('invoice-1.pdf')
    expect(mockedReview).toHaveBeenLastCalledWith(
      [{ name: 'invoice-1.pdf', base64: expect.stringMatching(/^data:/), type: 'invoice' }],
      { hsCode: undefined, destinationCountry: 'EU', product: 'steel' },
    )
    fireEvent.change(screen.getByPlaceholderText('e.g. 7208.51'), { target: { value: '7208.51' } })
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    await waitFor(() => expect(mockedReview).toHaveBeenCalledTimes(2))
    expect(mockedReview.mock.calls[1][1]).toEqual({ hsCode: '7208.51', destinationCountry: 'EU', product: 'steel' })
  })

  it('sends product undefined when none is selected', async () => {
    await addAndReview('invoice-1.pdf', { selectedProduct: '' })
    expect(mockedReview.mock.calls[0][1]).toEqual({ hsCode: undefined, destinationCountry: 'EU', product: undefined })
  })

  it.each([
    ['invoice-1.pdf', 'invoice'],
    ['inv2.pdf', 'invoice'],
    ['packing.pdf', 'packing_list'],
    ['pack-1.png', 'packing_list'],
    ['shipping-bill.pdf', 'shipping_bill'],
    ['bill.pdf', 'shipping_bill'],
    ['sb1.pdf', 'shipping_bill'],
    ['notes.pdf', 'other'],
    ['invoice-packing.pdf', 'invoice'],
  ])('%s is detected as %s', async (name, type) => {
    await addAndReview(name)
    expect(mockedReview.mock.calls[0][0][0].type).toBe(type)
  })

  it('changing a row type changes the type sent', async () => {
    mockedReview.mockResolvedValue(DOCUMENT_RESULT as never)
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('notes.pdf')])
    await screen.findByText('notes.pdf')
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'packing_list' } })
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    await waitFor(() => expect(mockedReview).toHaveBeenCalled())
    expect(mockedReview.mock.calls[0][0][0].type).toBe('packing_list')
  })

  it('keeps at most five rows across picks', async () => {
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, ['a', 'b', 'c', 'd', 'e', 'f'].map(n => pdf(`${n}.pdf`)))
    await waitFor(() => expect(screen.getAllByTestId('doc-type-icon')).toHaveLength(5))
    expect(screen.queryByText('f.pdf')).toBeNull()
  })

  it('a second pick fills up to five', async () => {
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, ['a', 'b', 'c'].map(n => pdf(`${n}.pdf`)))
    await waitFor(() => expect(screen.getAllByTestId('doc-type-icon')).toHaveLength(3))
    pickFiles(container, ['d', 'e', 'f'].map(n => pdf(`${n}.pdf`)))
    await waitFor(() => expect(screen.getAllByTestId('doc-type-icon')).toHaveLength(5))
  })

  it('Remove document removes its row', async () => {
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('a.pdf'), pdf('b.pdf')])
    await waitFor(() => expect(screen.getAllByTestId('doc-type-icon')).toHaveLength(2))
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove document' })[0])
    expect(screen.queryByText('a.pdf')).toBeNull()
    expect(screen.getByText('b.pdf')).toBeInTheDocument()
  })

  it.each([
    [512, '512 B'],
    [1536, '1.5 KB'],
    [1024 * 1024, '1.0 MB'],
  ])('a %i byte file prints %s', async (size, label) => {
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('big.pdf', size)])
    expect(await screen.findByText(label)).toBeInTheDocument()
  })

  it('the button reads Review documents (disabled), Review 1 document, Review 2 documents', async () => {
    const { container } = render(<DocumentReview {...props} />)
    expect(screen.getByRole('button', { name: 'Review documents' })).toBeDisabled()
    pickFiles(container, [pdf('a.pdf')])
    expect(await screen.findByRole('button', { name: 'Review 1 document' })).toBeEnabled()
    pickFiles(container, [pdf('b.pdf')])
    expect(await screen.findByRole('button', { name: 'Review 2 documents' })).toBeEnabled()
  })

  it('a rejected review shows the fixed sentence, logs the real error and clears on the next review', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockedReview.mockRejectedValue(new Error('quota'))
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('a.pdf')])
    await screen.findByText('a.pdf')
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    expect((await screen.findByRole('alert')).textContent).toContain('Review failed - please try again')
    expect(screen.queryByText('quota')).toBeNull()
    expect(spy).toHaveBeenCalled()
    mockedReview.mockRejectedValue('nope')
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    expect((await screen.findByRole('alert')).textContent).toContain('Review failed - please try again')
    mockedReview.mockResolvedValue(DOCUMENT_RESULT as never)
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    await screen.findByText('Review needed')
    expect(screen.queryByRole('alert')).toBeNull()
    spy.mockRestore()
  })

  it('an unreadable file shows the fixed sentence, logs the error and adds no row', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const read = vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      queueMicrotask(() => this.onerror?.(new ProgressEvent('error') as never))
    })
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('a.pdf')])
    expect((await screen.findByRole('alert')).textContent).toContain('Could not read that file. Try another one.')
    expect(spy).toHaveBeenCalled()
    expect(screen.queryAllByTestId('doc-type-icon')).toHaveLength(0)
    read.mockRestore()
    spy.mockRestore()
  })

  it('the dropzone is a button that opens the only file input, and a remove moves focus to it', async () => {
    const { container } = render(<DocumentReview {...props} />)
    const drop = screen.getByRole('button', { name: /Drop documents here or click to upload/ })
    expect(drop.getAttribute('type')).toBe('button')
    expect(screen.getByText('Invoice, Packing List, Shipping Bill - PNG, JPG, PDF - Max 5 files')).toBeInTheDocument()
    const inputs = container.querySelectorAll('input[type="file"]')
    expect(inputs).toHaveLength(1)
    expect(inputs[0].getAttribute('aria-label')).toBe('Upload documents')
    expect(inputs[0].hasAttribute('multiple')).toBe(true)
    expect(inputs[0].getAttribute('accept')).toBe('image/*,.pdf')
    const click = vi.spyOn(inputs[0] as HTMLInputElement, 'click')
    fireEvent.click(drop)
    expect(click).toHaveBeenCalled()
    pickFiles(container, [pdf('a.pdf')])
    await screen.findByText('a.pdf')
    fireEvent.click(screen.getByRole('button', { name: 'Remove document' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /Drop documents here or click to upload/ })))
  })

  it('each row has a labelled type select, and the HS code field is labelled', async () => {
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('a.pdf')])
    await screen.findByText('a.pdf')
    expect(screen.getByRole('combobox', { name: 'Document type' })).toBeInTheDocument()
    expect(screen.getByLabelText('HS code (optional)')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(1)
  })

  it('has one h1, the owner subtitle, one primary button and no old title or width wrapper', async () => {
    const { container } = render(<DocumentReview {...props} />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Document Review')
    expect(screen.queryByRole('heading', { level: 2, name: 'Document Review' })).toBeNull()
    expect(screen.getByText('Upload your commercial invoice, packing list, and shipping bill draft — Claude reviews all three for mismatches and missing fields before customs.')).toBeInTheDocument()
    expect(container.querySelectorAll('[data-variant="primary"]')).toHaveLength(1)
    pickFiles(container, [pdf('a.pdf')])
    await screen.findByText('a.pdf')
    expect(container.querySelectorAll('[data-variant="primary"]')).toHaveLength(1)
  })

  it('shows loading rows and a busy primary while the review runs', async () => {
    let finish: (v: never) => void = () => {}
    mockedReview.mockReturnValue(new Promise(r => { finish = r as never }) as never)
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('a.pdf')])
    await screen.findByText('a.pdf')
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    expect(await screen.findByRole('button', { name: /Reviewing/ })).toBeDisabled()
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    finish(DOCUMENT_RESULT as never)
    await screen.findByText('Review needed')
  })

  it.each([
    ['pass', 'Clear to ship', 'success'],
    ['flag', 'Review needed', 'warning'],
    ['fail', 'Do not ship', 'danger'],
  ])('verdict %s reads %s with the %s tone', async (verdict, label, tone) => {
    mockedReview.mockResolvedValue({ ...DOCUMENT_RESULT, verdict } as never)
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('a.pdf')])
    await screen.findByText('a.pdf')
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    const badge = await screen.findByText(label)
    expect(badge.getAttribute('data-variant')).toBe(tone)
    expect(screen.getByRole('region', { name: 'Review result' })).toBeInTheDocument()
  })

  it('shows the count badges, score and issue rows with sentence-case severities', async () => {
    await addAndReview('a.pdf')
    expect(await screen.findByText('1 critical')).toBeInTheDocument()
    expect(screen.getByText('1 warning').getAttribute('data-variant')).toBe('warning')
    expect(screen.queryByText('No issues found')).toBeNull()
    expect(screen.getByText('55/100').parentElement?.textContent).toBe('Risk score: 55/100')
    expect(screen.getByRole('heading', { level: 2, name: 'Issues' })).toBeInTheDocument()
    expect(screen.getByText('Critical').getAttribute('data-variant')).toBe('danger')
    expect(screen.getByText('Warning').getAttribute('data-variant')).toBe('warning')
    expect(screen.getByText('Info').getAttribute('data-variant')).toBe('neutral')
    for (const t of ['Invoice value', 'Value differs from the shipping bill.', 'Align the invoice value.', 'HS code', 'Marks']) {
      expect(screen.getByText(t)).toBeInTheDocument()
    }
    expect(screen.getAllByText('Fix:')).toHaveLength(3)
    expect(screen.queryByText(/^Detected:/)).toBeNull()
  })

  it('pluralises warnings', async () => {
    mockedReview.mockResolvedValue({ ...DOCUMENT_RESULT, issues: [DOCUMENT_RESULT.issues[1], DOCUMENT_RESULT.issues[1]] } as never)
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('a.pdf')])
    await screen.findByText('a.pdf')
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    expect(await screen.findByText('2 warnings')).toBeInTheDocument()
  })

  it('an empty issue list shows No issues found', async () => {
    mockedReview.mockResolvedValue({ ...DOCUMENT_RESULT, verdict: 'pass', issues: [] } as never)
    const { container } = render(<DocumentReview {...props} />)
    pickFiles(container, [pdf('a.pdf')])
    await screen.findByText('a.pdf')
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    expect(await screen.findByText('No issues found')).toBeInTheDocument()
  })

  it('the empty hint is present with no documents and absent once one is added and when a result shows', async () => {
    const { container } = render(<DocumentReview {...props} />)
    expect(screen.getByText('One rejected shipment costs ₹2–15 lakh')).toBeInTheDocument()
    pickFiles(container, [pdf('a.pdf')])
    await screen.findByText('a.pdf')
    expect(screen.queryByText('One rejected shipment costs ₹2–15 lakh')).toBeNull()
    mockedReview.mockResolvedValue(DOCUMENT_RESULT as never)
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    await screen.findByText('Review needed')
    expect(screen.queryByText('One rejected shipment costs ₹2–15 lakh')).toBeNull()
  })
})

// 08-06 (D-05, D-06, D-08): Document review and Contract review start from a picked shipment.
describe('Document and Contract review from a picked shipment', () => {
  const ROW = (over: Record<string, unknown> = {}) => ({
    id: 'rs-1', name: 'Steel to Hamburg', date: '2026-09-01', date_source: 'entered', shipping_bill_no: null, hs_code: '72081000',
    shipment_value: null, value_currency: null, status: 'pending', product: 'steel', country: 'EU', buyer_name: 'Muller Stahl GmbH', buyer_id: null,
    ...over,
  })
  const inv = (id: string, number: string, buyerCountry: string | null): InvoiceDocument =>
    invoiceDocumentFromRows(
      { id, kind: 'commercial', status: 'issued', invoice_number: number, currency: 'USD', buyer_country: buyerCountry },
      [{ invoice_id: id, line_no: 1, hs_code: '72081000', quantity: 1, unit_price: 100, amount: 100 }],
    )
  const at = (url: string, ui: React.ReactElement) => render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>)

  beforeEach(() => {
    h.list = { shipments: [ROW()], loadFailed: false, loading: false }
    h.loadInvoicesFor.mockReset()
    h.loadInvoicesFor.mockResolvedValue([inv('i-1', 'INV-12', 'Germany')])
    vi.mocked(reviewDocuments).mockReset()
  })

  it('Document review with no shipments says Add a shipment first and shows no upload form', () => {
    h.list = { shipments: [], loadFailed: false, loading: false }
    at('/doc-review', <DocumentReviewForShipment companyId="co-1" companyProfile={profile} />)
    expect(screen.getByText('Add a shipment first')).toBeInTheDocument()
    expect(screen.queryByText('Upload documents')).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('Document review sends the picked shipment product and destination, not the global settings', async () => {
    vi.mocked(reviewDocuments).mockResolvedValue(DOCUMENT_RESULT as never)
    const { container } = at('/doc-review?shipment=rs-1', <DocumentReviewForShipment companyId="co-1" companyProfile={profile} />)
    await screen.findByRole('heading', { level: 2, name: 'Upload documents' })
    pickFiles(container, [pdf('invoice-1.pdf')])
    await screen.findByText('invoice-1.pdf')
    fireEvent.click(screen.getByRole('button', { name: /Review 1 document/ }))
    await waitFor(() => expect(reviewDocuments).toHaveBeenCalled())
    expect(vi.mocked(reviewDocuments).mock.calls[0][1]).toEqual({ hsCode: undefined, destinationCountry: 'EU', product: 'steel' })
  })

  it('Contract review sets the counterparty country from the invoice buyer country', async () => {
    at('/contract-review?shipment=rs-1', <ContractReviewForShipment companyId="co-1" />)
    expect(await screen.findByLabelText('Counterparty country')).toHaveValue('Germany')
  })

  it('Contract review asks which buyer country when the invoices name several', async () => {
    h.loadInvoicesFor.mockResolvedValue([inv('i-1', 'INV-12', 'Germany'), inv('i-2', 'INV-13', 'France')])
    at('/contract-review?shipment=rs-1', <ContractReviewForShipment companyId="co-1" />)
    const choice = await screen.findByRole('combobox', { name: 'Buyer country' })
    expect(screen.queryByLabelText('Counterparty country')).toBeNull()
    await userEvent.selectOptions(choice, 'France')
    expect(await screen.findByLabelText('Counterparty country')).toHaveValue('France')
  })

  it('Contract review leaves the counterparty empty for the person to type when no country is known, with no default', async () => {
    h.list = { shipments: [ROW({ country: null })], loadFailed: false, loading: false }
    h.loadInvoicesFor.mockResolvedValue([inv('i-1', 'INV-12', null)])
    at('/contract-review?shipment=rs-1', <ContractReviewForShipment companyId="co-1" />)
    expect(await screen.findByLabelText('Counterparty country')).toHaveValue('')
  })

  it('Contract review keeps its one h1 over the picker', () => {
    at('/contract-review', <ContractReviewForShipment companyId="co-1" />)
    expect(screen.getAllByRole('heading', { level: 1 }).map(x => x.textContent)).toEqual(['Contract Review'])
    expect(screen.getByText('Pick a shipment to start')).toBeInTheDocument()
  })
})
