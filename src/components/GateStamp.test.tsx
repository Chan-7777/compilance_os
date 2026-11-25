import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GateStamp, type GateStatus } from './GateStamp'
import { ds } from '@theme/ds'

const DISCLAIMER = 'ComplianceOS analysis - Not an official customs clearance'

function stamp(container: HTMLElement): SVGSVGElement {
  const svg = container.querySelector('svg')
  if (!svg) throw new Error('no svg')
  return svg
}

describe('GateStamp characterisation', () => {
  it.each(['approved', 'blocked', 'conditional'] as GateStatus[])('%s is an img with a Gate status label', (status) => {
    const { container } = render(<GateStamp status={status} />)
    const svg = stamp(container)
    expect(svg).toHaveAttribute('role', 'img')
    expect(svg.getAttribute('aria-label')).toMatch(/^Gate status: /)
  })

  it('approved draws a tick path and no cross', () => {
    const { container } = render(<GateStamp status="approved" />)
    expect(container.querySelectorAll('path')).toHaveLength(1)
    expect(container.querySelectorAll('line')).toHaveLength(0)
  })

  it('blocked draws a cross and no tick', () => {
    const { container } = render(<GateStamp status="blocked" />)
    expect(container.querySelectorAll('line')).toHaveLength(2)
    expect(container.querySelectorAll('path')).toHaveLength(0)
  })

  it('shows the disclaimer line', () => {
    render(<GateStamp status="approved" />)
    expect(screen.getByText(/Not an official customs clearance/)).toBeInTheDocument()
  })

  it('keeps the 120px stamp size', () => {
    const { container } = render(<GateStamp status="approved" />)
    expect(stamp(container)).toHaveAttribute('width', '120')
    expect(stamp(container)).toHaveAttribute('height', '120')
  })
})

describe('GateStamp on the design system (02.5-02)', () => {
  it.each([
    ['approved', 'Gate status: Gate cleared'],
    ['blocked', 'Gate status: Gate blocked'],
    ['conditional', 'Gate status: Review required'],
  ] as Array<[GateStatus, string]>)('%s reads %s', (status, label) => {
    const { container } = render(<GateStamp status={status} />)
    expect(stamp(container)).toHaveAttribute('aria-label', label)
  })

  it.each([
    ['approved', ['Gate', 'cleared']],
    ['blocked', ['Gate', 'blocked']],
    ['conditional', ['Review', 'required']],
  ] as Array<[GateStatus, string[]]>)('%s prints its label on two lines', (status, lines) => {
    const { container } = render(<GateStamp status={status} date="2026-03-15" />)
    const texts = Array.from(container.querySelectorAll('svg text')).map(t => t.textContent)
    expect(texts.slice(0, 2)).toEqual(lines)
  })

  it('every SVG text element is caption size and nothing carries opacity', () => {
    const { container } = render(<GateStamp status="blocked" date="2026-03-15" companyName="Acme" />)
    const texts = container.querySelectorAll('svg text')
    expect(texts.length).toBeGreaterThan(0)
    texts.forEach(t => expect(t.getAttribute('font-size')).toBe(ds.fontSize.caption))
    container.querySelectorAll('*').forEach(el => {
      expect(el.hasAttribute('opacity')).toBe(false)
      expect((el as HTMLElement).style?.opacity ?? '').toBe('')
    })
  })

  it('colours the rings and marks from the status table', () => {
    const colours: Array<[GateStatus, string]> = [
      ['approved', ds.colors.status.done.text],
      ['blocked', ds.colors.status.breach.mark],
      ['conditional', ds.colors.status.needs.mark],
    ]
    for (const [status, colour] of colours) {
      const { container, unmount } = render(<GateStamp status={status} />)
      expect(container.querySelector('circle')?.getAttribute('stroke')).toBe(colour)
      unmount()
    }
  })

  describe('date', () => {
    const original = process.env.TZ
    beforeAll(() => {
      process.env.TZ = 'Asia/Kolkata'
    })
    afterAll(() => {
      if (original === undefined) delete process.env.TZ
      else process.env.TZ = original
    })

    it('prints a timestamp as its local calendar day through formatDate', () => {
      render(<GateStamp status="approved" date="2026-11-24T19:00:00Z" />)
      expect(screen.getByText('25 Nov 2026')).toBeInTheDocument()
    })

    it('prints an ISO day by its parts with no upper-case month', () => {
      render(<GateStamp status="approved" date="2026-03-15" />)
      expect(screen.getByText('15 Mar 2026')).toBeInTheDocument()
      expect(document.body.textContent).not.toMatch(/MAR/)
    })
  })

  it('cuts a long company name to 12 characters outside the svg, without upper case', () => {
    const { container } = render(<GateStamp status="approved" companyName="Acme Exports Private Limited" />)
    const line = screen.getByText('Acme Exports')
    expect(container.querySelector('svg')?.contains(line)).toBe(false)
    expect(document.body.textContent).not.toContain('ACME')
  })

  it('with no company name prints ComplianceOS outside the svg', () => {
    const { container } = render(<GateStamp status="approved" />)
    const line = screen.getByText('ComplianceOS')
    expect(container.querySelector('svg')?.contains(line)).toBe(false)
  })

  it('the disclaimer reads exactly and sits below the ring', () => {
    const { container } = render(<GateStamp status="approved" />)
    const p = screen.getByText(DISCLAIMER)
    expect(container.querySelector('svg')?.contains(p)).toBe(false)
    expect(p.style.maxWidth).toBe('140px')
  })
})
