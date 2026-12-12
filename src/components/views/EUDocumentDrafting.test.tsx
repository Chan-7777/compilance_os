import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react'
import { generateGSPStatement, generateREXDeclaration } from '@/lib/eu-documents'
import { EUCompliance } from './EUCompliance'
import { setViewport, resetViewport } from '@/test/viewport'
import type { CompanyProfile, Shipment } from '@/types'

// 02.6-03: Document drafting on ds parts (panel, notes, tick, forms, guard).

vi.mock('@/lib/eu-documents', () => ({
  generateEUDRDueDiligenceStatement: vi.fn().mockResolvedValue(undefined),
  generateGSPStatement: vi.fn().mockResolvedValue(undefined),
  generateREXDeclaration: vi.fn().mockResolvedValue(undefined),
}))

const profile = { name: 'Meridian Tubes & Alloys Pvt Ltd', size: 'small', iec: '0913045672' } as CompanyProfile
const ship = (o: Partial<Shipment>): Shipment =>
  ({ id: 's1', name: 'MTA/EU/2620', product: 'Seamless pipes', country: 'EU', date: '2026-09-09', status: 'delivered', ...o }) as Shipment

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-06T06:30:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  resetViewport()
})

function renderPage(shipments: Shipment[] = []) {
  return render(<EUCompliance companyProfile={profile} selectedProduct="Steel pipes" selectedCountries={['EU']} shipments={shipments} />)
}
const hsInputs = () => screen.getAllByPlaceholderText('e.g. 6109.10')

describe('EU shipments panel on ds parts', () => {
  const two = [ship({ hsCode: '73043111' }), ship({ id: 's2', name: 'MTA/US/1', country: 'US', hsCode: '61091000' })]

  it('is a table with the three headers, name and HS in separate elements, US row filtered', () => {
    renderPage(two)
    const panel = within(screen.getByTestId('eu-gsp-shipments'))
    expect(panel.getByRole('table', { name: 'Your EU shipments: GSP status for India' })).toBeTruthy()
    for (const h of ['Shipment', 'Status', 'Action']) expect(panel.getByRole('columnheader', { name: h })).toBeTruthy()
    expect(panel.getByText('MTA/EU/2620')).toBeTruthy()
    expect(panel.getByText('HS 73043111')).toBeTruthy()
    expect(panel.queryByText('MTA/US/1')).toBeNull()
  })

  it('renders no panel for zero EU shipments', () => {
    renderPage([ship({ country: 'US' })])
    expect(screen.queryByTestId('eu-gsp-shipments')).toBeNull()
  })

  it.each([
    ['73043111', 'Suspended (S-15a)', 'danger'],
    ['72081000', 'Not a GSP product', 'neutral'],
    ['61091000', 'Not suspended: check Annex V', 'neutral'],
    [undefined, 'No HS code', 'neutral'],
  ])('tone of %s is %s', (hs, text, tone) => {
    renderPage([ship({ hsCode: hs })])
    const badge = within(screen.getByTestId('eu-gsp-shipments')).getByText(text)
    expect(badge.getAttribute('data-variant')).toBe(tone)
  })

  it('unconfirmed from 2027 is a warning', () => {
    vi.setSystemTime(new Date('2027-01-15T06:30:00Z'))
    renderPage([ship({ hsCode: '61091000' })])
    expect(within(screen.getByTestId('eu-gsp-shipments')).getByText('Unconfirmed').getAttribute('data-variant')).toBe('warning')
  })

  it('S-15a and Suspended each match one element; the note is only a title', () => {
    renderPage(two)
    const panel = within(screen.getByTestId('eu-gsp-shipments'))
    expect(panel.getAllByText(/S-15a/)).toHaveLength(1)
    expect(panel.getAllByText(/Suspended/)).toHaveLength(1)
    expect(screen.getByTestId('eu-gsp-shipments').querySelector('[title*="S-15a"]')).not.toBeNull()
  })

  it('at 390 each shipment is a card with one Use this shipment button', () => {
    setViewport(390)
    renderPage(two)
    const panel = within(screen.getByTestId('eu-gsp-shipments'))
    expect(panel.queryByRole('table')).toBeNull()
    expect(panel.getAllByRole('button', { name: 'Use this shipment: MTA/EU/2620' })).toHaveLength(1)
  })
})

describe('GSP note and acknowledgement tick on ds parts', () => {
  it('suspended code shows a role alert', () => {
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '7304.41' } })
    expect(screen.getAllByRole('alert').some(a => /suspended for India/.test(a.textContent ?? ''))).toBe(true)
  })

  it('unconfirmed code shows a status, not an alert', () => {
    vi.setSystemTime(new Date('2027-01-15T06:30:00Z'))
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '6109.10' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
  })

  it('under 2 digits shows nothing', () => {
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '7304.41' } })
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0)
    fireEvent.change(hsInputs()[0], { target: { value: '6' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('tick order is GSP then REX and enables the button', () => {
    vi.setSystemTime(new Date('2027-01-15T06:30:00Z'))
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '6109.10' } })
    const tick = screen.getAllByLabelText('I have read this note')[0] as HTMLInputElement
    expect(tick.type).toBe('checkbox')
    fireEvent.click(tick)
    expect((screen.getAllByRole('button', { name: /generate gsp statement/i })[0] as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('GSP and REX sections on ds fields', () => {
  const gspBtn = () => screen.getByRole('button', { name: /generate gsp statement/i }) as HTMLButtonElement
  const rexBtn = () => screen.getByRole('button', { name: /generate rex declaration/i }) as HTMLButtonElement
  const fill = (hs = '6109.10') => fireEvent.change(hsInputs()[0], { target: { value: hs } })

  it('finds every field by its label with the old values and placeholders', () => {
    renderPage()
    for (const l of ['Buyer name', 'Buyer country', 'Product description', 'HS code', 'Invoice number', 'Invoice date', 'Shipment value', 'Currency', 'Quantity', 'Unit', 'REX number', 'Origin criteria']) {
      expect(screen.getAllByLabelText(l).length).toBeGreaterThan(0)
    }
    expect(screen.getAllByLabelText('HS code')).toHaveLength(2)
    expect((screen.getByLabelText('Buyer country') as HTMLInputElement).value).toBe('EU')
    expect((screen.getByLabelText('Unit') as HTMLInputElement).value).toBe('pcs')
    expect(screen.getByPlaceholderText('e.g. ABC GmbH')).toBeTruthy()
    expect(screen.getByPlaceholderText('e.g. IN/REX/12345')).toBeTruthy()
  })

  it('a typed invoice date reaches the generator as ISO', async () => {
    renderPage()
    fill()
    fireEvent.change(screen.getAllByLabelText('Invoice date')[0], { target: { value: '10/09/2026' } })
    await act(async () => { fireEvent.click(gspBtn()) })
    expect((generateGSPStatement as ReturnType<typeof vi.fn>).mock.calls[0][0].invoiceDate).toBe('2026-09-10')
  })

  it('a half-typed GSP date refuses the click, shows the message and takes focus', async () => {
    renderPage()
    fill()
    const d = screen.getAllByLabelText('Invoice date')[0] as HTMLInputElement
    fireEvent.change(d, { target: { value: '10/09' } })
    fireEvent.blur(d)
    await act(async () => { fireEvent.click(gspBtn()) })
    expect(generateGSPStatement).not.toHaveBeenCalled()
    expect(screen.getByText('Enter a date as dd/mm/yyyy.')).toBeTruthy()
    expect(document.activeElement).toBe(d)
  })

  it('the REX form refuses a half-typed date the same way', async () => {
    renderPage()
    fireEvent.change(hsInputs()[1], { target: { value: '6109.10' } })
    const d = screen.getAllByLabelText('Invoice date')[1] as HTMLInputElement
    fireEvent.change(d, { target: { value: '10/09' } })
    fireEvent.blur(d)
    await act(async () => { fireEvent.click(rexBtn()) })
    expect(generateREXDeclaration).not.toHaveBeenCalled()
    expect(screen.getByText('Enter a date as dd/mm/yyyy.')).toBeTruthy()
    expect(document.activeElement).toBe(d)
  })

  it('a blocked status disables the buttons natively and shows the reason only then', () => {
    renderPage()
    expect(gspBtn().disabled).toBe(true)
    fill('7304.41')
    expect(gspBtn().disabled).toBe(true)
    expect(screen.getByTestId('gsp-block-reason')).toBeTruthy()
    fill('6109.10')
    expect(gspBtn().disabled).toBe(false)
    expect(screen.queryByTestId('gsp-block-reason')).toBeNull()
  })

  it('keeps aria-busy and Generating… until a deferred generator settles', async () => {
    let done!: () => void
    ;(generateGSPStatement as ReturnType<typeof vi.fn>).mockImplementationOnce(() => new Promise<void>(r => { done = r }))
    renderPage()
    fill()
    await act(async () => { fireEvent.click(gspBtn()) })
    const busy = () => within(screen.getByRole('region', { name: 'GSP statement on origin' })).getAllByRole('button').find(b => b.getAttribute('data-variant') === 'primary') as HTMLButtonElement
    expect(busy().getAttribute('aria-busy')).toBe('true')
    expect(busy().textContent).toContain('Generating…')
    await act(async () => { done() })
    await waitFor(() => expect(busy().getAttribute('aria-busy')).toBeNull())
  })

  it('each section holds exactly one primary button', () => {
    renderPage()
    const gsp = within(screen.getByRole('region', { name: 'GSP statement on origin' }))
    const rex = within(screen.getByRole('region', { name: "REX supplier's declaration" }))
    expect(gsp.getAllByRole('button').filter(b => b.getAttribute('data-variant') === 'primary')).toHaveLength(1)
    expect(rex.getAllByRole('button').filter(b => b.getAttribute('data-variant') === 'primary')).toHaveLength(1)
  })

  it('a thrown generator shows the fixed message, logs, and the button works again', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    ;(generateGSPStatement as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'))
    renderPage()
    fill()
    await act(async () => { fireEvent.click(gspBtn()) })
    expect(screen.getByRole('alert').textContent).toContain('Could not create the document. Try again.')
    expect(err).toHaveBeenCalled()
    expect(gspBtn().disabled).toBe(false)
    expect(gspBtn().getAttribute('aria-busy')).toBeNull()
    err.mockRestore()
  })

  it('the saving line reads the suspended text once, else the EU check note', () => {
    renderPage()
    fill('7304.41')
    expect(screen.getAllByText('No GSP saving: MFN duty applies to this HS code (see below).')).toHaveLength(1)
    fill('6109.10')
    expect(screen.getByTestId('gsp-duty-saving').textContent).not.toMatch(/No GSP saving/)
  })

  it('descriptions are single elements and the invoice note keeps a strong Invoices', () => {
    renderPage()
    expect(screen.getAllByText(/from 1 Jan 2027.*unconfirmed/is)).toHaveLength(1)
    expect(screen.getAllByText(/2025\/1909/)).toHaveLength(1)
    expect(screen.getAllByText(/EUR 6,000.*Art 78\(1\).*2015\/2447/s)).toHaveLength(1)
    expect(screen.getByText('Invoices').tagName).toBe('STRONG')
  })

  it('both sections are named regions', () => {
    renderPage()
    expect(screen.getByRole('region', { name: 'GSP statement on origin' })).toBeTruthy()
    expect(screen.getByRole('region', { name: "REX supplier's declaration" })).toBeTruthy()
  })
})

// 08-06 (D-05, D-06): on the standalone page both forms start from the picked shipment and its invoice.
describe('EU document drafting prefill', () => {
  const prefill = {
    hsCode: '61091000', buyerName: 'Muller Textil GmbH', buyerCountry: 'EU', productDescription: 'T-shirts',
    invoiceNumber: 'INV-12', invoiceDate: '2026-09-01', shipmentValue: 45000, currency: 'GBP',
  }

  it('starts GSP and REX from it, with the invoice currency kept as an option instead of USD', () => {
    render(<EUCompliance companyProfile={profile} selectedProduct="T-shirts" selectedCountries={['EU']} shipments={[]} prefill={prefill} />)
    expect(hsInputs().map(i => (i as HTMLInputElement).value)).toEqual(['61091000', '61091000'])
    expect((screen.getByTestId('gsp-currency') as HTMLSelectElement).value).toBe('GBP')
    expect(screen.getAllByLabelText('Currency').map(c => (c as HTMLSelectElement).value)).toEqual(['GBP', 'GBP'])
    expect(screen.queryByTestId('eu-gsp-shipments')).toBeNull()
  })

  it('with no prefill the embedded copy-in still fills the forms', () => {
    renderPage([ship({ hsCode: '61091000', buyerName: 'Acme GmbH' })])
    fireEvent.click(screen.getByRole('button', { name: /Use this shipment/ }))
    expect(hsInputs().map(i => (i as HTMLInputElement).value)).toEqual(['61091000', '61091000'])
  })
})
