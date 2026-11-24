import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { Dashboard } from './Dashboard'
import type { RiskResult, Alert, CompanyProfile } from '@/types'
import { isoDatesIn, pageText } from '@/test/rendered-dates'

describe('Dashboard', () => {
  const mockProfile: CompanyProfile = { name: 'Test Corp', size: 'small' }
  const mockRiskResults: RiskResult[] = [
    {
      score: 65,
      level: 'high',
      factors: [{ category: 'CBAM', severity: 'high', detail: 'CBAM applies' }],
      recommendations: ['Track emissions'],
    },
    {
      score: 35,
      level: 'medium',
      factors: [{ category: 'Trade Agreement', severity: 'positive', detail: 'CEPA active' }],
      recommendations: ['File CoO'],
    },
  ]
  const mockAlerts: Alert[] = [
    {
      id: 1,
      type: 'deadline',
      severity: 'critical',
      country: 'EU',
      countryName: 'European Union',
      flag: '🇪🇺',
      date: '2025-12-31',
      message: 'CBAM deadline - 30 days remaining',
    },
    {
      id: 2,
      type: 'regulation_change',
      severity: 'warning',
      country: 'UK',
      countryName: 'United Kingdom',
      flag: '🇬🇧',
      date: '2025-06-01',
      message: 'UK REACH update',
    },
  ]

  const defaultProps = {
    companyProfile: mockProfile,
    selectedProduct: 'steel',
    selectedCountries: ['EU', 'UAE'] as const,
    riskResults: mockRiskResults,
    alerts: mockAlerts,
    onNavigate: vi.fn(),
  }

  describe('Rendering', () => {
    it('renders without crashing', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getByText(/good to see you/i)).toBeInTheDocument()
    })

    it('displays company name', () => {
      render(<Dashboard {...defaultProps} />)
      // Greeting shows first word of name: "Good to see you, Test"
      expect(screen.getByText(/good to see you, test/i)).toBeInTheDocument()
    })

    it('displays product category', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getByText(/steel/i)).toBeInTheDocument()
    })

    it('displays market count', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getAllByText(/2 market/i).length).toBeGreaterThan(0)
    })
  })

  describe('Summary Cards', () => {
    it('renders overall risk card', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getAllByText(/risk/i).length).toBeGreaterThan(0)
    })

    it('displays calculated overall risk score', () => {
      render(<Dashboard {...defaultProps} />)
      // Average of 65 and 35 = 50 -> level maps to MEDIUM
      expect(screen.getAllByText('MEDIUM').length).toBeGreaterThan(0)
    })

    it('renders critical alerts card', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getAllByText(/urgent/i).length >= 0).toBe(true)
    })

    it('displays critical alerts in action list', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getAllByText(/CBAM deadline - 30 days remaining/i).length).toBeGreaterThan(0)
    })

    it('displays recent updates list', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getByText(/Recent regulatory updates/i)).toBeInTheDocument()
    })

    it('prints the regulatory update dates as 31 Dec 2025 and 1 Jun 2025, never as YYYY-MM-DD', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getByText('31 Dec 2025')).toBeInTheDocument()
      expect(screen.getByText('1 Jun 2025')).toBeInTheDocument()
      expect(isoDatesIn(pageText())).toEqual([])
    })

    it('prints the no-value dash for an update with a missing or invalid date, never Invalid Date', () => {
      const alerts: Alert[] = [
        { ...mockAlerts[1], id: 3, date: '', message: 'No date update' },
        { ...mockAlerts[1], id: 4, date: 'not a date', message: 'Bad date update' },
      ]
      render(<Dashboard {...defaultProps} alerts={alerts} />)
      expect(screen.getByText('No date update').nextElementSibling).toHaveTextContent('—')
      expect(screen.getByText('Bad date update').nextElementSibling).toHaveTextContent('—')
      expect(document.body.textContent).not.toMatch(/Invalid Date/)
    })

    it('renders markets card', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getAllByText(/markets/i).length).toBeGreaterThan(0)
    })
  })

  describe('Quick Actions', () => {
    it('renders priority action card', () => {
      render(<Dashboard {...defaultProps} />)
      // With a critical alert in mock data, priority card shows "Action needed"
      expect(screen.getByText(/action needed/i)).toBeInTheDocument()
    })

    it('calls onNavigate when priority action CTA clicked', async () => {
      const onNavigate = vi.fn()
      render(<Dashboard {...defaultProps} onNavigate={onNavigate} />)
      // With critical alert, CTA is "View alert →"
      fireEvent.click(screen.getByRole('button', { name: /view alert/i }))
      expect(onNavigate).toHaveBeenCalled()
    })
  })

  describe('CBAM call to action (FIX-09)', () => {
    it('"Set up CBAM compliance" opens the Risk Score screen', () => {
      const onNavigate = vi.fn()
      render(<Dashboard {...defaultProps} alerts={[]} onNavigate={onNavigate} />)
      fireEvent.click(screen.getByRole('button', { name: /set up cbam compliance/i }))
      expect(onNavigate).toHaveBeenCalledTimes(1)
      expect(onNavigate).toHaveBeenCalledWith('risk')
    })

    it('a critical alert still wins over the CBAM banner', () => {
      const onNavigate = vi.fn()
      render(<Dashboard {...defaultProps} onNavigate={onNavigate} />)
      expect(screen.queryByRole('button', { name: /set up cbam compliance/i })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /view alert/i }))
      expect(onNavigate).toHaveBeenCalledWith('alerts')
    })

    it('shows no CBAM call to action when EU is not selected', () => {
      render(<Dashboard {...defaultProps} alerts={[]} selectedCountries={['UAE']} />)
      expect(screen.queryByRole('button', { name: /set up cbam compliance/i })).toBeNull()
    })

    it('shows no CBAM call to action for a product outside CBAM scope', () => {
      render(<Dashboard {...defaultProps} alerts={[]} selectedProduct="textiles" />)
      expect(screen.queryByRole('button', { name: /set up cbam compliance/i })).toBeNull()
    })
  })

  describe('Recent Alerts', () => {
    it('displays recent alerts section', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getAllByText(/cbam/i).length >= 0).toBe(true)
    })

    it('shows alert messages', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getAllByText(/CBAM deadline/i).length).toBeGreaterThan(0)
    })

    it('shows each alert country as a chip, never a flag emoji (D-17, D-12)', () => {
      render(<Dashboard {...defaultProps} />)
      expect(screen.getAllByTitle('European Union').length).toBeGreaterThan(0)
      expect(screen.queryByText('🇪🇺')).not.toBeInTheDocument()
      expect(screen.queryByText('🇬🇧')).not.toBeInTheDocument()
    })
  })

  describe('Empty States', () => {
    it('handles no risk results gracefully', () => {
      render(<Dashboard {...defaultProps} riskResults={[]} />)
      // Dashboard renders empty state or zero score when no risk results
      expect(document.body).toBeTruthy()
    })

    it('handles no alerts gracefully', () => {
      render(<Dashboard {...defaultProps} alerts={[]} />)
      expect(screen.queryByText(/Act now — these affect your next shipment/i)).not.toBeInTheDocument()
    })
  })

  describe('Honest while loading (FIX-04)', () => {
    it('shipments loading: shows a dash, never "No shipments yet" or a rupee zero', () => {
      render(<Dashboard {...defaultProps} shipmentsStatus="loading" />)
      expect(screen.queryByText(/no shipments yet/i)).toBeNull()
      expect(screen.queryByText(/₹0/)).toBeNull()
      const tile = screen.getByText(/active shipments/i).closest('div')!.parentElement!
      expect(within(tile).getByText('–')).toBeInTheDocument()
      const rodtep = screen.getByText(/rodtep refund est/i).closest('div')!.parentElement!
      expect(within(rodtep).getByText('–')).toBeInTheDocument()
    })

    it('shipments failed: an alert with Retry that re-runs the load, not an empty account', () => {
      const onRetryShipments = vi.fn()
      render(<Dashboard {...defaultProps} shipmentsStatus="failed" onRetryShipments={onRetryShipments} />)
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your shipments.")
      expect(screen.queryByText(/no shipments yet/i)).toBeNull()
      fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: /retry/i }))
      expect(onRetryShipments).toHaveBeenCalledTimes(1)
    })

    it('shipments ready with none on file still says "No shipments yet"', () => {
      render(<Dashboard {...defaultProps} shipmentsStatus="ready" shipments={[]} />)
      expect(screen.getByText(/no shipments yet/i)).toBeInTheDocument()
    })

    it('settings not loaded: the default markets and product are not shown as the users own', () => {
      render(<Dashboard {...defaultProps} settingsLoaded={false} alerts={[]} />)
      expect(screen.queryByText(/steel/i)).toBeNull()
      expect(screen.queryByText(/2 markets/i)).toBeNull()
      expect(screen.queryByRole('button', { name: /set up cbam compliance/i })).toBeNull()
    })

    it('settings loaded: markets and product show as before', () => {
      render(<Dashboard {...defaultProps} settingsLoaded />)
      expect(screen.getByText(/steel/i)).toBeInTheDocument()
      expect(screen.getAllByText(/2 markets/i).length).toBeGreaterThan(0)
    })

    it('settings read failed: an alert with Retry, and the defaults still are not shown as the users own', () => {
      const onRetrySettingsLoad = vi.fn()
      render(<Dashboard {...defaultProps} settingsLoaded={false} settingsLoadFailed onRetrySettingsLoad={onRetrySettingsLoad} alerts={[]} />)
      const banner = screen.getByRole('alert')
      expect(banner).toHaveTextContent("Couldn't load your product and markets.")
      expect(screen.queryByText(/steel/i)).toBeNull()
      expect(screen.queryByText(/2 markets/i)).toBeNull()
      expect(screen.getAllByText('–').length).toBeGreaterThan(0)
      fireEvent.click(within(banner).getByRole('button', { name: /retry/i }))
      expect(onRetrySettingsLoad).toHaveBeenCalledTimes(1)
    })

    it('settings read not failed: no such alert', () => {
      render(<Dashboard {...defaultProps} settingsLoaded settingsLoadFailed={false} />)
      expect(screen.queryByText(/couldn't load your product and markets/i)).toBeNull()
    })
  })

  describe('Risk and alerts load states (FIX-04)', () => {
    it('risk failed: says so with Retry, and does not show a risk level', () => {
      const onRetryInsights = vi.fn()
      render(<Dashboard {...defaultProps} riskResults={[]} riskStatus="failed" onRetryInsights={onRetryInsights} />)
      const banner = screen.getByRole('alert')
      expect(banner).toHaveTextContent("Couldn't load risk scores.")
      fireEvent.click(within(banner).getByRole('button', { name: /retry/i }))
      expect(onRetryInsights).toHaveBeenCalledTimes(1)
      expect(screen.queryByText('MEDIUM')).toBeNull()
    })

    it('alerts failed: says so with Retry instead of an empty list', () => {
      const onRetryInsights = vi.fn()
      render(<Dashboard {...defaultProps} alerts={[]} alertsStatus="failed" onRetryInsights={onRetryInsights} />)
      const banner = screen.getByRole('alert')
      expect(banner).toHaveTextContent("Couldn't load regulatory updates.")
      fireEvent.click(within(banner).getByRole('button', { name: /retry/i }))
      expect(onRetryInsights).toHaveBeenCalledTimes(1)
    })

    it('risk and alerts loading: a dash for the risk figure, no alert rows', () => {
      render(<Dashboard {...defaultProps} riskStatus="loading" alertsStatus="loading" />)
      expect(screen.queryByText('MEDIUM')).toBeNull()
      expect(screen.queryByText(/run risk analysis/i)).toBeNull()
      const risk = screen.getByText(/compliance risk/i).closest('div')!.parentElement!
      expect(within(risk).getByText('–')).toBeInTheDocument()
      expect(screen.queryByText(/CBAM deadline - 30 days remaining/i)).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  describe('RoDTEP headline and indicative estimate (FIX-27)', () => {
    const estimate = { amountInr: 1_125_000, turnoverMidpointInr: 150_000_000, ratePct: 0.75, hsCode: '72081000', hsFromCategory: false }
    const rodtepTile = () => screen.getByText(/rodtep refund est/i).closest('div')!.parentElement!

    it('unclaimed on shipping bills is the headline; the estimate is a labelled secondary line with its basis', () => {
      render(<Dashboard {...defaultProps} rodtepUnclaimed={250000} rodtepEstimate={estimate} />)
      const tile = rodtepTile()
      // Exact text, not whitespace-normalised: the gap before L is U+00A0 (D-25).
      const headline = within(tile).getByText((_, el) => el?.textContent === '₹2.5 L' && el.children.length === 0)
      expect(headline.textContent).toBe('₹2.5 L')
      expect(within(tile).getByText(/unclaimed on your shipping bills/i)).toBeInTheDocument()
      const line = within(tile).getByText(/indicative/i)
      expect(line.textContent).toContain('₹15 Cr')
      expect(line.textContent).not.toContain('15.0')
      expect(line.textContent).toContain('₹11.25 L')
      expect(line).toHaveTextContent('0.75%')
      expect(line).toHaveTextContent('72081000')
      expect(line).not.toHaveTextContent(/product category/i)
      expect(screen.queryByText(/rough estimate from your turnover band/i)).toBeNull()
    })

    it('no shipping bills: the headline is the import prompt, not a rupee figure; the estimate stays secondary', () => {
      render(<Dashboard {...defaultProps} rodtepUnclaimed={null} rodtepEstimate={estimate} />)
      const tile = rodtepTile()
      expect(within(tile).getByText('Import shipping bills to see what you are owed')).toBeInTheDocument()
      // The only rupee text is inside the indicative line.
      const rupeeNodes = within(tile).queryAllByText(/₹/)
      expect(rupeeNodes).toHaveLength(1)
      expect(rupeeNodes[0]).toHaveTextContent(/indicative/i)
    })

    it('says when the HS code came from the product category', () => {
      render(<Dashboard {...defaultProps} rodtepEstimate={{ ...estimate, hsFromCategory: true }} />)
      expect(within(rodtepTile()).getByText(/indicative/i)).toHaveTextContent(/HS from your product category/i)
    })

    it('the estimate is never in the large result styling', () => {
      render(<Dashboard {...defaultProps} rodtepUnclaimed={null} rodtepEstimate={estimate} />)
      const line = within(rodtepTile()).getByText(/indicative/i)
      expect(line.style.fontSize).not.toBe('2.25rem')
      expect(line.style.color).not.toBe('')
      expect(line.style.color).not.toMatch(/22c55e|16a34a|rgb\(22, 163, 74\)|rgb\(34, 197, 94\)/i)
    })

    it('HS code not in the schedule: shows the note and no estimate figure', () => {
      render(<Dashboard {...defaultProps} rodtepUnclaimed={null} rodtepEstimate={null} rodtepEstimateNote="No RoDTEP rate on file for HS 99999999." />)
      const tile = rodtepTile()
      expect(within(tile).getByText(/No RoDTEP rate on file for HS 99999999/)).toBeInTheDocument()
      expect(within(tile).queryByText(/indicative/i)).toBeNull()
      expect(within(tile).queryAllByText(/₹/)).toHaveLength(0)
    })

    it('no estimate and no note: no estimate line at all', () => {
      render(<Dashboard {...defaultProps} rodtepUnclaimed={null} rodtepEstimate={null} />)
      expect(within(rodtepTile()).queryByText(/indicative/i)).toBeNull()
    })
  })
})
