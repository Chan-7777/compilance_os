import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Landmark } from 'lucide-react'
import { SideNavItem } from './SideNavItem'

// Sidebar item look for Release B-2 (DS-04, D-09, D-11): light surface, a 2px
// teal bar on the active item, a Lock mark on a locked one. UI-SPEC E5.

function label(btn: HTMLElement, text: string): HTMLElement {
  return Array.from(btn.querySelectorAll('span')).find((s) => s.textContent === text) as HTMLElement
}

describe('SideNavItem active', () => {
  it('has aria-current page, the teal bar, teal weight-600 label and a 20px icon', () => {
    render(<SideNavItem icon={Landmark} label="BRC / FIRC" active onClick={() => {}} />)
    const btn = screen.getByRole('button', { name: /BRC \/ FIRC/ })
    expect(btn.getAttribute('aria-current')).toBe('page')
    expect(btn).toHaveClass('ds-nav-item')
    expect(btn).toHaveStyle({ color: '#0F766E', fontWeight: '600', borderLeft: '2px solid #0F766E' })
    expect(['', 'transparent']).toContain(btn.style.backgroundColor)
    expect(btn.style.minHeight).toBe('44px')
    const svg = btn.querySelector('svg.lucide-landmark')
    expect(svg).not.toBeNull()
    expect(svg?.getAttribute('width')).toBe('20')
    expect(svg?.getAttribute('height')).toBe('20')
  })
})

describe('SideNavItem not active', () => {
  it('uses the body text colour at weight 400 with a transparent bar so nothing shifts', () => {
    render(<SideNavItem icon={Landmark} label="Shipments" onClick={() => {}} />)
    const btn = screen.getByRole('button', { name: /Shipments/ })
    expect(btn.hasAttribute('aria-current')).toBe(false)
    expect(btn).toHaveStyle({ color: '#1E293B', fontWeight: '400' })
    expect(btn.style.borderLeft).toBe('2px solid transparent')
  })

  it('calls onClick once', async () => {
    const onClick = vi.fn()
    render(<SideNavItem icon={Landmark} label="Shipments" onClick={onClick} />)
    await userEvent.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('takes hover colours from the stylesheet: no inline handlers and no inline background to beat it', () => {
    render(<SideNavItem icon={Landmark} label="Shipments" onClick={() => {}} />)
    const btn = screen.getByRole('button')
    expect(btn.onmouseenter).toBeNull()
    expect(btn.onmouseover).toBeNull()
    // An inline background would override .ds-nav-item:hover in ds.css.
    expect(btn.style.background).toBe('')
    expect(btn.style.backgroundColor).toBe('')
  })
})

describe('SideNavItem locked', () => {
  it('stays visible, shows a Lock mark after the label and still calls onClick once', async () => {
    const onClick = vi.fn()
    render(<SideNavItem icon={Landmark} label="Contract Review" locked onClick={onClick} />)
    const btn = screen.getByRole('button', { name: /Contract Review/ })
    const lock = btn.querySelector('svg.lucide-lock')
    expect(lock).not.toBeNull()
    const labelEl = label(btn, 'Contract Review')
    expect(labelEl.compareDocumentPosition(lock as Element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await userEvent.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows no lock when not locked', () => {
    render(<SideNavItem icon={Landmark} label="Shipments" onClick={() => {}} />)
    expect(screen.getByRole('button').querySelector('svg.lucide-lock')).toBeNull()
  })
})

describe('SideNavItem badge', () => {
  it('renders a neutral Badge with the count', () => {
    render(<SideNavItem icon={Landmark} label="Settings" badge={3} onClick={() => {}} />)
    const badge = screen.getByText('3')
    expect(badge.getAttribute('data-variant')).toBe('neutral')
  })

  it('renders no badge for 0 or undefined', () => {
    const { rerender } = render(<SideNavItem icon={Landmark} label="Settings" badge={0} onClick={() => {}} />)
    expect(document.querySelector('.ds-badge')).toBeNull()
    rerender(<SideNavItem icon={Landmark} label="Settings" onClick={() => {}} />)
    expect(document.querySelector('.ds-badge')).toBeNull()
  })
})

describe('SideNavItem long label', () => {
  it('keeps the full text in title and truncates with an ellipsis on one line', () => {
    const long = 'A'.repeat(60)
    render(<SideNavItem icon={Landmark} label={long} onClick={() => {}} />)
    const btn = screen.getByRole('button')
    expect(btn.getAttribute('title')).toBe(long)
    const span = label(btn, long)
    expect(span.style.textOverflow).toBe('ellipsis')
    expect(span.style.whiteSpace).toBe('nowrap')
    expect(span.style.overflow).toBe('hidden')
  })
})

// Plan 02.1-04: the live Sidebar needs a danger-toned badge (alert count), test ids
// on the badges, and an accessible name that carries the pending count.
describe('SideNavItem badgeTone, badgeTestId and ariaLabel', () => {
  it('defaults the badge to neutral and renders danger when asked', () => {
    const { rerender } = render(<SideNavItem icon={Landmark} label="Alerts" badge={4} onClick={() => {}} />)
    expect(screen.getByText('4').getAttribute('data-variant')).toBe('neutral')
    rerender(<SideNavItem icon={Landmark} label="Alerts" badge={4} badgeTone="danger" onClick={() => {}} />)
    expect(screen.getByText('4').getAttribute('data-variant')).toBe('danger')
  })

  it('puts the test id on an element that holds the badge and its count', () => {
    render(<SideNavItem icon={Landmark} label="Alerts" badge={7} badgeTestId="alert-badge" onClick={() => {}} />)
    const holder = screen.getByTestId('alert-badge')
    expect(holder).toHaveTextContent('7')
    expect(holder.querySelector('.ds-badge')).not.toBeNull()
  })

  it('renders no test id element when there is no badge to show', () => {
    render(<SideNavItem icon={Landmark} label="Alerts" badge={0} badgeTestId="alert-badge" onClick={() => {}} />)
    expect(screen.queryByTestId('alert-badge')).toBeNull()
  })

  it('sets aria-label on the button when given and leaves it off otherwise', () => {
    const { rerender } = render(<SideNavItem icon={Landmark} label="Settings" ariaLabel="Settings, 2 pending accountant requests" onClick={() => {}} />)
    expect(screen.getByRole('button', { name: 'Settings, 2 pending accountant requests' })).toBeInTheDocument()
    rerender(<SideNavItem icon={Landmark} label="Settings" onClick={() => {}} />)
    expect(screen.getByRole('button').hasAttribute('aria-label')).toBe(false)
  })
})
