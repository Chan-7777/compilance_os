// Release B-2 plan 02.1-07 (D-17, D-11): Contract review and Document review carry no
// emoji. Meaningful glyphs became labelled lucide line icons; decorative ones were
// deleted. Wording, handlers and next steps are unchanged.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const { reviewExportContract } = vi.hoisted(() => ({ reviewExportContract: vi.fn() }))

vi.mock('@/lib/api', () => ({
  reviewExportContract,
  reviewDocuments: vi.fn(),
}))

import { ContractReview } from './ContractReview'
import { DocumentReview } from './DocumentReview'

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
    fireEvent.click(screen.getByRole('button', { name: 'Upload File' }))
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
    fireEvent.click(screen.getByRole('button', { name: 'Review Contract' }))

    const tab = await screen.findByRole('button', { name: 'Protect Me (1)' })
    expect(tab.textContent).toBe('Protect Me (1)')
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
