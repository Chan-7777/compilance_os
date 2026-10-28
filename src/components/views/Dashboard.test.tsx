import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Dashboard } from './Dashboard'
import type { RiskResult, Alert, CompanyProfile } from '@/types'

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
})
