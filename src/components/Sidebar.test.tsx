import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { ds } from '@theme/ds'
import { Sidebar } from './Sidebar'
import { NAV_SECTIONS } from './nav-config'

describe('Sidebar', () => {
  const defaultProps = {
    currentView: 'dashboard' as const,
    onNavigate: vi.fn(),
    alertCount: 3,
  }

  describe('Rendering', () => {
    it('renders without crashing', () => {
      render(<Sidebar {...defaultProps} />)
      expect(screen.getByRole('navigation')).toBeInTheDocument()
    })

    it('displays app title', () => {
      render(<Sidebar {...defaultProps} />)
      expect(screen.getByText(/complianceos/i)).toBeInTheDocument()
    })
  })

  describe('Navigation Items', () => {
    it('renders all navigation items', () => {
      render(<Sidebar {...defaultProps} />)
      expect(screen.getByText(/dashboard/i)).toBeInTheDocument()
      expect(screen.getByText(/risk score/i)).toBeInTheDocument()
      expect(screen.getByText(/my checklist/i)).toBeInTheDocument()
      expect(screen.getByText(/regulatory updates/i)).toBeInTheDocument()
      expect(screen.getByText(/trade deals/i)).toBeInTheDocument()
      expect(screen.getByText(/shipments/i)).toBeInTheDocument()
    })

    it('highlights active navigation item', () => {
      render(<Sidebar {...defaultProps} currentView="risk" />)
      const riskItem = screen.getByRole('button', { name: /risk score/i })
      expect(riskItem).toHaveAttribute('aria-current', 'page')
    })

    it('calls onNavigate when item clicked', () => {
      const onNavigate = vi.fn()
      render(<Sidebar {...defaultProps} onNavigate={onNavigate} />)

      fireEvent.click(screen.getByText(/risk score/i))
      expect(onNavigate).toHaveBeenCalledWith('risk')
    })
  })

  describe('Buy credits', () => {
    it('has a Buy credits button that opens the upgrade view', () => {
      const onNavigate = vi.fn()
      render(<Sidebar {...defaultProps} onNavigate={onNavigate} />)

      fireEvent.click(screen.getByRole('button', { name: 'Buy credits' }))
      expect(onNavigate).toHaveBeenCalledWith('upgrade')
    })

    it('marks Buy credits as the current page when it is open', () => {
      render(<Sidebar {...defaultProps} currentView="upgrade" />)
      expect(screen.getByRole('button', { name: 'Buy credits' })).toHaveAttribute('aria-current', 'page')
    })
  })

  describe('Alert Badge', () => {
    it('displays alert count on alerts nav item', () => {
      render(<Sidebar {...defaultProps} alertCount={5} />)
      expect(screen.getByTestId('alert-badge')).toHaveTextContent('5')
    })

    it('hides badge when no alerts', () => {
      render(<Sidebar {...defaultProps} alertCount={0} />)
      expect(screen.queryByTestId('alert-badge')).not.toBeInTheDocument()
    })
  })

  describe('Navigation Icons', () => {
    it('displays icons for each nav item', () => {
      render(<Sidebar {...defaultProps} />)
      // Icons are rendered as part of nav items
      const navItems = screen.getAllByRole('button')
      expect(navItems.length).toBeGreaterThanOrEqual(6)
    })
  })

  describe('Settings/Config', () => {
    it('renders settings button', () => {
      render(<Sidebar {...defaultProps} />)
      expect(screen.getByRole('button', { name: /settings|config/i })).toBeInTheDocument()
    })

    it('calls onNavigate with settings when clicked', () => {
      const onNavigate = vi.fn()
      render(<Sidebar {...defaultProps} onNavigate={onNavigate} />)

      fireEvent.click(screen.getByRole('button', { name: /settings|config/i }))
      expect(onNavigate).toHaveBeenCalledWith('settings')
    })
  })

  describe('Accessibility', () => {
    it('has navigation landmark', () => {
      render(<Sidebar {...defaultProps} />)
      expect(screen.getByRole('navigation')).toBeInTheDocument()
    })

    it('nav items are keyboard accessible', () => {
      render(<Sidebar {...defaultProps} />)
      const dashboardButton = screen.getByRole('button', { name: /dashboard/i })
      dashboardButton.focus()
      expect(document.activeElement).toBe(dashboardButton)
    })
  })
})

// Plan 02.1-04: the approved light sidebar (D-09, D-11, DS-04). Items, labels, order
// and drawer behaviour are unchanged; only the look and the icons moved.
const ORDER_ALL = [
  'Dashboard', 'My Checklist', 'CA Dashboard',
  'Shipments', 'Invoices', 'Masters',
  'Risk Score', 'Trade Deals', 'EU Compliance', 'Label Checker', 'Contract Review', 'Document Review',
  'RoDTEP Recovery', 'IGST Refunds', 'BRC / FIRC', 'AA & EPCG',
  'Regulatory Updates',
  'Settings', 'Buy credits',
]

function lastLucideClass(svg: Element): string {
  const tokens = (svg.getAttribute('class') ?? '').match(/lucide-[a-z0-9-]+/g) ?? []
  return tokens[tokens.length - 1] ?? ''
}

describe('Sidebar on the design system', () => {
  const full = { currentView: 'dashboard' as const, onNavigate: vi.fn(), alertCount: 3, euEnabled: true, caEnabled: true }
  const navTitles = () => within(screen.getByRole('navigation')).getAllByRole('button').map(b => b.getAttribute('title'))

  it('lists the grouped order, with Settings and Buy credits pinned, then Logout', () => {
    render(<Sidebar {...full} />)
    expect(navTitles()).toEqual([...ORDER_ALL, 'Logout'])
  })

  it('leaves out EU Compliance and CA Dashboard unless enabled', () => {
    render(<Sidebar currentView="dashboard" onNavigate={vi.fn()} />)
    const expected = ORDER_ALL.filter(l => l !== 'EU Compliance' && l !== 'CA Dashboard').concat(['Logout'])
    expect(navTitles()).toEqual(expected)
  })

  it('shows 19 distinct lucide icons on the 19 items, plus Logout, all 20px at stroke 1.5', () => {
    render(<Sidebar {...full} />)
    const buttons = within(screen.getByRole('navigation')).getAllByRole('button')
    expect(buttons).toHaveLength(20)
    const classes = buttons.map(b => {
      const svg = b.querySelector('svg')
      expect(svg).not.toBeNull()
      expect(svg?.getAttribute('stroke-width')).toBe('1.5')
      expect(svg?.getAttribute('width')).toBe('20')
      expect(svg?.getAttribute('height')).toBe('20')
      return lastLucideClass(svg as Element)
    })
    expect(new Set(classes).size).toBe(20)
    expect(classes[19]).toBe('lucide-log-out')
  })

  it('gives Buy credits the Layers icon as a normal nav item, not an orange pill', () => {
    render(<Sidebar {...full} />)
    const up = screen.getByRole('button', { name: 'Buy credits' })
    expect(up.querySelector('svg.lucide-layers')).not.toBeNull()
    expect(up.className).toContain('ds-nav-item')
  })

  it('is a light surface with a 1px right border and scrolls inside its own container', () => {
    render(<Sidebar {...full} />)
    const nav = screen.getByRole('navigation')
    expect(nav).toHaveStyle({
      backgroundColor: ds.nav.surface,
      borderRight: `1px solid ${ds.nav.border}`,
      overflowY: 'auto',
      width: '228px',
    })
  })

  it('styles the active item teal with a 2px teal bar, and inactive items in the text colour', () => {
    render(<Sidebar {...full} currentView="risk" />)
    const active = screen.getByRole('button', { name: /risk score/i })
    expect(active).toHaveAttribute('aria-current', 'page')
    expect(active).toHaveStyle({ color: ds.colors.accent, borderLeft: `2px solid ${ds.colors.accent}` })
    const other = screen.getByRole('button', { name: /shipments/i })
    expect(other).toHaveStyle({ color: ds.colors.text })
    expect(other.hasAttribute('aria-current')).toBe(false)
  })

  it('makes every nav item 44px high', () => {
    render(<Sidebar {...full} />)
    for (const b of within(screen.getByRole('navigation')).getAllByRole('button')) {
      expect(b.style.minHeight).toBe('44px')
    }
  })

  it('shows the ComplianceOS wordmark beside a ShieldCheck icon, with no filled accent square', () => {
    render(<Sidebar {...full} />)
    const nav = screen.getByRole('navigation')
    expect(within(nav).getByText('ComplianceOS')).toBeInTheDocument()
    expect(nav.querySelector('svg.lucide-shield-check')).not.toBeNull()
    for (const el of Array.from(nav.querySelectorAll<HTMLElement>('*'))) {
      expect(el.style.backgroundColor).not.toBe('rgb(15, 118, 110)')
    }
  })

  it('shows the alert count in a danger badge with the alert-badge test id', () => {
    render(<Sidebar {...full} alertCount={5} />)
    const holder = screen.getByTestId('alert-badge')
    expect(holder).toHaveTextContent('5')
    expect(holder.querySelector('.ds-badge')?.getAttribute('data-variant')).toBe('danger')
  })

  it('shows the pending CA request count in a neutral badge and keeps the Settings aria-label', () => {
    render(<Sidebar {...full} settingsBadge={2} />)
    const holder = screen.getByTestId('settings-badge')
    expect(holder).toHaveTextContent('2')
    expect(holder.querySelector('.ds-badge')?.getAttribute('data-variant')).toBe('neutral')
    expect(screen.getByRole('button', { name: 'Settings, 2 pending accountant requests' })).toBeInTheDocument()
  })

  it('uses the singular in the Settings aria-label for one request and none for zero', () => {
    const { rerender } = render(<Sidebar {...full} settingsBadge={1} />)
    expect(screen.getByRole('button', { name: 'Settings, 1 pending accountant request' })).toBeInTheDocument()
    rerender(<Sidebar {...full} settingsBadge={0} />)
    expect(screen.queryByTestId('settings-badge')).toBeNull()
    expect(screen.getByRole('button', { name: 'Settings' }).hasAttribute('aria-label')).toBe(false)
  })

  it('calls onLogout from the Logout item', () => {
    const onLogout = vi.fn()
    render(<Sidebar {...full} onLogout={onLogout} />)
    fireEvent.click(screen.getByRole('button', { name: 'Logout' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('puts the mobile drawer at -228px closed and 0 open, and closes it after a navigation', () => {
    const onClose = vi.fn()
    const { rerender } = render(<Sidebar {...full} isMobile isOpen={false} onClose={onClose} />)
    expect(screen.getByRole('navigation').style.left).toBe('-228px')
    rerender(<Sidebar {...full} isMobile isOpen onClose={onClose} />)
    expect(screen.getByRole('navigation').style.left).toBe('0px')
    fireEvent.click(screen.getByRole('button', { name: /shipments/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows five group headings, each a labelled group, and none of them a button', () => {
    render(<Sidebar {...full} />)
    const nav = screen.getByRole('navigation')
    const groups = within(nav).getAllByRole('group')
    expect(groups).toHaveLength(5)
    const headings = ['HOME', 'PIPELINE', 'CHECKS', 'RECOVERIES', 'UPDATES']
    headings.forEach((h, i) => {
      expect(groups[i]).toHaveAccessibleName(h)
      expect(within(nav).queryByRole('button', { name: h })).toBeNull()
    })
  })

  it('shows no heading for a group with no visible item', () => {
    const onlyConditional = [{ id: 'x', heading: 'ONLY', items: [{ view: 'ca-dashboard' as const, label: 'CA Dashboard', condition: 'ca-account' as const }] }]
    render(<Sidebar currentView="dashboard" onNavigate={vi.fn()} sections={onlyConditional} />)
    expect(screen.queryByText('ONLY')).toBeNull()
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('renders a reversed sections list in the reversed order (a reorder is a config change)', () => {
    render(<Sidebar {...full} sections={[...NAV_SECTIONS].reverse()} />)
    const titles = navTitles()
    expect(titles[0]).toBe('Regulatory Updates')
    expect(titles.indexOf('Dashboard')).toBeGreaterThan(titles.indexOf('Shipments'))
  })

  it('marks a locked view with a lock icon, keeps it clickable and says so in its name', () => {
    const onNavigate = vi.fn()
    render(<Sidebar {...full} onNavigate={onNavigate} lockedViews={new Set(['fta'] as const)} />)
    const locked = screen.getByRole('button', { name: 'Trade Deals, not in your plan' })
    expect(locked.querySelector('svg.lucide-lock')).not.toBeNull()
    fireEvent.click(locked)
    expect(onNavigate).toHaveBeenCalledWith('fta')
    const free = screen.getByRole('button', { name: 'Risk Score' })
    expect(free.querySelector('svg.lucide-lock')).toBeNull()
  })

  it('keeps the full label in a title so a long label can truncate', () => {
    render(<Sidebar {...full} />)
    expect(screen.getByRole('button', { name: /regulatory updates/i })).toHaveAttribute('title', 'Regulatory Updates')
  })
})
