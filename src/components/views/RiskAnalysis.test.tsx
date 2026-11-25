import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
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

    it('known gap (02.5-03): subtitle uses a middle dot and market(s)', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByText('Steel & Iron Products · 2 markets')).toBeInTheDocument()
    })

    it('subtitle uses the singular for one market', () => {
      render(<RiskAnalysis selectedProduct="steel" riskResults={[uaeLow]} />)
      expect(screen.getByText('Steel & Iron Products · 1 market')).toBeInTheDocument()
    })

    it('shows the legend toggle and the method note', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByRole('button', { name: /How is the risk score calculated\?/ })).toBeInTheDocument()
      expect(screen.getByText('How is this score calculated?')).toBeInTheDocument()
      expect(screen.getByText(/Scores are computed using a multi-factor model/)).toBeInTheDocument()
    })

    it('legend toggle expands to the three score bands', () => {
      render(<RiskAnalysis {...defaultProps} />)
      const toggle = screen.getByRole('button', { name: /How is the risk score calculated\?/ })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText(/Low Risk/)).toBeInTheDocument()
      expect(screen.getByText(/Medium Risk/)).toBeInTheDocument()
      expect(screen.getByText(/High Risk/)).toBeInTheDocument()
    })

    it('known gap (02.5-03): recommendations carry a bullet character', () => {
      render(<RiskAnalysis {...defaultProps} />)
      expect(screen.getByText('• Implement carbon emissions tracking')).toBeInTheDocument()
      expect(screen.getByText('• Register with CBAM declarant')).toBeInTheDocument()
      expect(screen.getByText('• File Certificate of Origin for preferential tariff')).toBeInTheDocument()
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
      expect(screen.getByLabelText('Shipment weight')).toHaveValue(1000)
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
      fireEvent.change(screen.getByLabelText('Shipment weight'), { target: { value: '250' } })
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
      expect(screen.getByText('EU CBAM default · IN · 2024')).toBeInTheDocument()
      expect(screen.getByText('Hot rolled coil (CN 7208)')).toBeInTheDocument()
    })

    it('a generic success shows the generic factor line and the activity id', async () => {
      emissionsMock.mockResolvedValue({
        formatted: '3 t CO2e', factor_kind: 'generic', source: 'Climatiq', year: 2022, activity_id: 'act-9',
      } as never)
      render(<RiskAnalysis {...defaultProps} />)
      fireEvent.click(estimateButton())
      expect(await screen.findByText('3 t CO2e')).toBeInTheDocument()
      expect(screen.getByText('Generic factor · Climatiq · 2022')).toBeInTheDocument()
      expect(screen.getByText('act-9')).toBeInTheDocument()
    })

    it.each(['0', ''])('makes no call when the weight is %j', (value) => {
      render(<RiskAnalysis {...defaultProps} />)
      emissionsMock.mockClear()
      fireEvent.change(screen.getByLabelText('Shipment weight'), { target: { value } })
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
      expect(busy).toBeDisabled()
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
