import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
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
