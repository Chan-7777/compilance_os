import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

// Run 8: the EU GSP form and Trade Deals show no saving computed from a
// constant; the REX threshold cites its legal source.

vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchFTAAgreements: vi.fn(async () => ({ agreements: [
    { country_code: 'UAE', name: 'India-UAE CEPA', status: 'Active', effective_date: '2022-05-01', preferential_tariff: true, notes: '' },
  ] })),
  fetchExportSchemes: vi.fn(async () => ({ schemes: [] })),
  fetchCountries: vi.fn(async () => ({ countries: [{ code: 'UAE', name: 'United Arab Emirates', flag: 'AE' }] })),
  fetchBatchFTASavings: vi.fn(async () => ({ results: [{
    country: 'UAE', agreement: 'India-UAE CEPA', mfn_rate: 5, preferential_rate: null, mfn_duty: 50000,
    preferential_duty: null, savings: null, rates_loaded: false, mfnSource: null,
    check_note: 'Saving depends on the HS line — check UAE-India CEPA market access (UAE Ministry of Economy): https://www.moet.gov.ae/en/cepa_india',
  }] })),
  fetchIndiaMFNRate: vi.fn(async () => null),
  fetchRodtepRate: vi.fn(async () => 0.5),
  fetchRodtepRateDetailed: vi.fn(async () => ({ rate: 0.5, matchType: 'default', matchedHs: null })),
}))

import { EUCompliance } from './EUCompliance'
import { FTASchemes } from './FTASchemes'
import type { CompanyProfile } from '@/types'

const profile = { name: 'Meridian Tubes & Alloys Pvt Ltd', size: 'small', iec: '0913045672' } as CompanyProfile

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-06T06:30:00Z'))
})
afterEach(() => vi.useRealTimers())

function renderEU() {
  return render(<EUCompliance companyProfile={profile} selectedProduct="T-shirts" selectedCountries={['EU']} shipments={[]} />)
}
function setGsp(hs: string, value: string) {
  fireEvent.change(screen.getAllByPlaceholderText('e.g. 6109.10')[0], { target: { value: hs } })
  const valueInput = screen.getByTestId('gsp-shipment-value')
  fireEvent.change(valueInput, { target: { value } })
}

describe('EU GSP form', () => {
  it('a non-suspended code shows no 7.5% saving, only a pointer to Access2Markets', () => {
    renderEU()
    setGsp('6109.10', '100000')
    const line = screen.getByTestId('gsp-duty-saving')
    expect(line.textContent).not.toMatch(/7\.5%|INR [\d,]+/)
    expect(line.textContent).toContain('Saving depends on the HS line')
    expect(line.textContent).toContain('https://trade.ec.europa.eu/access-to-markets/en/home')
  })

  it('a suspended code says "no GSP saving" once', () => {
    renderEU()
    setGsp('7304.41', '100000')
    const line = screen.getByTestId('gsp-duty-saving')
    expect(line.textContent!.match(/no GSP saving/gi)?.length).toBe(1)
  })

  it('the REX EUR 6,000 threshold cites Art 78(1) of Reg (EU) 2015/2447', () => {
    renderEU()
    expect(screen.getAllByText(/EUR 6,000.*Art(icle)? 78\(1\).*2015\/2447/).length).toBeGreaterThan(0)
  })
})

describe('Trade Deals savings rows', () => {
  it('a row with no loaded rate shows the check note and no Rs saving', async () => {
    render(<FTASchemes selectedCountries={['UAE']} selectedHsCode="61091000" invoiceAmount={{ amount: 1_000_000, currency: 'INR', source: 'From invoice INV-1' }} />)
    await waitFor(() => expect(screen.getAllByText(/Saving depends on the HS line/).length).toBeGreaterThan(0))
    expect(screen.queryByText(/saved per shipment/)).toBeNull()
    expect(screen.queryByText(/Preferential null/)).toBeNull()
  })

  it('a row with no sourced tariff row shows no MFN duty figure, only the official tool', async () => {
    render(<FTASchemes selectedCountries={['UAE']} selectedHsCode="61091000" invoiceAmount={{ amount: 1_000_000, currency: 'INR', source: 'From invoice INV-1' }} />)
    await waitFor(() => expect(screen.getByText(/No tariff rate on file for HS 61091000/)).toBeInTheDocument())
    expect(document.body.textContent).not.toContain('50,000')
    expect(screen.getAllByRole('link').map(a => a.getAttribute('href'))).toContain('https://www.moet.gov.ae/en/cepa_india')
  })
})
