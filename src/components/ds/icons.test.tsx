import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { Ship } from 'lucide-react'
import { DsIcon } from './icons'
import { NAV_ICONS } from './icon-map'

// Tracer for plan 02-02: the owner-verified, pinned lucide-react renders
// through the single DsIcon wrapper at stroke 1.5 (D-11, DS-04).

function renderedSvg(ui: React.ReactElement): SVGElement {
  const { container } = render(ui)
  const svgs = container.querySelectorAll('svg')
  expect(svgs).toHaveLength(1)
  return svgs[0]
}

describe('DsIcon (tracer)', () => {
  it('renders one lucide-ship svg at stroke 1.5, size 20, hidden from assistive tech', () => {
    const svg = renderedSvg(<DsIcon icon={Ship} size={20} />)
    expect(svg.getAttribute('class')).toContain('lucide-ship')
    expect(svg.getAttribute('stroke-width')).toBe('1.5')
    expect(svg.getAttribute('width')).toBe('20')
    expect(svg.getAttribute('height')).toBe('20')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
  })

  it('defaults to size 16 and honours an explicit size 16', () => {
    expect(renderedSvg(<DsIcon icon={Ship} />).getAttribute('width')).toBe('16')
    expect(renderedSvg(<DsIcon icon={Ship} size={16} />).getAttribute('width')).toBe('16')
  })

  it('gives a labelled icon role img and aria-label, and no aria-hidden', () => {
    const svg = renderedSvg(<DsIcon icon={Ship} label="Close" />)
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-label')).toBe('Close')
    expect(svg.hasAttribute('aria-hidden')).toBe(false)
  })

  it('inherits the text colour through stroke currentColor', () => {
    expect(renderedSvg(<DsIcon icon={Ship} />).getAttribute('stroke')).toBe('currentColor')
  })
})

// Task 3: one distinct icon per sidebar item, Settings and Sign out (DS-04, EP-11, EP-13).

const EXPECTED_KEYS = [
  'dashboard', 'risk', 'checklist', 'alerts', 'fta', 'shipments', 'invoices', 'masters',
  'doc-review', 'ca-dashboard', 'label-validator', 'eu-compliance', 'rodtep', 'igst-tracker',
  'brc-firc', 'license-tracker', 'contract-review', 'upgrade', 'settings', 'logout',
]

function classOf(icon: (typeof NAV_ICONS)[keyof typeof NAV_ICONS]): string {
  const { container } = render(<DsIcon icon={icon} size={20} />)
  const cls = container.querySelector('svg')?.getAttribute('class') ?? ''
  const match = cls.match(/lucide-[a-z0-9-]+/g) ?? []
  // the first token is the generic "lucide"; the icon-specific one is the last lucide-* token
  return match[match.length - 1] ?? ''
}

describe('NAV_ICONS', () => {
  it('has exactly the 18 sidebar view ids plus settings and logout', () => {
    expect(Object.keys(NAV_ICONS).sort()).toEqual([...EXPECTED_KEYS].sort())
    expect(Object.keys(NAV_ICONS)).toHaveLength(20)
  })

  it('maps every key to its own icon component', () => {
    expect(new Set(Object.values(NAV_ICONS)).size).toBe(20)
  })

  it('renders 20 distinct lucide-* class names', () => {
    const classes = Object.values(NAV_ICONS).map(classOf)
    for (const c of classes) expect(c).toMatch(/^lucide-[a-z0-9-]+$/)
    expect(new Set(classes).size).toBe(20)
  })

  it('uses no sparkle-style icon (D-01)', () => {
    for (const c of Object.values(NAV_ICONS).map(classOf)) {
      expect(c).not.toMatch(/sparkle|stars/)
    }
  })

  it('is keyed by view id, not list position (rendered class follows the canonical icon name)', () => {
    expect(classOf(NAV_ICONS.dashboard)).toBe('lucide-layout-dashboard')
    expect(classOf(NAV_ICONS.upgrade)).toBe('lucide-layers-3')
    expect(classOf(NAV_ICONS.logout)).toBe('lucide-log-out')
  })

  it('is frozen', () => {
    expect(Object.isFrozen(NAV_ICONS)).toBe(true)
  })
})
