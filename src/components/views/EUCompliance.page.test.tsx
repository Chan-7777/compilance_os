import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { EUCompliance, EUComplianceForShipment } from './EUCompliance'
import { generateGSPStatement } from '@/lib/eu-documents'
import { invoiceDocumentFromRows, type InvoiceDocument } from '@/lib/invoice-documents'
import type { CompanyProfile, CountryCode } from '@/types'

// The standalone EU page reads the company's shipments and the picked shipment's invoices.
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

vi.mock('@/lib/eu-documents', () => ({
  generateEUDRDueDiligenceStatement: vi.fn(),
  generateGSPStatement: vi.fn().mockResolvedValue(undefined),
  generateREXDeclaration: vi.fn().mockResolvedValue(undefined),
}))

const profile = { name: 'Meridian Tubes & Alloys Pvt Ltd', size: 'small', iec: '0913045672' } as CompanyProfile
const renderPage = (countries: CountryCode[]) =>
  render(<EUCompliance companyProfile={profile} selectedProduct="Steel pipes" selectedCountries={countries} shipments={[]} />)

describe('EU Compliance page structure', () => {
  it('EU branch: one h1, the subtitle, an EU chip and two tabs', () => {
    renderPage(['EU'])
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s.map(h => h.textContent)).toEqual(['EU Compliance'])
    expect(screen.queryByRole('heading', { level: 2, name: 'EU Compliance' })).toBeNull()
    expect(screen.getByText('EU supply chain compliance tools and commercial document drafting for Indian exporters')).toBeTruthy()
    expect(screen.getByLabelText('European Union') ?? screen.getByTitle('European Union')).toBeTruthy()
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map(t => t.textContent)).toEqual(['Document drafting', 'Supply chain due diligence'])
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
  })

  it('non-EU branch: one h1, an empty state, no tabs, no button, no form', () => {
    renderPage(['UAE'])
    expect(screen.getAllByRole('heading', { level: 1 }).map(h => h.textContent)).toEqual(['EU Compliance'])
    expect(screen.getByRole('heading', { name: 'EU is not one of your markets' })).toBeTruthy()
    expect(screen.getByText('Add the European Union as a target market in Settings to unlock EU-specific compliance tools and document drafting.')).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

// 08-06 (D-05, D-06, OQ3): the standalone EU page starts from a picked open shipment to the EU.
const SHIP = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, name, date: '2026-09-01', date_source: 'entered', shipping_bill_no: null, hs_code: '61091000',
  shipment_value: null, value_currency: null, status: 'pending', product: 'textiles', country: 'EU',
  buyer_name: 'Muller Textil GmbH', buyer_id: null, edpms_closed_on: null, ...over,
})
const OPEN_EU = SHIP('s-eu', 'T-shirts to Hamburg')
const DONE_EU = SHIP('s-done', 'Old T-shirts to Lyon', { edpms_closed_on: '2026-12-01' })
const OPEN_US = SHIP('s-us', 'T-shirts to Texas', { country: 'US' })

function inv(id: string, number: string, currency: string, amount: number, date = '2026-09-01'): InvoiceDocument {
  return invoiceDocumentFromRows(
    { id, kind: 'commercial', status: 'issued', invoice_number: number, invoice_date: date, currency, buyer_country: 'EU' },
    [{ invoice_id: id, line_no: 1, hs_code: '61091000', quantity: 1, unit_price: amount, amount }],
  )
}

function renderStandalone(url = '/eu-compliance') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <EUComplianceForShipment companyId="co-1" companyProfile={profile} />
    </MemoryRouter>,
  )
}
const hsBoxes = () => screen.getAllByPlaceholderText('e.g. 6109.10') as HTMLInputElement[]

describe('EU Compliance standalone: picked shipment (08-06)', () => {
  afterEach(() => { vi.useRealTimers() })
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-06T06:30:00Z'))
    h.list = { shipments: [OPEN_EU, DONE_EU, OPEN_US], loadFailed: false, loading: false }
    h.loadInvoicesFor.mockReset()
    h.loadInvoicesFor.mockResolvedValue([inv('i-1', 'INV-12', 'USD', 45000)])
  })

  it('lists only open shipments to the EU', () => {
    renderStandalone()
    const names = within(screen.getByRole('combobox', { name: 'Shipment' })).getAllByRole('option').map(o => o.textContent ?? '')
    expect(names.filter(n => n.includes('T-shirts to Hamburg'))).toHaveLength(1)
    expect(names.some(n => n.includes('Old T-shirts'))).toBe(false)
    expect(names.some(n => n.includes('Texas'))).toBe(false)
    expect(screen.queryByRole('tablist')).toBeNull()
  })

  it('with no open EU shipment says so and shows nothing else, not the global markets setting', () => {
    h.list = { shipments: [DONE_EU, OPEN_US], loadFailed: false, loading: false }
    renderStandalone()
    expect(screen.getByText('No shipment to the EU yet')).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByText('EU is not one of your markets')).toBeNull()
  })

  it('keeps the page title as its one h1 over the picker, the empty state and the form', async () => {
    const { unmount } = renderStandalone()
    expect(screen.getAllByRole('heading', { level: 1 }).map(x => x.textContent)).toEqual(['EU Compliance'])
    unmount()
    renderStandalone('/eu-compliance?shipment=s-eu')
    await screen.findByRole('tablist')
    expect(screen.getAllByRole('heading', { level: 1 }).map(x => x.textContent)).toEqual(['EU Compliance'])
  })

  it('with no shipments at all says Add a shipment first and draws no form', () => {
    h.list = { shipments: [], loadFailed: false, loading: false }
    renderStandalone()
    expect(screen.getByText('Add a shipment first')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('a picked shipment fills the GSP and REX forms: HS, buyer, product, invoice number, date, amount and its own currency', async () => {
    renderStandalone('/eu-compliance?shipment=s-eu')
    await screen.findByRole('tablist')
    expect(hsBoxes().map(b => b.value)).toEqual(['61091000', '61091000'])
    expect((screen.getAllByLabelText('Buyer name')[0] as HTMLInputElement).value).toBe('Muller Textil GmbH')
    expect((screen.getAllByLabelText('Invoice number')[0] as HTMLInputElement).value).toBe('INV-12')
    expect((screen.getByTestId('gsp-shipment-value') as HTMLInputElement).value).toBe('45000')
    expect((screen.getByTestId('gsp-currency') as HTMLSelectElement).value).toBe('USD')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Generate GSP statement' })) })
    expect(generateGSPStatement).toHaveBeenCalledWith(expect.objectContaining({
      hsCode: '61091000', buyerName: 'Muller Textil GmbH', invoiceNumber: 'INV-12', invoiceDate: '2026-09-01',
      shipmentValue: 45000, currency: 'USD',
    }))
  })

  it('an invoice in a currency the forms do not list keeps that currency, never USD', async () => {
    h.loadInvoicesFor.mockResolvedValue([inv('i-2', 'INV-20', 'GBP', 8000)])
    renderStandalone('/eu-compliance?shipment=s-eu')
    await screen.findByRole('tablist')
    expect((screen.getByTestId('gsp-currency') as HTMLSelectElement).value).toBe('GBP')
    expect((screen.getByTestId('gsp-shipment-value') as HTMLInputElement).value).toBe('8000')
  })

  it('several invoices make the page ask which one before any form is drawn', async () => {
    h.loadInvoicesFor.mockResolvedValue([inv('i-1', 'INV-12', 'USD', 45000), inv('i-3', 'INV-13', 'EUR', 1000)])
    renderStandalone('/eu-compliance?shipment=s-eu')
    const choice = await screen.findByRole('combobox', { name: 'Invoice' })
    expect(screen.queryByRole('tablist')).toBeNull()
    await userEvent.selectOptions(choice, 'i-3')
    await screen.findByRole('tablist')
    expect((screen.getAllByLabelText('Invoice number')[0] as HTMLInputElement).value).toBe('INV-13')
    expect((screen.getByTestId('gsp-currency') as HTMLSelectElement).value).toBe('EUR')
  })

  it('a shipment with no invoice says No invoice yet and draws no form', async () => {
    h.loadInvoicesFor.mockResolvedValue([])
    renderStandalone('/eu-compliance?shipment=s-eu')
    expect(await screen.findByText('No invoice yet')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
