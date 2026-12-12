// Trade Deals prints every figure in the currency of the invoice it was computed from, with that
// invoice named beside the value. It never converts, and never prints a rupee sign on a dollar figure
// (Phase 8, D-07, mutation M9).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

vi.mock('@/lib/api', () => ({
  fetchFTAAgreements: vi.fn(),
  fetchExportSchemes: vi.fn(),
  fetchBatchFTASavings: vi.fn(),
  fetchCountries: vi.fn(),
  fetchIndiaMFNRate: vi.fn(),
  fetchRodtepRateDetailed: vi.fn(),
}))

import { fetchFTAAgreements, fetchExportSchemes, fetchBatchFTASavings, fetchCountries, fetchIndiaMFNRate, fetchRodtepRateDetailed } from '@/lib/api'
import { FTASchemes } from './FTASchemes'
import type { CountryCode } from '@/types'

const USD_INVOICE = { amount: 45000, currency: 'USD', source: 'From invoice INV-12' }
const bodyText = () => document.body.textContent ?? ''

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(fetchFTAAgreements).mockResolvedValue({
    agreements: [{ country_code: 'UAE', name: 'India-UAE CEPA', status: 'Active', effective_date: '2022-05-01', preferential_tariff: true, notes: 'n' }],
  })
  vi.mocked(fetchExportSchemes).mockResolvedValue({ schemes: [] })
  vi.mocked(fetchCountries).mockResolvedValue({ countries: [{ code: 'UAE', name: 'United Arab Emirates', flag: '' }] })
  vi.mocked(fetchIndiaMFNRate).mockResolvedValue(null)
  vi.mocked(fetchRodtepRateDetailed).mockResolvedValue({ rate: 2, matchType: 'exact', matchedHs: '61091000', validFrom: null, validUntil: null })
  // The server returns percentages of whatever amount it is given: 5% MFN, 0% preferential on 45,000.
  vi.mocked(fetchBatchFTASavings).mockImplementation(async (_c, amount) => ({
    results: [{
      country: 'UAE', agreement: 'India-UAE CEPA', mfn_rate: 5, preferential_rate: 0, mfn_duty: amount * 0.05,
      preferential_duty: 0, savings: amount * 0.05, rates_loaded: true, mfnSource: 'WTO ADB 2023', check_note: 'n',
    }],
  }) as never)
})

const renderUsd = () =>
  render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" invoiceAmount={USD_INVOICE} />)

describe('Trade Deals on a USD invoice (D-07)', () => {
  it('computes on the invoice amount and names the invoice and its currency beside the value', async () => {
    renderUsd()
    expect(await screen.findByText('From invoice INV-12')).toBeInTheDocument()
    expect(screen.getByText('Shipment value (USD)')).toBeInTheDocument()
    await waitFor(() => expect(fetchBatchFTASavings).toHaveBeenCalledWith(['UAE'], 45000, undefined, '61091000'))
  })

  it('prints the saving, the duty, the RoDTEP figure and the value entered in USD, never in rupees', async () => {
    renderUsd()
    expect((await screen.findAllByText('USD 2,250')).length).toBe(2) // saving: 5% of 45,000, in the row and in the total
    expect(screen.getByText('USD 900')).toBeInTheDocument() // RoDTEP: 2% of 45,000
    expect(bodyText()).toContain('Import duty (MFN) 5% from WTO ADB 2023: USD 2,250')
    expect(screen.getByText('Export value entered').closest('div')?.textContent).toContain('USD 45,000')
    expect(bodyText()).not.toContain('₹')
    expect(bodyText()).not.toContain('INR')
  })

  it('has no typed value box and no preset buttons', async () => {
    renderUsd()
    await screen.findByText('From invoice INV-12')
    expect(screen.queryByRole('spinbutton')).toBeNull()
    expect(screen.queryByRole('textbox', { name: /shipment value/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /5L|10L|5 Lakh|10 Lakh|₹/i })).toBeNull()
    expect(bodyText()).not.toContain('10,00,000')
  })

  it('an INR invoice still prints rupees, so the label follows the invoice and nothing else', async () => {
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" invoiceAmount={{ amount: 200000, currency: 'INR', source: 'From invoice INV-3' }} />)
    expect(await screen.findByText('Shipment value (INR)')).toBeInTheDocument()
    expect((await screen.findAllByText('₹10,000')).length).toBeGreaterThan(0)
  })
})

describe('Trade Deals without an invoice (D-06)', () => {
  it('says "No invoice yet", asks the server for no savings and prints no figure', async () => {
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" invoiceAmount={null} />)
    expect(await screen.findByText('No invoice yet')).toBeInTheDocument()
    expect(fetchBatchFTASavings).not.toHaveBeenCalled()
    expect(screen.queryByText('Total savings')).toBeNull()
    expect(screen.queryByText(/saved per shipment/)).toBeNull()
    expect(screen.queryByText('Landed cost and margin calculator')).toBeNull()
  })
})
