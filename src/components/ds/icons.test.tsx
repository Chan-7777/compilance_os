import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { Ship } from 'lucide-react'
import { DsIcon } from './icons'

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
