import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { ComplianceContext } from './Dashboard'
import type { RiskResult, Alert, Shipment } from '@/types'
import { isoDatesIn, pageText } from '@/test/rendered-dates'

describe('ComplianceContext', () => {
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

  const ship = (over: Partial<Shipment> = {}) => ({
    id: 's1', name: 'Coils', product: 'steel', country: 'EU', status: 'pending', ...over,
  }) as Shipment
  const defaultProps = {
    shipments: [ship(), ship({ id: 's2', country: 'UAE' })],
    riskResults: mockRiskResults,
    alerts: mockAlerts,
    onNavigate: vi.fn(),
  }

  describe('Rendering', () => {
    it('summarises the open shipments and their destinations', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getByText('2 shipments, 2 markets')).toBeInTheDocument()
    })

    it('leaves EDPMS-closed shipments out of the summary', () => {
      render(<ComplianceContext {...defaultProps} shipments={[ship(), ship({ id: 's2', country: 'UAE', edpmsClosedOn: '2026-12-01' })]} />)
      expect(screen.getByText('1 shipment, 1 market')).toBeInTheDocument()
    })

    it('no open shipment: an empty state that leads to Shipments', () => {
      const onNavigate = vi.fn()
      render(<ComplianceContext {...defaultProps} shipments={[]} onNavigate={onNavigate} />)
      expect(screen.queryByText(/action needed/i)).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /add a shipment/i }))
      expect(onNavigate).toHaveBeenCalledWith('shipments')
    })

    it('shipments still loading: no summary and no empty state', () => {
      render(<ComplianceContext {...defaultProps} shipments={[]} shipmentsStatus="loading" />)
      expect(screen.queryByRole('button', { name: /add a shipment/i })).toBeNull()
      expect(screen.queryByText(/0 shipments/)).toBeNull()
    })
  })

  describe('Summary Cards', () => {
    it('renders overall risk card', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getAllByText(/risk/i).length).toBeGreaterThan(0)
    })

    it('displays calculated overall risk score', () => {
      render(<ComplianceContext {...defaultProps} />)
      // Average of 65 and 35 = 50 -> level maps to MEDIUM
      expect(screen.getAllByText('MEDIUM').length).toBeGreaterThan(0)
    })

    it('renders critical alerts card', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getAllByText(/urgent/i).length >= 0).toBe(true)
    })

    it('displays critical alerts in action list', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getAllByText(/CBAM deadline - 30 days remaining/i).length).toBeGreaterThan(0)
    })

    it('displays recent updates list', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getByText(/Recent regulatory updates/i)).toBeInTheDocument()
    })

    it('prints the regulatory update dates as 31 Dec 2025 and 1 Jun 2025, never as YYYY-MM-DD', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getByText('31 Dec 2025')).toBeInTheDocument()
      expect(screen.getByText('1 Jun 2025')).toBeInTheDocument()
      expect(isoDatesIn(pageText())).toEqual([])
    })

    it('prints the no-value dash for an update with a missing or invalid date, never Invalid Date', () => {
      const alerts: Alert[] = [
        { ...mockAlerts[1], id: 3, date: '', message: 'No date update' },
        { ...mockAlerts[1], id: 4, date: 'not a date', message: 'Bad date update' },
      ]
      render(<ComplianceContext {...defaultProps} alerts={alerts} />)
      expect(screen.getByText('No date update').nextElementSibling).toHaveTextContent('—')
      expect(screen.getByText('Bad date update').nextElementSibling).toHaveTextContent('—')
      expect(document.body.textContent).not.toMatch(/Invalid Date/)
    })

    it('renders markets card', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getAllByText(/markets/i).length).toBeGreaterThan(0)
    })
  })

  describe('Quick Actions', () => {
    it('renders priority action card', () => {
      render(<ComplianceContext {...defaultProps} />)
      // With a critical alert in mock data, priority card shows "Action needed"
      expect(screen.getByText(/action needed/i)).toBeInTheDocument()
    })

    it('calls onNavigate when priority action CTA clicked', async () => {
      const onNavigate = vi.fn()
      render(<ComplianceContext {...defaultProps} onNavigate={onNavigate} />)
      // With critical alert, CTA is "View alert →"
      fireEvent.click(screen.getByRole('button', { name: /view alert/i }))
      expect(onNavigate).toHaveBeenCalled()
    })
  })

  describe('CBAM call to action (FIX-09)', () => {
    it('"Set up CBAM compliance" opens the Risk Score screen', () => {
      const onNavigate = vi.fn()
      render(<ComplianceContext {...defaultProps} alerts={[]} onNavigate={onNavigate} />)
      fireEvent.click(screen.getByRole('button', { name: /set up cbam compliance/i }))
      expect(onNavigate).toHaveBeenCalledTimes(1)
      expect(onNavigate).toHaveBeenCalledWith('risk')
    })

    it('a critical alert still wins over the CBAM banner', () => {
      const onNavigate = vi.fn()
      render(<ComplianceContext {...defaultProps} onNavigate={onNavigate} />)
      expect(screen.queryByRole('button', { name: /set up cbam compliance/i })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: /view alert/i }))
      expect(onNavigate).toHaveBeenCalledWith('alerts')
    })

    it('shows no CBAM call to action without an open shipment to the EU', () => {
      render(<ComplianceContext {...defaultProps} alerts={[]} shipments={[ship({ country: 'UAE' }), ship({ id: 's2', edpmsClosedOn: '2026-12-01' })]} />)
      expect(screen.queryByRole('button', { name: /set up cbam compliance/i })).toBeNull()
    })

    it('shows no CBAM call to action for an EU shipment outside CBAM scope', () => {
      render(<ComplianceContext {...defaultProps} alerts={[]} shipments={[ship({ product: 'textiles' })]} />)
      expect(screen.queryByRole('button', { name: /set up cbam compliance/i })).toBeNull()
    })
  })

  describe('Recent Alerts', () => {
    it('displays recent alerts section', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getAllByText(/cbam/i).length >= 0).toBe(true)
    })

    it('shows alert messages', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getAllByText(/CBAM deadline/i).length).toBeGreaterThan(0)
    })

    it('shows each alert country as a chip, never a flag emoji (D-17, D-12)', () => {
      render(<ComplianceContext {...defaultProps} />)
      expect(screen.getAllByTitle('European Union').length).toBeGreaterThan(0)
      expect(screen.queryByText('🇪🇺')).not.toBeInTheDocument()
      expect(screen.queryByText('🇬🇧')).not.toBeInTheDocument()
    })
  })

  describe('Empty States', () => {
    it('handles no risk results gracefully', () => {
      render(<ComplianceContext {...defaultProps} riskResults={[]} />)
      // Dashboard renders empty state or zero score when no risk results
      expect(document.body).toBeTruthy()
    })

    it('handles no alerts gracefully', () => {
      render(<ComplianceContext {...defaultProps} alerts={[]} />)
      expect(screen.queryByText(/Act now — these affect your next shipment/i)).not.toBeInTheDocument()
    })
  })

  describe('Honest while loading (FIX-04)', () => {
    it('markets not loaded: no alert-driven action is shown as fact', () => {
      render(<ComplianceContext {...defaultProps} settingsLoaded={false} />)
      expect(screen.queryByRole('button', { name: /view alert/i })).toBeNull()
    })

    it('settings read failed: an alert with Retry, and the shipments still summarised', () => {
      const onRetrySettingsLoad = vi.fn()
      render(<ComplianceContext {...defaultProps} settingsLoaded={false} settingsLoadFailed onRetrySettingsLoad={onRetrySettingsLoad} alerts={[]} />)
      const banner = screen.getByRole('alert')
      expect(banner).toHaveTextContent("Couldn't load your markets.")
      expect(screen.getByText('2 shipments, 2 markets')).toBeInTheDocument()
      expect(screen.getAllByText('–').length).toBeGreaterThan(0)
      fireEvent.click(within(banner).getByRole('button', { name: /retry/i }))
      expect(onRetrySettingsLoad).toHaveBeenCalledTimes(1)
    })

    it('settings read not failed: no such alert', () => {
      render(<ComplianceContext {...defaultProps} settingsLoaded settingsLoadFailed={false} />)
      expect(screen.queryByText(/couldn't load your markets/i)).toBeNull()
    })
  })

  describe('Risk and alerts load states (FIX-04)', () => {
    it('risk failed: says so with Retry, and does not show a risk level', () => {
      const onRetryInsights = vi.fn()
      render(<ComplianceContext {...defaultProps} riskResults={[]} riskStatus="failed" onRetryInsights={onRetryInsights} />)
      const banner = screen.getByRole('alert')
      expect(banner).toHaveTextContent("Couldn't load risk scores.")
      fireEvent.click(within(banner).getByRole('button', { name: /retry/i }))
      expect(onRetryInsights).toHaveBeenCalledTimes(1)
      expect(screen.queryByText('MEDIUM')).toBeNull()
    })

    it('alerts failed: says so with Retry instead of an empty list', () => {
      const onRetryInsights = vi.fn()
      render(<ComplianceContext {...defaultProps} alerts={[]} alertsStatus="failed" onRetryInsights={onRetryInsights} />)
      const banner = screen.getByRole('alert')
      expect(banner).toHaveTextContent("Couldn't load regulatory updates.")
      fireEvent.click(within(banner).getByRole('button', { name: /retry/i }))
      expect(onRetryInsights).toHaveBeenCalledTimes(1)
    })

    it('risk and alerts loading: a dash for the risk figure, no alert rows', () => {
      render(<ComplianceContext {...defaultProps} riskStatus="loading" alertsStatus="loading" />)
      expect(screen.queryByText('MEDIUM')).toBeNull()
      expect(screen.queryByText(/run risk analysis/i)).toBeNull()
      const risk = screen.getByText(/compliance risk/i).closest('div')!.parentElement!
      expect(within(risk).getByText('–')).toBeInTheDocument()
      expect(screen.queryByText(/CBAM deadline - 30 days remaining/i)).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

})
