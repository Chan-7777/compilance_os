import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { Alerts } from './Alerts'
import type { Alert } from '@/types'

describe('Alerts', () => {
  const mockAlerts: Alert[] = [
    {
      id: 1,
      type: 'deadline',
      severity: 'critical',
      country: 'EU',
      countryName: 'European Union',
      flag: '🇪🇺',
      date: '2025-12-31',
      message: 'CBAM financial adjustments begin - 30 days remaining',
    },
    {
      id: 2,
      type: 'regulation_change',
      severity: 'warning',
      country: 'UK',
      countryName: 'United Kingdom',
      flag: '🇬🇧',
      date: '2025-06-01',
      message: 'UK REACH registration deadline extended',
    },
    {
      id: 3,
      type: 'fta_update',
      severity: 'info',
      country: 'EU',
      countryName: 'European Union',
      flag: '🇪🇺',
      date: '2025-03-15',
      message: 'India-EU FTA: Round 8 announced',
    },
  ]

  const defaultProps = {
    alerts: mockAlerts,
    activeFilter: 'all' as const,
    onFilterChange: vi.fn(),
  }

  describe('Rendering', () => {
    it('renders without crashing', () => {
      render(<Alerts {...defaultProps} />)
      expect(screen.getByText(/regulatory updates/i)).toBeInTheDocument()
    })

    it('displays all alerts', () => {
      render(<Alerts {...defaultProps} />)
      expect(screen.getByText(/CBAM financial adjustments/i)).toBeInTheDocument()
      expect(screen.getByText(/UK REACH/i)).toBeInTheDocument()
      expect(screen.getByText(/India-EU FTA/i)).toBeInTheDocument()
    })
  })

  describe('Severity Filtering', () => {
    it('renders filter buttons', () => {
      render(<Alerts {...defaultProps} />)
      // Filter buttons are among multiple buttons (alert cards also have role="button")
      expect(screen.getAllByRole('button', { name: /all/i }).length).toBeGreaterThan(0)
      expect(screen.getAllByRole('button', { name: /urgent/i }).length).toBeGreaterThan(0)
      expect(screen.getAllByRole('button', { name: /review soon/i }).length).toBeGreaterThan(0)
    })

    it('calls onFilterChange when filter clicked', () => {
      const onFilterChange = vi.fn()
      render(<Alerts {...defaultProps} onFilterChange={onFilterChange} />)

      // Get all buttons matching "critical" and click the filter button (first one)
      const criticalButtons = screen.getAllByRole('button', { name: /urgent/i })
      fireEvent.click(criticalButtons[0])
      expect(onFilterChange).toHaveBeenCalledWith('critical')
    })

    it('shows only critical alerts when filtered', () => {
      render(<Alerts {...defaultProps} activeFilter="critical" />)
      expect(screen.getByText(/CBAM financial adjustments/i)).toBeInTheDocument()
      expect(screen.queryByText(/UK REACH/i)).not.toBeInTheDocument()
      expect(screen.queryByText(/India-EU FTA/i)).not.toBeInTheDocument()
    })

    it('shows only warning alerts when filtered', () => {
      render(<Alerts {...defaultProps} activeFilter="warning" />)
      expect(screen.queryByText(/CBAM financial adjustments/i)).not.toBeInTheDocument()
      expect(screen.getByText(/UK REACH/i)).toBeInTheDocument()
    })
  })

  describe('Alert Display', () => {
    it('displays the country as a chip (no flag emoji) and the name', () => {
      render(<Alerts {...defaultProps} />)
      // Multiple EU alerts, so use getAllByText. The chip prints the code, never the flag (D-17, D-12).
      expect(screen.getAllByText('EU').length).toBeGreaterThan(0)
      expect(screen.queryByText('🇪🇺')).not.toBeInTheDocument()
      expect(screen.getAllByText(/european union/i).length).toBeGreaterThan(0)
    })

    it('displays alert date', () => {
      render(<Alerts {...defaultProps} />)
      // Expand the first alert card to see date details
      const alertCards = screen.getAllByTestId('alert-card')
      fireEvent.click(alertCards[0])
      expect(screen.getByText(/Date:.*2025-12-31/)).toBeInTheDocument()
    })

    it('displays severity badges', () => {
      render(<Alerts {...defaultProps} />)
      // Severity badges are shown in the alert cards
      const alertCards = screen.getAllByTestId('alert-card')
      expect(alertCards.length).toBe(3)
      // Check for severity text in cards
      expect(screen.getAllByText(/urgent/i).length).toBeGreaterThan(0)
      expect(screen.getAllByText(/review soon/i).length).toBeGreaterThan(0)
      expect(screen.getAllByText(/fyi/i).length).toBeGreaterThan(0)
    })

    it('displays alert type', () => {
      render(<Alerts {...defaultProps} />)
      // Expand all alert cards to see type details
      const alertCards = screen.getAllByTestId('alert-card')
      alertCards.forEach(card => fireEvent.click(card))
      expect(screen.getAllByText(/deadline/i).length).toBeGreaterThan(0)
      expect(screen.getAllByText(/fta update/i).length).toBeGreaterThan(0)
    })
  })

  describe('Alert Counts', () => {
    it('displays count for each severity', () => {
      render(<Alerts {...defaultProps} />)
      expect(screen.getByTestId('count-critical')).toHaveTextContent('1')
      expect(screen.getByTestId('count-warning')).toHaveTextContent('1')
      expect(screen.getByTestId('count-info')).toHaveTextContent('1')
    })
  })

  describe('Empty State', () => {
    it('shows message when no alerts', () => {
      render(<Alerts {...defaultProps} alerts={[]} />)
      expect(screen.getByText(/no regulatory alerts/i)).toBeInTheDocument()
    })

    it('shows message when filter has no results', () => {
      const alertsWithoutInfo = mockAlerts.filter(a => a.severity !== 'info')
      render(<Alerts {...defaultProps} alerts={alertsWithoutInfo} activeFilter="info" />)
      expect(screen.getByText(/no.*alerts/i)).toBeInTheDocument()
    })
  })

  describe('Phone layout (390px)', () => {
    it('lets every alert card and its header row shrink and wrap instead of widening the page', () => {
      render(<Alerts {...defaultProps} />)
      const cards = screen.getAllByTestId('alert-card')
      expect(cards).toHaveLength(3)
      cards.forEach(card => {
        expect(parseFloat(card.style.minWidth)).toBe(0)
        // header row = the row holding the country name and the severity badge
        const nameEl = within(card).getAllByText(/european union|united kingdom/i)[0]
        const headerRow = nameEl.parentElement as HTMLElement
        expect(headerRow.style.flexWrap).toBe('wrap')
        expect(parseFloat(headerRow.style.minWidth)).toBe(0)
      })
    })

    it('gives the card content column minWidth 0 so long messages wrap inside the card', () => {
      render(<Alerts {...defaultProps} />)
      const card = screen.getAllByTestId('alert-card')[0]
      const message = within(card).getByText(/CBAM financial adjustments/i)
      expect(parseFloat((message.parentElement as HTMLElement).style.minWidth)).toBe(0)
    })

    it('marks the card, toolbar and dismiss buttons as 44px tap targets', () => {
      render(<Alerts {...defaultProps} />)
      screen.getAllByRole('button', { name: 'Dismiss alert' }).forEach(btn => {
        expect(btn).toHaveClass('tap-44')
      })
      expect(screen.getByRole('button', { name: /mark all read/i })).toHaveClass('tap-44')
      expect(screen.getAllByRole('button', { name: /^all$/i })[0]).toHaveClass('tap-44')
      expect(screen.getAllByRole('button', { name: /^fyi$/i })[0]).toHaveClass('tap-44')
    })
  })

  describe('Sorting', () => {
    it('sorts alerts by severity (critical first)', () => {
      render(<Alerts {...defaultProps} />)
      const alertCards = screen.getAllByTestId('alert-card')
      // First alert should be critical
      expect(alertCards[0]).toHaveTextContent(/CBAM/i)
    })
  })
})

describe('Alerts matched to shipments (D-11, D-12)', () => {
  const base = { type: 'regulation_change' as const, countryName: 'United States', country: 'US', flag: '', date: '2026-11-01' }
  const matched: Alert = { ...base, id: 11, severity: 'warning', message: 'US tariff change', matchedShipments: ['Cotton to Dallas', 'Yarn to Miami'], fyi: false }
  const other: Alert = { ...base, id: 12, severity: 'info', message: 'Unrelated steel notice', matchedShipments: [], fyi: true }
  const props = { alerts: [matched, other], activeFilter: 'all' as const, onFilterChange: vi.fn() }

  it('names the matching shipments on a "Review soon" alert', () => {
    render(<Alerts {...props} />)
    expect(screen.getByText('Matches: Cotton to Dallas, Yarn to Miami')).toBeInTheDocument()
  })

  it('keeps unmatched alerts in a collapsed FYI group that opens on click', () => {
    render(<Alerts {...props} />)
    expect(screen.queryByText('Unrelated steel notice')).not.toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: 'FYI (1)' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('These do not match any open shipment.')).toBeInTheDocument()
    fireEvent.click(toggle)
    expect(screen.getByText('Unrelated steel notice')).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })

  it('says why when there are no open shipments', () => {
    render(<Alerts {...props} alerts={[other]} noOpenShipments />)
    expect(screen.getByText('You have no open shipments, so these are for information only.')).toBeInTheDocument()
  })

  it('opens the group when the FYI filter is chosen', () => {
    render(<Alerts {...props} activeFilter="info" />)
    expect(screen.getByText('Unrelated steel notice')).toBeInTheDocument()
    expect(screen.queryByText('US tariff change')).not.toBeInTheDocument()
  })
})
