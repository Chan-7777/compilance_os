import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { EUCompliance } from './EUCompliance'
import type { CompanyProfile, Shipment } from '@/types'

// Run 7b: EU GSP is suspended for India in 12 sections from 1 Jan 2026
// (Reg (EU) 2025/1909). Meridian's seamless pipes (7304) are in S-15a.

const profile = { name: 'Meridian Tubes & Alloys Pvt Ltd', size: 'small', iec: '0913045672' } as CompanyProfile
const ship = (o: Partial<Shipment>): Shipment =>
  ({ id: 's1', name: 'MTA/EU/2620', product: 'Seamless pipes', country: 'EU', date: '2026-09-09', status: 'delivered', ...o }) as Shipment

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-06T06:30:00Z'))
})
afterEach(() => vi.useRealTimers())

function renderPage(shipments: Shipment[]) {
  return render(<EUCompliance companyProfile={profile} selectedProduct="Steel pipes" selectedCountries={['EU']} shipments={shipments} />)
}

describe('EU Compliance: GSP status for India', () => {
  it("shows Meridian's 7304 EU shipment as GSP suspended (S-15a)", () => {
    renderPage([ship({ hsCode: '73043111' }), ship({ id: 's2', name: 'US order', country: 'US', hsCode: '73043111' })])
    const panel = screen.getByTestId('eu-gsp-shipments')
    expect(within(panel).getByText(/MTA\/EU\/2620/)).toBeTruthy()
    expect(within(panel).getByText(/Suspended/)).toBeTruthy()
    expect(within(panel).getByText(/S-15a/)).toBeTruthy()
    expect(within(panel).queryByText(/US order/)).toBeNull()
  })

  it('a suspended HS code in the GSP form: no 7.5% saving, generation blocked', () => {
    renderPage([])
    fireEvent.change(screen.getAllByPlaceholderText('e.g. 6109.10')[0], { target: { value: '7304.41' } })
    expect(screen.queryByText(/7\.5% MFN/)).toBeNull()
    expect(screen.getAllByText(/suspended for India/i).length).toBeGreaterThan(0)
    const btn = screen.getByRole('button', { name: /Generate GSP Statement/i }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
  })

  it('cites Reg (EU) 2025/1909 and says the 2027 status is unconfirmed', () => {
    renderPage([])
    expect(screen.getAllByText(/2025\/1909/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/from 1 Jan 2027.*unconfirmed/i).length).toBeGreaterThan(0)
  })

  it('a code outside the suspended sections can still be generated', () => {
    renderPage([])
    fireEvent.change(screen.getAllByPlaceholderText('e.g. 6109.10')[0], { target: { value: '6109.10' } })
    const btn = screen.getByRole('button', { name: /Generate GSP Statement/i }) as HTMLButtonElement
    expect(btn.disabled).toBe(false)
  })
})

// FIX-19: GSP statement and REX declaration are blocked, with the reason beside
// the button, where they must not be generated.
describe('EU Compliance: GSP and REX are blocked with a reason', () => {
  const gspButton = () => screen.getByRole('button', { name: /Generate GSP Statement/i }) as HTMLButtonElement
  const rexButton = () => screen.getByRole('button', { name: /Generate REX Declaration/i }) as HTMLButtonElement
  const hsInputs = () => screen.getAllByPlaceholderText('e.g. 6109.10')

  it('a blank HS code: GSP generation is disabled and the reason is written beside the button', () => {
    renderPage([])
    expect(gspButton().disabled).toBe(true)
    expect(screen.getByTestId('gsp-block-reason').textContent).toMatch(/Enter a valid HS code first/)
  })

  it('a blank HS code: REX generation is disabled and the reason is written beside the button', () => {
    renderPage([])
    expect(rexButton().disabled).toBe(true)
    expect(screen.getByTestId('rex-block-reason').textContent).toMatch(/Enter a valid HS code first/)
  })

  it('a suspended HS code: both buttons are disabled with the suspension reason beside them', () => {
    renderPage([])
    fireEvent.change(hsInputs()[0], { target: { value: '7304.41' } })
    fireEvent.change(hsInputs()[1], { target: { value: '7304.41' } })
    expect(gspButton().disabled).toBe(true)
    expect(rexButton().disabled).toBe(true)
    expect(screen.getByTestId('gsp-block-reason').textContent).toMatch(/suspended/i)
    expect(screen.getByTestId('rex-block-reason').textContent).toMatch(/suspended/i)
  })

  it('a product with no EU GSP preference (Ch 72 other than 7202): disabled with the reason beside the button', () => {
    renderPage([])
    fireEvent.change(hsInputs()[0], { target: { value: '7208.10' } })
    expect(gspButton().disabled).toBe(true)
    expect(screen.getByTestId('gsp-block-reason').textContent).toMatch(/no EU GSP preference/i)
  })

  it('an available HS code shows no block reason', () => {
    renderPage([])
    fireEvent.change(hsInputs()[0], { target: { value: '6109.10' } })
    expect(gspButton().disabled).toBe(false)
    expect(screen.queryByTestId('gsp-block-reason')).toBeNull()
  })

  describe('an unconfirmed status (after 31 Dec 2026)', () => {
    beforeEach(() => vi.setSystemTime(new Date('2027-01-15T06:30:00Z')))

    it('GSP stays disabled until "I have read this note" is ticked, then enables', () => {
      renderPage([])
      fireEvent.change(hsInputs()[0], { target: { value: '6109.10' } })
      expect(gspButton().disabled).toBe(true)
      expect(screen.getByTestId('gsp-block-reason').textContent).toMatch(/I have read this note/)
      fireEvent.click(screen.getAllByLabelText('I have read this note')[0])
      expect(gspButton().disabled).toBe(false)
      expect(screen.queryByTestId('gsp-block-reason')).toBeNull()
    })

    it('REX has its own tick and stays disabled until it is ticked', () => {
      renderPage([])
      fireEvent.change(hsInputs()[0], { target: { value: '6109.10' } })
      fireEvent.change(hsInputs()[1], { target: { value: '6109.10' } })
      fireEvent.click(screen.getAllByLabelText('I have read this note')[0])
      expect(gspButton().disabled).toBe(false)
      expect(rexButton().disabled).toBe(true)
      fireEvent.click(screen.getAllByLabelText('I have read this note')[1])
      expect(rexButton().disabled).toBe(false)
    })

    it('changing the HS code clears the tick', () => {
      renderPage([])
      fireEvent.change(hsInputs()[0], { target: { value: '6109.10' } })
      fireEvent.click(screen.getAllByLabelText('I have read this note')[0])
      expect(gspButton().disabled).toBe(false)
      fireEvent.change(hsInputs()[0], { target: { value: '6203.42' } })
      expect(gspButton().disabled).toBe(true)
    })
  })
})

describe('EU Compliance: Use this shipment fills the GSP and REX forms', () => {
  const eu = ship({
    hsCode: '73043111', product: 'Seamless pipes', buyerName: 'Nordhafen Rohrtechnik GmbH',
    shipmentValue: 44000, valueCurrency: 'EUR',
  })
  const hsInputs = () => screen.getAllByPlaceholderText('e.g. 6109.10') as HTMLInputElement[]
  const use = (name = 'MTA/EU/2620') =>
    fireEvent.click(within(screen.getByTestId('eu-gsp-shipments')).getByRole('button', { name: new RegExp(`Use this shipment.*${name.replace('/', '\/')}`, 'i') }))

  it('copies the HS code into both forms', () => {
    renderPage([eu])
    use()
    expect(hsInputs()[0].value).toBe('73043111')
    expect(hsInputs()[1].value).toBe('73043111')
  })

  it('copies the buyer, description, value and currency where the form has them', () => {
    renderPage([eu])
    use()
    expect((screen.getByPlaceholderText('e.g. ABC GmbH') as HTMLInputElement).value).toBe('Nordhafen Rohrtechnik GmbH')
    expect(screen.getAllByDisplayValue('Seamless pipes')).toHaveLength(2)
    expect((screen.getByTestId('gsp-shipment-value') as HTMLInputElement).value).toBe('44000')
    expect((screen.getByTestId('gsp-currency') as HTMLSelectElement).value).toBe('EUR')
    expect(screen.getAllByDisplayValue('EUR')).toHaveLength(2)
  })

  it('does not fill a value whose currency the shipment does not state', () => {
    renderPage([ship({ hsCode: '73043111', product: 'Seamless pipes', shipmentValue: 44000 })])
    use()
    expect(hsInputs()[0].value).toBe('73043111')
    expect((screen.getByTestId('gsp-shipment-value') as HTMLInputElement).value).toBe('')
  })

  it('leaves a field alone when the shipment has nothing for it', () => {
    renderPage([ship({ hsCode: '73043111' })])
    fireEvent.change(screen.getByPlaceholderText('e.g. ABC GmbH'), { target: { value: 'Typed Buyer' } })
    use()
    expect((screen.getByPlaceholderText('e.g. ABC GmbH') as HTMLInputElement).value).toBe('Typed Buyer')
  })
})
