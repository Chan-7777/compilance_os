import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { RiskAnalysis } from './RiskAnalysis'
import { estimateEmissions } from '@/lib/api'
import type { RiskResult, CountryCode } from '@/types'

vi.mock('@/lib/api', () => ({
  estimateEmissions: vi.fn(),
  sendWhatsAppOutreach: vi.fn(),
}))

describe('RiskAnalysis', () => {
  const mockRiskResults: Array<RiskResult & { country: CountryCode }> = [
    {
      country: 'EU',
      score: 72,
      level: 'high',
      factors: [
        { category: 'CBAM', severity: 'high', detail: 'Product falls under EU CBAM scope' },
        { category: 'ESG', severity: 'high', detail: 'Scope 3 emissions reporting required' },
        { category: 'Certifications', severity: 'medium', detail: '6 certifications required' },
      ],
      recommendations: [
        'Implement carbon emissions tracking',
        'Register with CBAM declarant',
      ],
    },
    {
      country: 'UAE',
      score: 28,
      level: 'low',
      factors: [
        { category: 'Trade Agreement', severity: 'positive', detail: 'India-UAE CEPA active' },
        { category: 'Certifications', severity: 'low', detail: '3 certifications required' },
      ],
      recommendations: ['File Certificate of Origin for preferential tariff'],
    },
  ]

  const defaultProps = {
    selectedProduct: 'steel',
    riskResults: mockRiskResults,
  }

  describe('Rendering', () => {
    it('renders without crashing', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByText(/risk analysis/i)).toBeInTheDocument()
    })

    it('displays product name', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getAllByText(/steel/i).length).toBeGreaterThan(0)
    })
  })

  describe('Country Risk Cards', () => {
    it('renders a card for each country', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByText(/european union/i)).toBeInTheDocument()
      expect(screen.getByText(/united arab emirates/i)).toBeInTheDocument()
    })

    it('displays risk scores for each country', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByText('72')).toBeInTheDocument()
      expect(screen.getByText('28')).toBeInTheDocument()
    })

    it('displays risk levels', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getAllByText(/high/i).length).toBeGreaterThan(0)
      expect(screen.getAllByText(/low/i).length).toBeGreaterThan(0)
    })
  })

  describe('Risk Factors', () => {
    it('displays risk factors for each country', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getAllByText(/CBAM/).length).toBeGreaterThan(0)
      expect(screen.getAllByText(/Scope 3/i).length).toBeGreaterThan(0)
    })

    it('shows factor severity badges', () => {
      render(<RiskAnalysis {...defaultProps} />)
      const highBadges = screen.getAllByText(/high/i)
      expect(highBadges.length).toBeGreaterThan(0)
    })

    it('shows positive factors', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByText(/CEPA active/i)).toBeInTheDocument()
    })
  })

  describe('Recommendations', () => {
    it('displays recommendations section', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getAllByText(/recommendations/i).length).toBeGreaterThan(0)
    })

    it('shows recommendation items', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByText(/carbon emissions tracking/i)).toBeInTheDocument()
      expect(screen.getByText(/certificate of origin/i)).toBeInTheDocument()
    })
  })

  describe('Empty State', () => {
    it('shows message when no risk results', () => {
      render(<RiskAnalysis selectedProduct="steel" riskResults={[]} />)
      expect(screen.getByText(/no markets selected/i)).toBeInTheDocument()
    })
  })

  describe('Sorting', () => {
    it('sorts countries by risk score (highest first)', () => {
      render(<RiskAnalysis {...defaultProps} />)
      const scores = screen.getAllByTestId('risk-score')
      expect(scores[0]).toHaveTextContent('72')
      expect(scores[1]).toHaveTextContent('28')
    })
  })

  describe('Characterisation before the 02.5 restyle', () => {
    const emissionsMock = vi.mocked(estimateEmissions)

    const euHigh = mockRiskResults[0]
    const uaeLow = mockRiskResults[1]

    beforeEach(() => {
      emissionsMock.mockReset()
    })

    function estimateButton() {
      return screen.getByRole('button', { name: 'Estimate emissions' })
    }

    it('subtitle reads the product, a hyphen and the market count', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByText('Steel & Iron Products - 2 markets')).toBeInTheDocument()
    })

    it('subtitle uses the singular for one market', () => {
      render(<RiskAnalysis selectedProduct="steel" riskResults={[uaeLow]} />)
      expect(screen.getByText('Steel & Iron Products - 1 market')).toBeInTheDocument()
    })

    it('shows the legend toggle and the method note', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByRole('button', { name: /How is the risk score calculated\?/ })).toBeInTheDocument()
      expect(screen.queryByText('How is this score calculated?')).not.toBeInTheDocument()
      expect(screen.getByText(/Scores come from a multi-factor model/)).toBeInTheDocument()
    })

    it('legend toggle expands to the three score bands', () => {
      render(<RiskAnalysis {...defaultProps} />)
      const toggle = screen.getByRole('button', { name: /How is the risk score calculated\?/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      expect(document.body.textContent).toContain('0-30 Low risk')
      expect(document.body.textContent).toContain('31-60 Medium risk')
      expect(document.body.textContent).toContain('61-100 High risk')
    })

    it('recommendations are list items with no bullet characters', () => {
      render(<RiskAnalysis {...defaultProps} />)
      const item = screen.getByText('Implement carbon emissions tracking')
      expect(item.tagName).toBe('LI')
      expect(screen.getByText('Register with CBAM declarant').tagName).toBe('LI')
      expect(screen.getByText('File Certificate of Origin for preferential tariff').tagName).toBe('LI')
      expect(document.body.textContent).not.toContain('•')
    })

    it('an EU market shows its CBAM note and the CBAM section', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByText(/Transitional \(reporting only until 2026/)).toBeInTheDocument()
      expect(screen.getByText(/See the CBAM section below for declarations and emissions/)).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 2, name: 'CBAM' })).toBeInTheDocument()
      expect(screen.getByText(/Carbon border rules for your steel & iron products exports/)).toBeInTheDocument()
    })

    it('a set with no CBAM market shows neither the note nor the section', () => {
      render(<RiskAnalysis selectedProduct="steel" riskResults={[uaeLow]} />)
      expect(screen.queryByText(/CBAM:/)).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { level: 2, name: 'CBAM' })).not.toBeInTheDocument()
      expect(screen.queryByText('Embedded emissions estimate')).not.toBeInTheDocument()
    })

    it('shows the weight field at 1000 and the estimate button', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByLabelText('Shipment weight (kg)')).toHaveValue(1000)
      expect(estimateButton()).toBeInTheDocument()
    })

    it('estimates with the hs code prop, the product id, IN and EU', async () => {
      emissionsMock.mockResolvedValue({ formatted: '1.2 t CO2e', factor_kind: 'generic', source: 'Climatiq', year: 2023, activity_id: 'steel-act' } as never)
      render(<RiskAnalysis {...defaultProps} hsCode="72081000" />)
      emissionsMock.mockClear()
      fireEvent.click(estimateButton())
      await waitFor(() => expect(emissionsMock).toHaveBeenCalledWith(1000, '72081000', 'IN', 'steel', 'EU'))
    })

    it('falls back to the product default hs code when none is on file', async () => {
      emissionsMock.mockResolvedValue({ formatted: '1 t', factor_kind: 'generic', activity_id: 'a' } as never)
      render(<RiskAnalysis {...defaultProps} hsCode={null} />)
      emissionsMock.mockClear()
      fireEvent.click(estimateButton())
      await waitFor(() => expect(emissionsMock).toHaveBeenCalledWith(1000, '7208.51', 'IN', 'steel', 'EU'))
    })

    it('passes the typed weight', async () => {
      emissionsMock.mockResolvedValue({ formatted: '1 t', factor_kind: 'generic', activity_id: 'a' } as never)
      render(<RiskAnalysis {...defaultProps} hsCode="72081000" />)
      emissionsMock.mockClear()
      fireEvent.change(screen.getByLabelText('Shipment weight (kg)'), { target: { value: '250' } })
      fireEvent.click(estimateButton())
      await waitFor(() => expect(emissionsMock).toHaveBeenCalledWith(250, '72081000', 'IN', 'steel', 'EU'))
    })

    it('a rejection shows the estimate-unavailable alert and logs the error', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      emissionsMock.mockRejectedValue(new Error('quota'))
      render(<RiskAnalysis {...defaultProps} />)
      emissionsMock.mockClear()
      fireEvent.click(estimateButton())
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Estimate unavailable: quota. CBAM declarations will use EU default values instead.')
      expect(errorSpy).toHaveBeenCalled()
      errorSpy.mockRestore()
    })

    it('a CBAM default success shows the figure and both factor lines', async () => {
      emissionsMock.mockResolvedValue({
        formatted: '2.4 t CO2e', factor_kind: 'cbam_default', region: 'IN', year: 2024,
        factor_name: 'Hot rolled coil', activity_id: 'act-1', cn_code: '7208',
      } as never)
      render(<RiskAnalysis {...defaultProps} />)
      fireEvent.click(estimateButton())
      expect(await screen.findByText('2.4 t CO2e')).toBeInTheDocument()
      expect(screen.getByText('Estimated emissions')).toBeInTheDocument()
      expect(screen.getByText('Emission factor')).toBeInTheDocument()
      expect(screen.getByText('EU CBAM default - IN - 2024')).toBeInTheDocument()
      expect(screen.getByText('Hot rolled coil (CN 7208)')).toBeInTheDocument()
    })

    it('a generic success shows the generic factor line and the activity id', async () => {
      emissionsMock.mockResolvedValue({
        formatted: '3 t CO2e', factor_kind: 'generic', source: 'Climatiq', year: 2022, activity_id: 'act-9',
      } as never)
      render(<RiskAnalysis {...defaultProps} />)
      fireEvent.click(estimateButton())
      expect(await screen.findByText('3 t CO2e')).toBeInTheDocument()
      expect(screen.getByText('Generic factor - Climatiq - 2022')).toBeInTheDocument()
      expect(screen.getByText('act-9')).toBeInTheDocument()
    })

    it.each(['0', ''])('makes no call when the weight is %j', (value) => {
      render(<RiskAnalysis {...defaultProps} />)
      emissionsMock.mockClear()
      fireEvent.change(screen.getByLabelText('Shipment weight (kg)'), { target: { value } })
      fireEvent.click(estimateButton())
      expect(emissionsMock).not.toHaveBeenCalled()
    })

    it('shows the busy text while estimating and ignores a second click', async () => {
      let resolve: (v: never) => void = () => {}
      emissionsMock.mockReturnValue(new Promise<never>(r => { resolve = r }))
      render(<RiskAnalysis {...defaultProps} />)
      emissionsMock.mockClear()
      fireEvent.click(estimateButton())
      const busy = await screen.findByRole('button', { name: 'Calculating…' })
      expect(busy).toHaveAttribute('aria-busy', 'true')
      expect(busy).toHaveAttribute('aria-disabled', 'true')
      fireEvent.click(busy)
      expect(emissionsMock).toHaveBeenCalledTimes(1)
      resolve({ formatted: 'done', factor_kind: 'generic', activity_id: 'a' } as never)
      expect(await screen.findByText('done')).toBeInTheDocument()
    })

    it('sorts a reversed input so the EU comes first', () => {
      render(<RiskAnalysis selectedProduct="steel" riskResults={[uaeLow, euHigh]} />)
      const scores = screen.getAllByTestId('risk-score')
      expect(scores[0]).toHaveTextContent('72')
      expect(scores[1]).toHaveTextContent('28')
    })
  })
})

describe('RiskAnalysis states, body and header (02.5-03)', () => {
  const rows: Array<RiskResult & { country: CountryCode }> = [
    {
      country: 'EU', score: 72, level: 'high',
      factors: [
        { category: 'CBAM', severity: 'high', detail: 'Product falls under EU CBAM scope' },
        { category: 'Plain', severity: 'low', detail: 'No source for this one' },
      ],
      recommendations: ['Implement carbon emissions tracking'],
    },
    {
      country: 'UAE', score: 28, level: 'low',
      factors: [{ category: 'Trade Agreement', severity: 'positive', detail: 'India-UAE CEPA active' }],
      recommendations: [],
    },
  ]

  function withWidth(width: number, run: () => void) {
    const original = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width })
    try { run() } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: original })
    }
  }

  const h1 = () => screen.getAllByRole('heading', { level: 1 })

  it('loading shows a busy region and nothing from the previous results', () => {
    const { container } = render(<RiskAnalysis selectedProduct="steel" riskResults={rows} riskStatus="loading" />)
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(screen.queryByText('European Union')).not.toBeInTheDocument()
    expect(screen.queryByText('72')).not.toBeInTheDocument()
    expect(screen.queryByText('How is the risk score calculated?')).not.toBeInTheDocument()
  })

  it('failed shows the alert and Retry loading, which calls onRetryLoad once, and nothing else', () => {
    const retry = vi.fn()
    render(<RiskAnalysis selectedProduct="steel" riskResults={rows} riskStatus="failed" onRetryLoad={retry} />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your risk scores.")
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('European Union')).not.toBeInTheDocument()
    expect(screen.queryByText('No markets selected')).not.toBeInTheDocument()
  })

  it('ready with no results and no market chosen asks for markets and offers no button', () => {
    render(<RiskAnalysis selectedProduct="steel" riskResults={[]} />)
    expect(screen.getByText('No markets selected')).toBeInTheDocument()
    expect(screen.getByText('Select destination markets to see their risk scores.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('ready with markets chosen but no results says nothing came back and offers a retry', () => {
    const retry = vi.fn()
    render(<RiskAnalysis selectedProduct="steel" riskResults={[]} selectedMarketCount={2} onRetryLoad={retry} />)
    expect(screen.getByText('No risk scores returned')).toBeInTheDocument()
    expect(screen.getByText('Nothing came back for your 2 selected markets. Retry loading to ask again.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('uses the singular for one selected market', () => {
    render(<RiskAnalysis selectedProduct="steel" riskResults={[]} selectedMarketCount={1} />)
    expect(screen.getByText('Nothing came back for your 1 selected market. Retry loading to ask again.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it.each([
    ['loading', { riskStatus: 'loading' as const, riskResults: rows }],
    ['failed', { riskStatus: 'failed' as const, riskResults: rows }],
    ['no markets', { riskResults: [] as typeof rows }],
    ['no results', { riskResults: [] as typeof rows, selectedMarketCount: 2 }],
    ['ready', { riskResults: rows }],
  ])('%s: exactly one h1, Compliance Risk Analysis, and no old h2', (_name, props) => {
    render(<RiskAnalysis selectedProduct="steel" {...props} />)
    expect(h1()).toHaveLength(1)
    expect(h1()[0]).toHaveTextContent('Compliance Risk Analysis')
    expect(screen.queryByRole('heading', { level: 2, name: 'Risk Analysis' })).not.toBeInTheDocument()
  })

  it('the subtitle is the product label alone outside the ready-with-rows state', () => {
    render(<RiskAnalysis selectedProduct="steel" riskResults={[]} />)
    expect(screen.getByText('Steel & Iron Products')).toBeInTheDocument()
  })

  it('each market is a region named by its h2, with a level badge and the score once', () => {
    render(<RiskAnalysis selectedProduct="steel" riskResults={rows} />)
    const eu = screen.getByRole('region', { name: 'European Union' })
    expect(within(eu).getByText('High risk')).toBeInTheDocument()
    expect(within(eu).getAllByText('72')).toHaveLength(1)
    expect(within(eu).getByTestId('risk-score')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'United Arab Emirates' })).getByText('Low risk')).toBeInTheDocument()
  })

  it('a factor with a source shows it and one without shows none', () => {
    render(<RiskAnalysis selectedProduct="steel" riskResults={rows} />)
    const eu = screen.getByRole('region', { name: 'European Union' })
    expect(within(eu).getByText('EU Regulation 2023/956 (CBAM)')).toBeInTheDocument()
    const plain = within(eu).getByText('No source for this one').closest('li')
    expect(plain).not.toBeNull()
    expect(plain?.querySelector('svg')).toBeNull()
  })

  it('the method note and the CBAM note are info statuses', () => {
    render(<RiskAnalysis selectedProduct="steel" riskResults={rows} />)
    const statuses = screen.getAllByRole('status').map(el => el.textContent ?? '')
    expect(statuses.some(t => t.startsWith('Scores come from a multi-factor model'))).toBe(true)
    expect(statuses.some(t => t.startsWith('CBAM: ') && t.endsWith('See the CBAM section below for declarations and emissions.'))).toBe(true)
  })

  it('two columns at 1024px and one at 900px', () => {
    const { unmount } = render(<RiskAnalysis selectedProduct="steel" riskResults={rows} />)
    const grid = () => screen.getByRole('region', { name: 'European Union' }).parentElement as HTMLElement
    expect(grid().style.gridTemplateColumns).toContain('repeat(2')
    unmount()
    withWidth(900, () => {
      render(<RiskAnalysis selectedProduct="steel" riskResults={rows} />)
      expect(grid().style.gridTemplateColumns).not.toContain('repeat(2')
    })
  })

  it('every section region holds at most one primary button, and Preview request is not primary', () => {
    const { container } = render(<RiskAnalysis selectedProduct="steel" riskResults={rows} />)
    const panel = screen.getByRole('region', { name: 'Embedded emissions estimate' })
    const primaries = within(panel).getAllByRole('button').filter(b => b.getAttribute('data-variant') === 'primary')
    expect(primaries.map(b => b.textContent)).toEqual(['Estimate emissions'])
    const perRegion = new Map<Element, number>()
    for (const b of container.querySelectorAll('button[data-variant="primary"]')) {
      const region = b.closest('section[aria-labelledby]')
      if (region) perRegion.set(region, (perRegion.get(region) ?? 0) + 1)
    }
    for (const n of perRegion.values()) expect(n).toBe(1)
    expect(screen.getByRole('button', { name: /preview request/i })).toHaveAttribute('data-variant', 'secondary')
  })

  it('a failure shows the raw message and a success shows the dl terms', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const mock = vi.mocked(estimateEmissions)
    mock.mockReset()
    mock.mockRejectedValueOnce(new Error('quota'))
    render(<RiskAnalysis selectedProduct="steel" riskResults={rows} />)
    fireEvent.click(screen.getByRole('button', { name: 'Estimate emissions' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Estimate unavailable: quota.')
    mock.mockResolvedValueOnce({ formatted: '1 t', factor_kind: 'generic', activity_id: 'a' } as never)
    fireEvent.click(screen.getByRole('button', { name: 'Estimate emissions' }))
    expect(await screen.findByText('Estimated emissions')).toBeInTheDocument()
    expect(screen.getByText('Estimated emissions').tagName).toBe('DT')
    expect(screen.getByText('Emission factor').tagName).toBe('DT')
  })
})

describe('RiskAnalysis by shipment', () => {
  const group = (destination: 'US' | 'UAE', score: number, level: 'high' | 'low') => ({
    key: `textiles|${destination}|6109`, product: 'textiles', destination, hsCode: '6109',
    shipmentIds: ['s1'], shipmentNames: [`Order ${destination}`],
    result: { country: destination, score, level, factors: [], recommendations: [] },
  })

  it('shows a section per group and a summary by level with the highest score', () => {
    render(<RiskAnalysis selectedProduct="Steel" riskResults={[]} groups={[group('US', 70, 'high'), group('UAE', 20, 'low')]} />)
    expect(screen.getByRole('heading', { name: 'HS 6109 to US' })).toBeInTheDocument()
    expect(screen.getByText('Order US')).toBeInTheDocument()
    expect(screen.getByText('1 high risk')).toBeInTheDocument()
    expect(screen.getByText('1 low risk')).toBeInTheDocument()
    expect(screen.getByText('Highest score: HS 6109 to US (70)')).toBeInTheDocument()
    expect(screen.queryByText(/steel/i)).toBeNull()
  })

  it('asks for a shipment when there is none', () => {
    const go = vi.fn()
    render(<RiskAnalysis selectedProduct="Steel" riskResults={[]} groups={[]} onGoShipments={go} />)
    expect(screen.getByText('Add a shipment to see its risk')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Go to Shipments' }))
    expect(go).toHaveBeenCalled()
  })
})
