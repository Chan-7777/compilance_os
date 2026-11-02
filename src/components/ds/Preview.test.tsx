import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { Preview } from './Preview'

// Tracer for Release B-1 (plan 02-01): the ?demo page renders on first render,
// carries noindex while mounted, and prints Meridian money through the ds
// Money component (Space Grotesk, tabular, no wrapping).

function robotsMetas(): HTMLMetaElement[] {
  return Array.from(document.head.querySelectorAll<HTMLMetaElement>('meta[name="robots"]'))
}

describe('Preview (tracer)', () => {
  it('renders the heading on first render, with no suspension', () => {
    render(<Preview />)
    expect(screen.getByRole('heading', { level: 1, name: 'Design system preview' })).toBeInTheDocument()
  })

  it('puts one noindex meta into head while mounted and removes it on unmount', () => {
    const { unmount } = render(<Preview />)
    const metas = robotsMetas()
    expect(metas).toHaveLength(1)
    expect(metas[0].getAttribute('content')).toBe('noindex, nofollow')
    unmount()
    expect(robotsMetas()).toHaveLength(0)
  })

  it('renders a section labelled "Numbers, money and dates" holding Meridian amounts', () => {
    render(<Preview />)
    const section = screen.getByRole('region', { name: 'Numbers, money and dates' })
    expect(within(section).getByText('₹5,00,000')).toBeInTheDocument()
    expect(within(section).getByText('USD 48,500')).toBeInTheDocument()
  })

  it('prints money in a ds-num element (Space Grotesk, tabular, nowrap)', () => {
    render(<Preview />)
    const inr = screen.getByText('₹5,00,000')
    expect(inr).toHaveClass('ds-num')
    const usd = screen.getByText('USD 48,500')
    expect(usd).toHaveClass('ds-num')
  })

  it('the root has class ds-root and sets the accent custom property inline', () => {
    const { container } = render(<Preview />)
    const root = container.querySelector('.ds-root') as HTMLElement | null
    expect(root).not.toBeNull()
    expect((root as HTMLElement).style.getPropertyValue('--ds-accent')).toBe('#0F766E')
  })

  it('renders its own font stylesheet link without a precedence attribute', () => {
    render(<Preview />)
    const link = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]')
    expect(link).not.toBeNull()
    const l = link as HTMLLinkElement
    expect(l.getAttribute('href')).toContain('IBM+Plex+Sans')
    expect(l.getAttribute('href')).toContain('Space+Grotesk')
    expect(l.hasAttribute('precedence')).toBe(false)
    expect(l.hasAttribute('data-precedence')).toBe(false)
  })
})
