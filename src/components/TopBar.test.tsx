// The top bar names every screen, carries no control that does nothing, and
// the avatar is the sign-out menu (FIX-05, FIX-06).
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { TopBar } from './TopBar'
import { ds } from '@theme/ds'
import type { ViewType } from '@/types'

// Compile-time exhaustive: adding a ViewType without listing it here is a type error.
const ALL_VIEWS: Record<ViewType, true> = {
  dashboard: true,
  risk: true,
  checklist: true,
  alerts: true,
  fta: true,
  shipments: true,
  'doc-review': true,
  'ca-dashboard': true,
  settings: true,
  'label-validator': true,
  'eu-compliance': true,
  invoices: true,
  masters: true,
  rodtep: true,
  'igst-tracker': true,
  'brc-firc': true,
  'license-tracker': true,
  'contract-review': true,
  upgrade: true,
}

describe('TopBar titles', () => {
  it.each(Object.keys(ALL_VIEWS))('shows a human page title for view %s', (id) => {
    render(<TopBar title={id} />)
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1.textContent).toBeTruthy()
    expect(h1.textContent).not.toBe(id)
  })

  it('has exactly one h1', () => {
    render(<TopBar title="rodtep" />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('names the seven views that used to show a raw id', () => {
    const expected: Record<string, string> = {
      'eu-compliance': 'EU Compliance',
      rodtep: 'RoDTEP Recovery',
      'igst-tracker': 'IGST Refunds',
      'brc-firc': 'BRC / FIRC',
      'license-tracker': 'AA & EPCG',
      'contract-review': 'Contract Review',
      upgrade: 'Plans',
    }
    for (const [id, title] of Object.entries(expected)) {
      const { unmount } = render(<TopBar title={id} />)
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
      unmount()
    }
  })

  it('keeps the existing titles unchanged', () => {
    render(<TopBar title="dashboard" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compliance Dashboard')
  })

  it('falls back to the given string for an unknown view', () => {
    render(<TopBar title="something-new" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('something-new')
  })
})

describe('TopBar has no dead controls', () => {
  it('has no search box', () => {
    render(<TopBar title="dashboard" />)
    expect(screen.queryByPlaceholderText(/search/i)).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it.each(['Add new', 'Filters', 'Notifications'])('has no %s button', (name) => {
    render(<TopBar title="dashboard" />)
    expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it('has no dead controls on mobile either', () => {
    render(<TopBar title="dashboard" isMobile />)
    for (const name of ['Add new', 'Filters', 'Notifications']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

describe('TopBar avatar sign-out menu', () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: /account menu/i }))

  it('the avatar is a menu button, closed at first', () => {
    render(<TopBar title="dashboard" userEmail="owner@example.com" onSignOut={vi.fn()} />)
    const btn = screen.getByRole('button', { name: /account menu/i })
    expect(btn).toHaveAttribute('aria-haspopup', 'menu')
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('opens a menu with the signed-in email and Sign out only', () => {
    render(<TopBar title="dashboard" userEmail="owner@example.com" onSignOut={vi.fn()} />)
    open()
    const menu = screen.getByRole('menu')
    expect(menu).toHaveTextContent('owner@example.com')
    const items = screen.getAllByRole('menuitem')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('Sign out')
    expect(screen.getByRole('button', { name: /account menu/i })).toHaveAttribute('aria-expanded', 'true')
  })

  it('falls back to userName when there is no email', () => {
    render(<TopBar title="dashboard" userName="Meridian Exports" onSignOut={vi.fn()} />)
    open()
    expect(screen.getByRole('menu')).toHaveTextContent('Meridian Exports')
  })

  it('one click on Sign out calls onSignOut exactly once and closes the menu', async () => {
    const onSignOut = vi.fn()
    render(<TopBar title="dashboard" userEmail="owner@example.com" onSignOut={onSignOut} />)
    open()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })

  it('Escape closes the menu', () => {
    render(<TopBar title="dashboard" userEmail="owner@example.com" onSignOut={vi.fn()} />)
    open()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('a click outside closes the menu', () => {
    render(
      <div>
        <TopBar title="dashboard" userEmail="owner@example.com" onSignOut={vi.fn()} />
        <p>elsewhere</p>
      </div>,
    )
    open()
    fireEvent.mouseDown(screen.getByText('elsewhere'))
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('a click inside the menu does not close it', () => {
    render(<TopBar title="dashboard" userEmail="owner@example.com" onSignOut={vi.fn()} />)
    open()
    fireEvent.mouseDown(screen.getByRole('menu'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('opening twice toggles to closed; never more than one menu', () => {
    render(<TopBar title="dashboard" userEmail="owner@example.com" onSignOut={vi.fn()} />)
    open()
    expect(screen.getAllByRole('menu')).toHaveLength(1)
    open()
    expect(screen.queryAllByRole('menu')).toHaveLength(0)
    open()
    expect(screen.getAllByRole('menu')).toHaveLength(1)
  })

  it('Escape when the menu is already closed leaves it closed and does not throw', () => {
    render(<TopBar title="dashboard" userEmail="owner@example.com" onSignOut={vi.fn()} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('a second Sign out click while the first is pending does not call signOut again', async () => {
    let finish: () => void = () => {}
    const onSignOut = vi.fn(() => new Promise<void>(resolve => { finish = resolve }))
    render(<TopBar title="dashboard" userEmail="owner@example.com" onSignOut={onSignOut} />)
    open()
    const item = screen.getByRole('menuitem', { name: 'Sign out' })
    fireEvent.click(item)
    fireEvent.click(item)
    expect(onSignOut).toHaveBeenCalledTimes(1)
    await act(async () => { finish() })
  })

  it('signing out without an onSignOut handler does not throw', async () => {
    render(<TopBar title="dashboard" userEmail="owner@example.com" />)
    open()
    expect(() => fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))).not.toThrow()
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })
})

// D-21: a screen whose content renders the ds PageHeader owns the page h1, so the
// top bar drops its own title there (one h1 per page).
describe('TopBar titleVisible (D-21)', () => {
  it('renders no h1 and no title text when titleVisible is false', () => {
    render(<TopBar title="brc-firc" titleVisible={false} />)
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0)
    expect(screen.queryByText('BRC / FIRC')).toBeNull()
  })

  it('keeps the avatar menu working when the title is hidden', () => {
    render(<TopBar title="brc-firc" titleVisible={false} userEmail="owner@example.com" onSignOut={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    expect(screen.getByRole('menu')).toHaveTextContent('owner@example.com')
  })

  it('shows exactly one h1 by default and when titleVisible is true', () => {
    const { unmount } = render(<TopBar title="dashboard" />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    unmount()
    render(<TopBar title="dashboard" titleVisible />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('marks its root so the App can be asked what the top bar holds', () => {
    render(<TopBar title="dashboard" />)
    expect(screen.getByTestId('top-bar')).toBeInTheDocument()
  })
})

describe('TopBar look on the design system', () => {
  it('the h1 is weight 600', () => {
    render(<TopBar title="dashboard" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveStyle({ fontWeight: '600' })
  })

  it('the mobile hamburger is a lucide Menu icon in a 44px target named Open menu', () => {
    render(<TopBar title="dashboard" isMobile />)
    const btn = screen.getByRole('button', { name: 'Open menu' })
    expect(btn.querySelector('svg.lucide-menu')).not.toBeNull()
    expect(btn.style.width).toBe('44px')
    expect(btn.style.height).toBe('44px')
  })

  it('the open account menu uses the one overlay shadow and a 6px radius', () => {
    render(<TopBar title="dashboard" userEmail="owner@example.com" />)
    fireEvent.click(screen.getByRole('button', { name: /account menu/i }))
    expect(screen.getByRole('menu')).toHaveStyle({ boxShadow: ds.shadow.overlay, borderRadius: '6px' })
  })
})
