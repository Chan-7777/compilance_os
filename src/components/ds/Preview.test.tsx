import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Preview } from './Preview'
import { contrastRatio } from './contrast'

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

// ---------------------------------------------------------------------------
// Plan 02-09 task 1 (tracer): the index, the foundation sections and the
// embedded 390px pilot.
// ---------------------------------------------------------------------------

const SECTIONS: { id: string; name: string }[] = [
  { id: 'tokens', name: 'Tokens' },
  { id: 'buttons', name: 'Buttons' },
  { id: 'badges', name: 'Badges and chips' },
  { id: 'numbers', name: 'Numbers, money and dates' },
  { id: 'page-header', name: 'Page header' },
  { id: 'stat-strip', name: 'Stat strip' },
  { id: 'table', name: 'Table and phone cards' },
  { id: 'states', name: 'States' },
  { id: 'plan-role', name: 'Plan and role' },
  { id: 'forms', name: 'Form controls' },
  { id: 'sidebar', name: 'Sidebar' },
  { id: 'pilot', name: 'BRC / FIRC pilot' },
]

function section(name: string): HTMLElement {
  return screen.getByRole('region', { name })
}

describe('contrastRatio', () => {
  it('matches the contrast figures in the UI-SPEC', () => {
    expect(contrastRatio('#FFFFFF', '#0F766E').toFixed(2)).toBe('5.47')
    expect(contrastRatio('#0F766E', '#F1F5F9').toFixed(2)).toBe('5.00')
  })

  it('is symmetric and 1 for equal colours', () => {
    expect(contrastRatio('#0F766E', '#FFFFFF')).toBeCloseTo(contrastRatio('#FFFFFF', '#0F766E'), 10)
    expect(contrastRatio('#1E293B', '#1E293B')).toBe(1)
  })
})

describe('Preview index and sections', () => {
  it('has an index nav with 12 links to the 12 anchors, in order', () => {
    render(<Preview />)
    const nav = screen.getByRole('navigation', { name: 'Preview sections' })
    const links = within(nav).getAllByRole('link')
    expect(links.map(a => a.getAttribute('href'))).toEqual(SECTIONS.map(s => `#${s.id}`))
    expect(links.map(a => a.textContent)).toEqual(SECTIONS.map(s => s.name))
  })

  it('renders 12 labelled sections with the anchor ids, in order, each with an h2', () => {
    const { container } = render(<Preview />)
    const sections = Array.from(container.querySelectorAll('section[id]'))
    expect(sections.map(s => s.id)).toEqual(SECTIONS.map(s => s.id))
    for (const s of SECTIONS) {
      const region = section(s.name)
      expect(region.id).toBe(s.id)
      expect(within(region).getByRole('heading', { level: 2, name: s.name })).toBeInTheDocument()
    }
  })

  it('never calls fetch while rendering', () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    try {
      render(<Preview />)
      expect(spy).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps the noindex meta in head while mounted', () => {
    const { unmount } = render(<Preview />)
    expect(robotsMetas()).toHaveLength(1)
    unmount()
    expect(robotsMetas()).toHaveLength(0)
  })

  it('has no regional-indicator (flag) code point anywhere in the body text', () => {
    render(<Preview />)
    expect(/[\u{1F1E6}-\u{1F1FF}]/u.test(document.body.textContent ?? '')).toBe(false)
  })
})

describe('section 1 Tokens', () => {
  it('shows the four status meanings, the action colour and the neutrals with computed contrast', () => {
    render(<Preview />)
    const s = section('Tokens')
    for (const word of ['Done', 'Needs you', 'Breach', 'Information', 'Action']) {
      expect(within(s).getAllByText(new RegExp(`^${word}`)).length).toBeGreaterThan(0)
    }
    // White on teal is 5.47:1; teal on the sidebar grey is 5.00:1.
    expect(within(s).getAllByText('5.47:1').length).toBeGreaterThan(0)
    expect(within(s).getAllByText('5.00:1').length).toBeGreaterThan(0)
    expect(s.textContent).toMatch(/\d\.\d\d:1/)
  })

  it('proves tabular figures: 1111 above 8888 in .ds-num elements', () => {
    render(<Preview />)
    const s = section('Tokens')
    expect(within(s).getByText('1111')).toHaveClass('ds-num')
    expect(within(s).getByText('8888')).toHaveClass('ds-num')
  })

  it('proves the rupee sign twice, once in the UI font and once in .ds-num', () => {
    render(<Preview />)
    const s = section('Tokens')
    const marks = within(s).getAllByText('₹')
    expect(marks).toHaveLength(2)
    expect(marks.filter(m => m.classList.contains('ds-num'))).toHaveLength(1)
    expect(
      within(s).getByText('If the rupee sign looks different from the text beside it, the font is missing it.'),
    ).toBeInTheDocument()
  })

  it('shows the 20 navigation icons at 20px with their item names, and the UI icons at 16px', () => {
    render(<Preview />)
    const s = section('Tokens')
    const nav20 = s.querySelectorAll('svg[width="20"]')
    expect(nav20).toHaveLength(20)
    expect(new Set(Array.from(nav20).map(i => i.getAttribute('class'))).size).toBe(20)
    for (const name of ['Dashboard', 'My Checklist', 'AA & EPCG', 'Upgrade', 'Settings', 'Logout']) {
      expect(within(s).getAllByText(name).length).toBeGreaterThan(0)
    }
    for (const name of [
      'CircleAlert', 'CircleCheck', 'TriangleAlert', 'Info', 'Lock', 'Eye',
      'RotateCw', 'Calendar', 'X', 'Menu', 'Plus', 'Check',
    ]) {
      expect(within(s).getByText(name)).toBeInTheDocument()
    }
    expect(s.querySelectorAll('svg[width="16"]').length).toBeGreaterThanOrEqual(12)
  })

  it('names the four sizes and two weights, the spacing steps, radius and the one overlay shadow', () => {
    render(<Preview />)
    const s = section('Tokens')
    const text = s.textContent ?? ''
    for (const piece of ['12px', '14px', '18px', '24px', 'Weight 400', 'Weight 600', 'Overlay shadow']) {
      expect(text).toContain(piece)
    }
    for (const step of ['xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl']) {
      expect(within(s).getAllByText(step).length).toBeGreaterThan(0)
    }
    expect(within(s).getByText('Radius 4px')).toBeInTheDocument()
    expect(within(s).getByText('Radius 6px')).toBeInTheDocument()
  })
})

describe('section 2 Buttons and section 3 Badges and chips', () => {
  it('shows every button variant, size, loading, disabled, an icon button and the one-primary toolbar', () => {
    render(<Preview />)
    const s = section('Buttons')
    for (const name of ['Primary', 'Secondary', 'Ghost', 'Danger', 'Loading', 'Disabled', 'Small', 'Medium', 'Large', 'With icon']) {
      expect(within(s).getByRole('button', { name })).toBeInTheDocument()
    }
    const toolbar = within(s).getByRole('group', { name: 'One primary per area' })
    expect(within(toolbar).getByRole('button', { name: 'Save record' })).toBeInTheDocument()
    expect(toolbar.querySelectorAll('button[data-variant="primary"]')).toHaveLength(1)
    expect(toolbar.querySelectorAll('button[data-variant="secondary"]')).toHaveLength(2)
  })

  it('shows the four badges, the two data chips and the country chips', () => {
    render(<Preview />)
    const s = section('Badges and chips')
    for (const [word, tone] of [['Realised', 'success'], ['Pending', 'warning'], ['Overdue', 'danger'], ['Draft', 'neutral']]) {
      expect(within(s).getByText(word)).toHaveAttribute('data-variant', tone)
    }
    expect(within(s).getByText('BRC')).toBeInTheDocument()
    expect(within(s).getByText('FIRC')).toBeInTheDocument()
    for (const code of ['DE', 'NL', 'US', 'EU', 'AE', 'GB']) {
      expect(within(s).getAllByText(code).length).toBeGreaterThan(0)
    }
  })

  it('turns the app codes UK, UAE, Japan and Australia into GB, AE, JP and AU chips', () => {
    render(<Preview />)
    const s = section('Badges and chips')
    for (const [stored, code] of [['UK', 'GB'], ['UAE', 'AE'], ['Japan', 'JP'], ['Australia', 'AU']]) {
      const row = within(s).getByText(`Stored as ${stored}`).closest('li') as HTMLElement
      expect(within(row).getByText(code)).toHaveClass('ds-chip')
    }
  })
})

describe('section 4 Numbers, money and dates', () => {
  const NB = ' '

  it('shows rupee amounts in full and in lakh and crore form, USD and EUR in full', () => {
    render(<Preview />)
    const s = section('Numbers, money and dates')
    const text = s.textContent ?? ''
    expect(within(s).getByText('₹95,000')).toBeInTheDocument()
    expect(text).toContain(`₹1.03${NB}L`)
    expect(text).toContain(`₹2.4${NB}Cr`)
    expect(within(s).getByText('USD 48,500')).toBeInTheDocument()
    expect(within(s).getByText('EUR 125,000')).toBeInTheDocument()
  })

  it('stacks two currencies one per line without summing them', () => {
    render(<Preview />)
    const s = section('Numbers, money and dates')
    const stack = within(s).getByRole('list', { name: 'Two currencies' })
    const items = within(stack).getAllByRole('listitem')
    expect(items.map(i => i.textContent)).toEqual(['EUR 27,650', 'USD 12,000'])
  })

  it('truncates the 28-character id in a 160px cell with the full value in title', () => {
    render(<Preview />)
    const s = section('Numbers, money and dates')
    const id = s.querySelector('[title="EXP/2026-27/MTA/000123456789"]') as HTMLElement
    expect(id).not.toBeNull()
    expect(id).toHaveClass('ds-num')
    expect(id).toHaveClass('ds-id')
    expect((id.parentElement as HTMLElement).style.width).toBe('160px')
  })

  it('prints the 15th of every month of 2026 through the date formatter, with Sep and never Sept', () => {
    render(<Preview />)
    const s = section('Numbers, money and dates')
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    for (const m of months) {
      expect(within(s).getByText(`15 ${m} 2026`)).toHaveClass('ds-num')
    }
    expect(s.textContent).not.toContain('Sept')
  })

  it('has a working DateInput: accepts 15/07/2026 and rejects 31/02/2026', async () => {
    const user = userEvent.setup()
    render(<Preview />)
    const s = section('Numbers, money and dates')
    const input = within(s).getByLabelText('Try a date') as HTMLInputElement
    expect(within(s).getByText('Emitted: —')).toBeInTheDocument()
    await user.type(input, '15072026')
    expect(input.value).toBe('15/07/2026')
    expect(within(s).getByText('Emitted: 2026-07-15')).toBeInTheDocument()
    await user.clear(input)
    await user.type(input, '31022026')
    expect(within(s).getByText('Enter a date as dd/mm/yyyy.')).toBeInTheDocument()
    expect(within(s).getByText('Emitted: —')).toBeInTheDocument()
  })
})

describe('section 12 BRC / FIRC pilot', () => {
  it('embeds ?demo=brc in a 390px same-origin iframe and links to the full page', () => {
    render(<Preview />)
    const s = section('BRC / FIRC pilot')
    const frame = s.querySelector('iframe') as HTMLIFrameElement
    expect(frame).not.toBeNull()
    expect(frame.getAttribute('src')).toBe('?demo=brc')
    expect(frame.getAttribute('width')).toBe('390')
    expect(frame.getAttribute('title')).toBe('BRC / FIRC at 390px wide')
    const link = within(s).getByRole('link', { name: 'Open BRC / FIRC full page' })
    expect(link.getAttribute('href')).toBe('?demo=brc')
  })
})
