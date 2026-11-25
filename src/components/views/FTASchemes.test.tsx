import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import { FTASchemes } from './FTASchemes'
import type { CountryCode } from '@/types'
import { setViewport, resetViewport } from '@/test/viewport'
import { isoDatesIn, pageText } from '@/test/rendered-dates'
import { formatMoneyCompact } from '@/lib/money'
import { ds } from '@theme/ds'

// Mock API module
vi.mock('@/lib/api', () => ({
  fetchFTAAgreements: vi.fn(),
  fetchExportSchemes: vi.fn(),
  fetchBatchFTASavings: vi.fn(),
  fetchCountries: vi.fn(),
  fetchIndiaMFNRate: vi.fn(),
  fetchRodtepRateDetailed: vi.fn(),
}))

import { fetchFTAAgreements, fetchExportSchemes, fetchBatchFTASavings, fetchCountries, fetchIndiaMFNRate, fetchRodtepRateDetailed } from '@/lib/api'

const mockAgreements = [
  { country_code: 'EU', name: 'India-EU FTA', status: 'Under Negotiation', preferential_tariff: false, notes: 'Negotiations ongoing; interim MFN rates apply. Key sticking points: dairy, auto, data localization' },
  { country_code: 'UAE', name: 'India-UAE CEPA', status: 'Active', effective_date: '2022-05-01', preferential_tariff: true, notes: 'Covers 90%+ tariff lines. Certificate of Origin required for preferential rates' },
  { country_code: 'Australia', name: 'India-Australia ECTA', status: 'Active', effective_date: '2022-12-29', preferential_tariff: true, notes: 'Interim agreement; CECA (comprehensive) under negotiation. 85% tariff lines covered' },
]

const mockSchemes = [
  { name: 'RoDTEP', description: 'Remission of Duties and Taxes on Exported Products', status: 'Active' },
  { name: 'PLI Scheme', description: 'Production Linked Incentive for eligible sectors', status: 'Sector-specific' },
  { name: 'Advance Authorization', description: 'Duty-free import of inputs for export production', status: 'Active' },
]

const mockCountries = [
  { code: 'EU', name: 'European Union', flag: '🇪🇺' },
  { code: 'UAE', name: 'United Arab Emirates', flag: '🇦🇪' },
  { code: 'Australia', name: 'Australia', flag: '🇦🇺' },
]

beforeEach(() => {
  vi.mocked(fetchFTAAgreements).mockResolvedValue({ agreements: mockAgreements })
  vi.mocked(fetchExportSchemes).mockResolvedValue({ schemes: mockSchemes })
  vi.mocked(fetchCountries).mockResolvedValue({ countries: mockCountries })
  vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [] })
  vi.mocked(fetchIndiaMFNRate).mockResolvedValue(null)
  vi.mocked(fetchRodtepRateDetailed).mockResolvedValue({ rate: 0.5, matchType: 'default', matchedHs: null })
})

describe('FTASchemes', () => {
  const defaultProps = {
    selectedCountries: ['EU', 'UAE', 'Australia'] as CountryCode[],
  }

  describe('Rendering', () => {
    it('renders without crashing', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1, name: 'Trade Deals & Savings' })).toBeInTheDocument()
      })
    })
  })

  describe('FTA Section', () => {
    it('displays FTA section header', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByText(/free trade agreements/i)).toBeInTheDocument()
      })
    })

    it('shows FTA for selected countries', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByText(/India-EU FTA/i)).toBeInTheDocument()
        expect(screen.getByText(/India-UAE CEPA/i)).toBeInTheDocument()
        expect(screen.getByText(/India-Australia ECTA/i)).toBeInTheDocument()
      })
    })

    it('displays FTA status', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getAllByText(/under negotiation/i).length).toBeGreaterThan(0)
        expect(screen.getAllByText(/active/i).length).toBeGreaterThan(0)
      })
    })

    it('shows preferential tariff indicator for active FTAs', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getAllByText(/preferential/i).length).toBeGreaterThan(0)
      })
    })

    it('displays FTA notes', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByText(/certificate of origin/i)).toBeInTheDocument()
      })
    })
  })

  describe('Indian Export Schemes Section', () => {
    it('displays Indian schemes section', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByText(/indian export schemes/i)).toBeInTheDocument()
      })
    })

    it('shows RoDTEP scheme', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByText(/RoDTEP/i)).toBeInTheDocument()
      })
    })

    it('shows PLI scheme', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByText(/PLI/i)).toBeInTheDocument()
      })
    })

    it('shows Advance Authorization', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByText(/advance authorization/i)).toBeInTheDocument()
      })
    })

    it('shows scheme status', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getAllByText(/active/i).length).toBeGreaterThan(0)
      })
    })

    it('shows scheme descriptions', async () => {
      render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        expect(screen.getByText(/remission of duties/i)).toBeInTheDocument()
      })
    })
  })

  describe('Country chips', () => {
    it('shows each market as a grey country chip, never a flag (DS-04, D-12)', async () => {
      const { container } = render(<FTASchemes {...defaultProps} />)
      await waitFor(() => {
        const chips = Array.from(container.querySelectorAll('.ds-chip')).map(c => c.textContent)
        expect(chips).toEqual(expect.arrayContaining(['EU', 'AE', 'AU']))
      })
      expect(container.textContent ?? '').not.toMatch(/[🇦-🇿]/u)
    })
  })

  describe('Empty State', () => {
    it('shows message when no countries selected', async () => {
      render(<FTASchemes selectedCountries={[]} />)
      await waitFor(() => {
        expect(screen.getByText(/select.*markets/i)).toBeInTheDocument()
      })
    })
  })
})

// FIX-25 / FIX-26: Trade Deals shows only figures it can cite. RoDTEP is its own
// line (never netted against an import duty) and a destination's duty shows only
// from a loaded tariff row that names its source.
function savingsRow(country: string, over: Record<string, unknown> = {}) {
  const mfn = { EU: 7.5, UK: 6, US: 5, UAE: 5 }[country] ?? 5
  return {
    country, agreement: "MFN", mfn_rate: mfn, preferential_rate: null,
    mfn_duty: 1_000_000 * (mfn / 100), preferential_duty: null, savings: null, rates_loaded: false,
    mfnSource: null as string | null, check_note: 'Saving depends on the HS line',
    ...over,
  }
}
const scheduled = (rate: number) =>
  ({ rate, matchType: 'exact' as const, matchedHs: '61091000', validFrom: null, validUntil: null })
const bodyText = () => document.body.textContent ?? ''

const meisScheme = {
  name: 'MEIS', description: 'Merchandise Exports from India Scheme', status: 'Replaced by RoDTEP',
  replacedBy: 'RoDTEP', replacedOn: '2021-01-01',
  source: {
    title: 'DGFT Notification 19/2015-2020 (17 August 2021)',
    url: 'https://content.dgft.gov.in/Website/dgftprod/ee052ba4-d026-4e3b-a100-20fdd0daeba2/Notification%20No.%2019%20English.pdf',
    retrieved: '2026-10-29', quote: 'The Scheme will take effect for exports from 1st January 2021.',
  },
  supportingSource: {
    title: 'DGFT Trade Notice 03/2020-21 (15 April 2020)',
    url: 'https://content.dgft.gov.in/Website/Trade%20Notice%2003%2015%20April%202020.pdf',
    retrieved: '2026-10-29', quote: 'Benefits under MEIS ... will be available only up to 31.12.2020',
  },
}
const rosctlScheme = { name: 'RoSCTL', description: 'Rebate of State and Central Taxes and Levies', status: 'Check current rates' }

describe('Trade Deals rebate card: MEIS replaced, RoSCTL separate', () => {
  beforeEach(() => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchExportSchemes).mockResolvedValue({ schemes: [...mockSchemes, meisScheme, rosctlScheme] })
  })

  it('MEIS reads replaced by RoDTEP from its date, with a link to the cited source', async () => {
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await waitFor(() => expect(screen.getByText('MEIS: replaced by RoDTEP from 1 Jan 2021')).toBeInTheDocument())
    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href'))
    expect(hrefs).toContain(meisScheme.source.url)
    expect(hrefs).toContain(meisScheme.supportingSource.url)
  })

  it('RoSCTL is its own row with the DGFT link and no replaced wording', async () => {
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await waitFor(() => expect(screen.getByText('RoSCTL: check current rates on the DGFT portal')).toBeInTheDocument())
    expect(bodyText()).not.toContain('MEIS / RoSCTL')
    expect(bodyText()).not.toMatch(/RoSCTL[^.]*replaced/i)
  })

  it('the schemes list shows MEIS with its replaced status and RoSCTL with its own status', async () => {
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await waitFor(() => expect(screen.getAllByText('Replaced by RoDTEP').length).toBeGreaterThan(0))
    expect(screen.getAllByText('Check current rates').length).toBeGreaterThan(0)
  })
})

describe('Trade Deals rebate card: cited figures only', () => {
  it('with no HS code chosen it shows no 0.5% and no 5,000 rebate, and asks for a product', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await waitFor(() => expect(screen.getByText('Choose a product (HS code) to see the RoDTEP rate')).toBeInTheDocument())
    expect(bodyText()).not.toMatch(/0.5%/)
    expect(bodyText()).not.toContain('₹5,000')
  })

  it('an HS code that is not in the schedule shows no percentage and says no rate is on file', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    await waitFor(() => expect(screen.getByText('No RoDTEP rate on file for HS 61091000')).toBeInTheDocument())
    expect(bodyText()).not.toMatch(/0.5%/)
    expect(bodyText()).not.toContain('₹5,000')
  })

  it('a failed rate lookup shows no percentage and no rupee rebate', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchRodtepRateDetailed).mockRejectedValue(new Error('network'))
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    await waitFor(() => expect(screen.getByText(/No RoDTEP rate on file for HS 61091000/)).toBeInTheDocument())
    expect(bodyText()).not.toMatch(/0.5%/)
    expect(bodyText()).not.toContain('₹5,000')
  })

  it('a scheduled HS at 1.2% on 10,00,000 shows 12,000 with the notification cited', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchRodtepRateDetailed).mockResolvedValue(scheduled(1.2))
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    await waitFor(() => expect(screen.getByText('RoDTEP rebate (1.2% of FOB)')).toBeInTheDocument())
    expect(bodyText()).toContain('₹12,000')
    expect(bodyText()).toContain('Notification 41/2026-27')
  })

  it('EU, UK and US with no loaded tariff rows show no duty figure, no net duty, and the official tool', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('EU'), savingsRow('UK'), savingsRow('US')] })
    vi.mocked(fetchRodtepRateDetailed).mockResolvedValue(scheduled(1.2))
    render(<FTASchemes selectedCountries={['EU', 'UK', 'US'] as CountryCode[]} />)
    await waitFor(() => expect(screen.getAllByText(/Needs your HS code/).length).toBe(3))
    expect(bodyText()).not.toContain('1,80,000')
    expect(bodyText()).not.toContain('75,000')
    expect(bodyText()).not.toMatch(/Net duty/i)
    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href'))
    expect(hrefs).toContain('https://trade.ec.europa.eu/access-to-markets/en/home')
    expect(hrefs).toContain('https://www.trade-tariff.service.gov.uk/')
    expect(hrefs).toContain('https://hts.usitc.gov/')
  })

  it('a destination with a sourced tariff row shows its duty with the source, and RoDTEP is not subtracted', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE', {
      agreement: 'India-UAE CEPA', mfn_rate: 5, preferential_rate: 0, mfn_duty: 50_000, preferential_duty: 0,
      savings: 50_000, rates_loaded: true, mfnSource: 'WTO ADB 2023', check_note: undefined,
    })] })
    vi.mocked(fetchRodtepRateDetailed).mockResolvedValue(scheduled(1.2))
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    await waitFor(() => expect(screen.getByText('RoDTEP rebate (1.2% of FOB)')).toBeInTheDocument())
    expect(bodyText()).toContain('WTO ADB 2023')
    expect(bodyText()).toContain('₹50,000')
    expect(bodyText()).toContain('₹12,000')
    expect(bodyText()).not.toContain('38,000')
  })

  it('a loaded row with no source shows no duty figure for that destination', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('EU', { mfn_rate: 9, mfn_duty: 90_000, rates_loaded: true, mfnSource: null })] })
    render(<FTASchemes selectedCountries={['EU'] as CountryCode[]} selectedHsCode="61091000" />)
    await waitFor(() => expect(screen.getByText(/No tariff rate on file for HS 61091000/)).toBeInTheDocument())
    expect(bodyText()).not.toContain('90,000')
  })
})

describe('Characterisation before the 02.5 restyle', () => {
  const spies: Array<{ mockRestore: () => void }> = []
  const watch = <T extends { mockRestore: () => void }>(spy: T): T => { spies.push(spy); return spy }

  afterEach(() => {
    while (spies.length) spies.pop()?.mockRestore()
  })

  const threeMarkets = ['EU', 'UAE', 'Australia'] as CountryCode[]
  const prefRow = (country: string, savings: number, over: Record<string, unknown> = {}) =>
    savingsRow(country, {
      agreement: `India-${country}`, mfn_rate: 5, preferential_rate: 0, mfn_duty: 50_000, preferential_duty: 0,
      savings, rates_loaded: true, mfnSource: 'WTO ADB 2023', check_note: undefined, ...over,
    })
  const calculator = () => screen.findByText('Landed cost and margin calculator')

  it('total savings is the sum of the savings of Active preferential agreements only', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({
      results: [prefRow('UAE', 50_000), prefRow('Australia', 30_000), prefRow('EU', 99_999)],
    })
    render(<FTASchemes selectedCountries={threeMarkets} />)
    await calculator()
    expect(screen.getByText('Total savings')).toBeInTheDocument()
    expect(screen.getByText('₹80,000')).toBeInTheDocument()
  })

  it('savingFor gating: no saving figure for an Under Negotiation agreement', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [prefRow('EU', 99_999)] })
    render(<FTASchemes selectedCountries={['EU'] as CountryCode[]} />)
    await calculator()
    expect(screen.queryByText('saved per shipment')).not.toBeInTheDocument()
    expect(screen.queryByText('Total savings')).not.toBeInTheDocument()
    expect(bodyText()).not.toContain('99,999')
  })

  it('savingFor gating: Active preferential UAE prints its saving', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [prefRow('UAE', 50_000)] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await calculator()
    expect(screen.getByText('saved per shipment')).toBeInTheDocument()
  })

  it('India duty row uses a spaced hyphen in the MFN line', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchIndiaMFNRate).mockResolvedValue(7.5)
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    expect(await screen.findByText('India (origin) import duty')).toBeInTheDocument()
    expect(screen.getByText('7.5% MFN - duty drawback claimable on imported inputs')).toBeInTheDocument()
    expect(screen.getByText('7.5%')).toBeInTheDocument()
    expect(screen.getByText('HS 61091000')).toBeInTheDocument()
  })

  it('India duty row at 0 shows the nil-duty line with a spaced hyphen', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchIndiaMFNRate).mockResolvedValue(0)
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    expect(await screen.findByText('Nil duty - product is fully exempt in India')).toBeInTheDocument()
  })

  it('no India duty row without an HS code', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await calculator()
    expect(screen.queryByText('India (origin) import duty')).not.toBeInTheDocument()
  })

  it('with no HS code the Tip line asks for a product in My Checklist', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    expect(await screen.findByText('Tip: Select a specific product in My Checklist to see HS-code-accurate duty rates.')).toBeInTheDocument()
  })

  it('with an HS code the HS context pill shows the code and product name', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" selectedHsProductName="T-shirts" />)
    await calculator()
    const hs = screen.getByText('61091000')
    expect(hs.closest('p')?.textContent).toBe('HS code 61091000 - T-shirts')
    expect(screen.getByText('Rates shown for this product.')).toBeInTheDocument()
    expect(screen.queryByText(/Tip: Select a specific product/)).not.toBeInTheDocument()
  })

  it('preset buttons are named by the compact money format, the selected one is pressed, each sets the shipment value', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await calculator()
    const presets: Array<number> = [500000, 1000000, 5000000, 10000000]
    const name = (v: number) => formatMoneyCompact(v, 'INR', { maximumFractionDigits: 0 })
    expect(screen.getByRole('button', { name: name(1000000) })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: name(1000000) })).toHaveAttribute('data-variant', 'secondary')
    expect(screen.getByRole('button', { name: name(500000) })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: name(500000) })).toHaveAttribute('data-variant', 'ghost')
    for (const value of presets) {
      fireEvent.click(screen.getByRole('button', { name: name(value) }))
      await waitFor(() => {
        const secondArgs = vi.mocked(fetchBatchFTASavings).mock.calls.map(c => c[1])
        expect(secondArgs).toContain(value)
      })
      expect(screen.getByRole('button', { name: name(value) })).toHaveAttribute('aria-pressed', 'true')
    }
    expect((screen.getByLabelText('Shipment value (INR)') as HTMLInputElement).value).toBe('10000000')
  })

  it('the calculator and the rebates panel are regions with their own headings', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await calculator()
    expect(screen.getByRole('region', { name: 'Landed cost and margin calculator' })).toBeInTheDocument()
    const rebates = screen.getByRole('region', { name: 'Government export rebates (estimated)' })
    expect(within(rebates).getByRole('heading', { level: 3, name: 'RoDTEP and export rebates' })).toBeInTheDocument()
  })

  it('typing a shipment value calls the savings request with it', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await calculator()
    fireEvent.change(screen.getByLabelText('Shipment value (INR)'), { target: { value: '25000' } })
    await waitFor(() => expect(vi.mocked(fetchBatchFTASavings).mock.calls.map(c => c[1])).toContain(25000))
  })

  it('the India duty row is the first row of the savings list', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchIndiaMFNRate).mockResolvedValue(7.5)
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    const title = await screen.findByText('India (origin) import duty')
    const first = title.closest('li') as HTMLElement
    expect(first.parentElement?.firstElementChild).toBe(first)
    expect(within(first).getByText('7.5%')).toBeInTheDocument()
    expect(within(first).getByText('HS 61091000')).toBeInTheDocument()
  })

  it('total savings has its label and no total when the sum is zero', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [prefRow('EU', 99_999)] })
    const { unmount } = render(<FTASchemes selectedCountries={['EU'] as CountryCode[]} />)
    await calculator()
    expect(screen.queryByText('Total savings')).not.toBeInTheDocument()
    unmount()
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [prefRow('UAE', 50_000), prefRow('Australia', 30_000)] })
    render(<FTASchemes selectedCountries={['UAE', 'Australia'] as CountryCode[]} />)
    await calculator()
    expect(screen.getByText('Total savings')).toBeInTheDocument()
    expect(screen.getByText('₹80,000').className).toContain('ds-num')
  })

  it('the rebate panel prints its terms and the rebate in a figure that is not teal', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchRodtepRateDetailed).mockResolvedValue(scheduled(1.2))
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    const term = await screen.findByText('RoDTEP rebate (1.2% of FOB)')
    expect(term.tagName).toBe('DT')
    expect(screen.getByText('Country').tagName).toBe('DT')
    expect(screen.getByText('Export value entered').tagName).toBe('DT')
    const rebate = screen.getByText('₹12,000')
    expect(rebate.className).toContain('ds-num')
    expect(rebate.closest('dd')?.style.color).not.toBe(ds.colors.accent)
  })

  it('a fractional rebate prints at most two decimals (accepted display change, orchestrator decision 4)', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchRodtepRateDetailed).mockResolvedValue(scheduled(0.675))
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    await calculator()
    fireEvent.change(screen.getByLabelText('Shipment value (INR)'), { target: { value: '1001' } })
    expect(await screen.findByText('₹6.76')).toBeInTheDocument()
    expect(bodyText()).not.toContain('6.757')
  })

  it('every external link keeps rel noopener noreferrer, and no svg is left that is not an aria-hidden icon', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE'), savingsRow('EU')] })
    vi.mocked(fetchExportSchemes).mockResolvedValue({ schemes: [...mockSchemes, meisScheme] })
    const { container } = render(<FTASchemes selectedCountries={['UAE', 'EU'] as CountryCode[]} />)
    await calculator()
    const blank = Array.from(container.querySelectorAll('a[target="_blank"]'))
    expect(blank.length).toBeGreaterThan(2)
    blank.forEach(a => expect(a.getAttribute('rel')).toBe('noopener noreferrer'))
    container.querySelectorAll('svg').forEach(svg => expect(svg.getAttribute('aria-hidden')).toBe('true'))
  })

  it('a stale source line says how many days, in a warning status', async () => {
    const old = new Date(Date.now() - 200 * 86_400_000).toISOString()
    render(<FTASchemes selectedCountries={threeMarkets} ftaMeta={{ source: 'database', updatedAt: old }} />)
    const line = await screen.findByText(/Agreement status from your records, as of .* - not confirmed in 200 days/)
    expect(line.closest('[role="status"]')).not.toBeNull()
    expect(line.textContent).not.toContain('·')
  })

  it('a fresh source line uses a status Banner with the house date', async () => {
    const day = '2026-03-15T08:00:00Z'
    render(<FTASchemes selectedCountries={threeMarkets} ftaMeta={{ source: 'database', updatedAt: day }} />)
    expect(await screen.findByText(/Agreement status from your records, as of \d{1,2} [A-Z][a-z]{2} 2026/)).toBeInTheDocument()
  })

  it('a fresh source line has no not-confirmed wording', async () => {
    render(<FTASchemes selectedCountries={threeMarkets} ftaMeta={{ source: 'database', updatedAt: new Date().toISOString() }} />)
    expect(await screen.findByText(/Agreement status from your records, as of /)).toBeInTheDocument()
    expect(bodyText()).not.toContain('not confirmed in')
  })

  it('the built-in source line says it is not loaded from your records', async () => {
    render(<FTASchemes selectedCountries={threeMarkets} ftaMeta={{ source: 'built-in', updatedAt: null }} />)
    expect(await screen.findByText(/Agreement status from the built-in table/)).toBeInTheDocument()
  })

  it('the preferential sentence says to, with the indicative note', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [prefRow('UAE', 50_000)] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    expect(await screen.findByText('MFN 5% to preferential 0% (indicative: the preferential rate is not yet from a published schedule)')).toBeInTheDocument()
  })

  it('a row with a cited MFN source shows its duty line', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [prefRow('UAE', 50_000)] })
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    expect(await screen.findByText('Import duty (MFN) 5% from WTO ADB 2023: ₹50,000')).toBeInTheDocument()
  })

  it('a row with no tariff row shows the check link to the official tool', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('EU')] })
    render(<FTASchemes selectedCountries={['EU'] as CountryCode[]} />)
    expect(await screen.findByText(/Needs your HS code: check/)).toBeInTheDocument()
    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href'))
    expect(hrefs).toContain('https://trade.ec.europa.eu/access-to-markets/en/home')
  })

  it('an agreement not in force says the standard MFN duty applies', async () => {
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('EU')] })
    render(<FTASchemes selectedCountries={['EU'] as CountryCode[]} />)
    expect(await screen.findByText("No FTA in force with this destination; the importing country's standard (MFN) duty applies.")).toBeInTheDocument()
  })

  it('a failed load shows an alert with Retry loading, no sections, and logs to the console', async () => {
    const errorSpy = watch(vi.spyOn(console, 'error').mockImplementation(() => {}))
    vi.mocked(fetchFTAAgreements).mockRejectedValueOnce(new Error('load down'))
    render(<FTASchemes selectedCountries={threeMarkets} />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load trade agreements and export schemes.")
    expect(errorSpy).toHaveBeenCalledWith('Failed to load FTA data:', expect.any(Error))
    expect(screen.queryByRole('heading', { name: 'Free trade agreements' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Indian export schemes and benefits' })).not.toBeInTheDocument()
    expect(screen.queryByText(/India-EU FTA/)).not.toBeInTheDocument()
  })

  it('Retry loading runs the three fetches again and shows the agreements', async () => {
    watch(vi.spyOn(console, 'error').mockImplementation(() => {}))
    vi.mocked(fetchFTAAgreements).mockRejectedValueOnce(new Error('load down'))
    render(<FTASchemes selectedCountries={threeMarkets} />)
    await screen.findByRole('alert')
    const before = [fetchFTAAgreements, fetchExportSchemes, fetchCountries].map(f => vi.mocked(f).mock.calls.length)
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(await screen.findByText(/India-UAE CEPA/)).toBeInTheDocument()
    const after = [fetchFTAAgreements, fetchExportSchemes, fetchCountries].map(f => vi.mocked(f).mock.calls.length)
    after.forEach((n, i) => expect(n).toBe(before[i] + 1))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('a failed savings call shows an alert with Retry loading in place of the calculator', async () => {
    const errorSpy = watch(vi.spyOn(console, 'error').mockImplementation(() => {}))
    vi.mocked(fetchBatchFTASavings)
      .mockResolvedValueOnce({ results: [savingsRow('UAE')] })
      .mockRejectedValueOnce(new Error('savings down'))
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await calculator()
    fireEvent.click(screen.getByRole('button', { name: formatMoneyCompact(500000, 'INR', { maximumFractionDigits: 0 }) }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't calculate your savings.")
    expect(screen.queryByText('Landed cost and margin calculator')).not.toBeInTheDocument()
    expect(errorSpy).toHaveBeenCalledWith('Savings calc failed:', expect.any(Error))
  })

  it.each([
    ['no markets', [] as CountryCode[], null],
    ['loading', ['UAE'] as CountryCode[], 'pending'],
    ['load failed', ['UAE'] as CountryCode[], 'failed'],
    ['body', ['UAE'] as CountryCode[], 'ok'],
  ])('%s: exactly one h1, Trade Deals & Savings, with the subtitle and no primary button', async (_name, markets, mode) => {
    watch(vi.spyOn(console, 'error').mockImplementation(() => {}))
    if (mode === 'pending') vi.mocked(fetchFTAAgreements).mockReturnValue(new Promise(() => {}))
    if (mode === 'failed') vi.mocked(fetchFTAAgreements).mockRejectedValue(new Error('down'))
    if (mode === 'ok') vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    render(<FTASchemes selectedCountries={markets} />)
    if (mode === 'failed') await screen.findByRole('alert')
    if (mode === 'ok') await calculator()
    const headings = screen.getAllByRole('heading', { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent('Trade Deals & Savings')
    expect(screen.getByText('Trade agreements and Indian government export benefits')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'FTA & Export Schemes' })).not.toBeInTheDocument()
    const primaries = screen.queryAllByRole('button').filter(b => b.getAttribute('data-variant') === 'primary')
    expect(primaries).toHaveLength(0)
  })

  it('Retry loading on a savings failure calls fetchBatchFTASavings again with the same arguments', async () => {
    watch(vi.spyOn(console, 'error').mockImplementation(() => {}))
    const fetchSavings = vi.mocked(fetchBatchFTASavings)
    fetchSavings.mockRejectedValueOnce(new Error('savings down'))
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    await screen.findByRole('alert')
    const calls = fetchSavings.mock.calls.length
    const lastArgs = fetchSavings.mock.calls[calls - 1]
    fetchSavings.mockResolvedValueOnce({ results: [savingsRow('UAE')] })
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    await calculator()
    expect(fetchSavings.mock.calls.length).toBe(calls + 1)
    expect(fetchSavings.mock.calls[calls]).toEqual(lastArgs)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('with no market selected the empty state shows at once, before any loading state', () => {
    vi.mocked(fetchFTAAgreements).mockReturnValue(new Promise(() => {}))
    const { container } = render(<FTASchemes selectedCountries={[]} />)
    expect(screen.getByText('No markets selected')).toBeInTheDocument()
    expect(screen.getByText('Select destination markets to see applicable trade agreements.')).toBeInTheDocument()
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('with markets selected and the load pending a busy region shows and no agreement text', () => {
    vi.mocked(fetchFTAAgreements).mockReturnValue(new Promise(() => {}))
    const { container } = render(<FTASchemes selectedCountries={threeMarkets} />)
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(screen.queryByText(/India-UAE CEPA/)).not.toBeInTheDocument()
  })

  it('the agreements table has Market, Agreement, Status, Effective and Notes columns and one row per market', async () => {
    render(<FTASchemes selectedCountries={threeMarkets} />)
    const table = await screen.findByRole('table', { name: 'Free trade agreements' })
    const heads = within(table).getAllByRole('columnheader').map(h => h.textContent)
    expect(heads).toEqual(['Market', 'Agreement', 'Status', 'Effective', 'Notes'])
    expect(within(table).getAllByRole('row')).toHaveLength(4)
    const uae = within(table).getByText('India-UAE CEPA').closest('tr') as HTMLElement
    expect(within(uae).getByText('Active')).toBeInTheDocument()
    expect(within(uae).getByText('Preferential tariff')).toBeInTheDocument()
    expect(within(uae).getByText('1 May 2022')).toBeInTheDocument()
    const eu = within(table).getByText('India-EU FTA').closest('tr') as HTMLElement
    expect(within(eu).getByText('Under negotiation')).toBeInTheDocument()
    expect(within(eu).getByText('—')).toBeInTheDocument()
  })

  it('a selected market without an agreement has no row, and none selected with an agreement says so', async () => {
    const { unmount } = render(<FTASchemes selectedCountries={['UAE', 'US'] as CountryCode[]} />)
    const table = await screen.findByRole('table', { name: 'Free trade agreements' })
    expect(within(table).getAllByRole('row')).toHaveLength(2)
    unmount()
    render(<FTASchemes selectedCountries={['US'] as CountryCode[]} />)
    expect(await screen.findByText('No agreements on file')).toBeInTheDocument()
    expect(screen.getByText('None of the selected markets has a trade agreement on file.')).toBeInTheDocument()
  })

  it('the schemes table has Scheme, Status and What it is columns with the raw status text', async () => {
    vi.mocked(fetchExportSchemes).mockResolvedValue({ schemes: [...mockSchemes, meisScheme, rosctlScheme] })
    render(<FTASchemes selectedCountries={threeMarkets} />)
    const table = await screen.findByRole('table', { name: 'Indian export schemes' })
    expect(within(table).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Scheme', 'Status', 'What it is'])
    expect(within(table).getAllByText('Active').length).toBeGreaterThan(0)
    expect(within(table).getByText('Sector-specific')).toBeInTheDocument()
    expect(within(table).getByText('Replaced by RoDTEP')).toBeInTheDocument()
    expect(within(table).getByText('Check current rates')).toBeInTheDocument()
  })

  it('no schemes shows the empty state for schemes', async () => {
    vi.mocked(fetchExportSchemes).mockResolvedValue({ schemes: [] })
    render(<FTASchemes selectedCountries={threeMarkets} />)
    expect(await screen.findByText('No export schemes on file')).toBeInTheDocument()
    expect(screen.getByText('No export schemes were returned for your account.')).toBeInTheDocument()
  })

  it('at 390 both lists are cards with the same fields and no table', async () => {
    setViewport(390)
    try {
      render(<FTASchemes selectedCountries={threeMarkets} />)
      await screen.findByText(/India-UAE CEPA/)
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText('Under negotiation')).toBeInTheDocument()
      expect(screen.getByText('1 May 2022')).toBeInTheDocument()
      expect(screen.getByText('RoDTEP')).toBeInTheDocument()
      expect(screen.getByText('Sector-specific')).toBeInTheDocument()
    } finally {
      resetViewport()
    }
  })

  it('prints no ISO date anywhere on the default page', async () => {
    render(<FTASchemes selectedCountries={threeMarkets} />)
    await screen.findByText(/India-UAE CEPA/)
    expect(isoDatesIn(pageText())).toEqual([])
  })

  it('never opens a browser dialog through load, preset clicks and an HS change', async () => {
    const alertSpy = watch(vi.spyOn(window, 'alert').mockImplementation(() => {}))
    const confirmSpy = watch(vi.spyOn(window, 'confirm').mockImplementation(() => true))
    const promptSpy = watch(vi.spyOn(window, 'prompt').mockImplementation(() => null))
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    const { rerender } = render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} />)
    await calculator()
    fireEvent.click(screen.getByRole('button', { name: formatMoneyCompact(5000000, 'INR', { maximumFractionDigits: 0 }) }))
    rerender(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    await waitFor(() => expect(fetchIndiaMFNRate).toHaveBeenCalledWith('61091000'))
    expect(alertSpy).not.toHaveBeenCalled()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(promptSpy).not.toHaveBeenCalled()
  })
})

// Rule 7: the local calendar day, not the UTC day, decides which RoDTEP rate window and which
// EU GSP note applies. Between 00:00 and 05:30 IST the two days differ.
describe('Trade deals use the local calendar day (IST early morning)', () => {
  const originalTz = process.env.TZ

  beforeAll(() => {
    process.env.TZ = 'Asia/Kolkata'
  })

  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
  })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const windowed = (over: { validFrom: string | null; validUntil: string | null }) => ({
    rate: 1.2, matchType: 'exact' as const, matchedHs: '61091000', ...over,
  })

  it('A1: at 00:30 IST on 10 Nov a row valid until 9 Nov has left the schedule', async () => {
    vi.setSystemTime(new Date('2026-11-09T19:00:00Z'))
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchRodtepRateDetailed).mockResolvedValue(windowed({ validFrom: null, validUntil: '2026-11-09' }))
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    expect(await screen.findByText(/left Appendix 4R after 2026-11-09/)).toBeInTheDocument()
    expect(screen.queryByText('RoDTEP rebate (1.2% of FOB)')).not.toBeInTheDocument()
  })

  it('A2: at 00:30 IST on 10 Nov a row valid from 10 Nov already has its rebate', async () => {
    vi.setSystemTime(new Date('2026-11-09T19:00:00Z'))
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('UAE')] })
    vi.mocked(fetchRodtepRateDetailed).mockResolvedValue(windowed({ validFrom: '2026-11-10', validUntil: null }))
    render(<FTASchemes selectedCountries={['UAE'] as CountryCode[]} selectedHsCode="61091000" />)
    expect(await screen.findByText('RoDTEP rebate (1.2% of FOB)')).toBeInTheDocument()
    expect(screen.queryByText(/is in Appendix 4R only from/)).not.toBeInTheDocument()
  })

  it('B: at 00:30 IST on 1 Jan 2027 the EU GSP note is the new-regulation note, not the S-7a suspension', async () => {
    vi.setSystemTime(new Date('2026-12-31T19:00:00Z'))
    vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [savingsRow('EU')] })
    render(<FTASchemes selectedCountries={['EU'] as CountryCode[]} selectedHsCode="39012000" />)
    expect(await screen.findByText(/^From 1 Jan 2027 the new EU GSP regulation applies/)).toBeInTheDocument()
    expect(screen.queryByText(/section S-7a/)).not.toBeInTheDocument()
  })
})

