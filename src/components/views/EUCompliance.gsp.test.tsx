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
