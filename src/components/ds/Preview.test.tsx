import { describe, it, expect, vi } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Preview } from './Preview'
import { contrastRatio } from './contrast'
import { BRCDemoPage } from './BRCDemoPage'
import { ds } from '@theme/ds'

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

// ---------------------------------------------------------------------------
// Plan 02-09 task 2: sections 5 to 11.
// ---------------------------------------------------------------------------

describe('section 5 Page header and section 6 Stat strip', () => {
  it('shows page headers with and without a badge, each with a short description and one action', () => {
    render(<Preview />)
    const s = section('Page header')
    const headers = Array.from(s.querySelectorAll('header'))
    expect(headers).toHaveLength(2)
    expect(headers.filter(h => h.querySelector('.ds-badge'))).toHaveLength(1)
    for (const h of headers) {
      expect(within(h).getAllByRole('heading', { level: 1 })).toHaveLength(1)
      const desc = h.querySelector('p') as HTMLElement
      expect(desc.textContent!.length).toBeGreaterThan(0)
      expect(desc.textContent!.length).toBeLessThanOrEqual(90)
      expect(within(h).getAllByRole('button')).toHaveLength(1)
    }
    expect(within(s).getByText('Record each BRC or FIRC and see what is still waiting to be realised.')).toBeInTheDocument()
    expect(within(s).getByText('Track IGST refunds from filing to credit.')).toBeInTheDocument()
  })

  it('shows a four-cell strip with Meridian values and a second strip with every cell waiting', () => {
    render(<Preview />)
    const s = section('Stat strip')
    const loaded = within(s).getByRole('group', { name: 'Stat strip with data' })
    expect(loaded.querySelectorAll('.ds-stats__cell')).toHaveLength(4)
    for (const label of ['Total invoiced', 'Realised', 'Pending / partial', 'Past realisation deadline']) {
      expect(within(loaded).getByText(label)).toBeInTheDocument()
    }
    expect(loaded.textContent).toContain('EUR 27,650')
    const waiting = within(s).getByRole('group', { name: 'Stat strip waiting for data' })
    const values = Array.from(waiting.querySelectorAll('[data-part="value"]')).map(v => v.textContent)
    expect(values).toEqual(['–', '–', '–', '–'])
  })
})

describe('section 7 Table and phone cards', () => {
  it('shows a ledger of three rows and, beside it, a 390px column of three record cards', () => {
    render(<Preview />)
    const s = section('Table and phone cards')
    const table = within(s).getByRole('table', { name: 'Meridian BRC / FIRC records' })
    expect(table.querySelectorAll('tbody tr')).toHaveLength(3)
    const column = within(s).getByRole('list', { name: 'Phone cards at 390px' })
    expect(column.style.width).toBe('390px')
    expect(within(column).getAllByRole('article')).toHaveLength(3)
    for (const id of ['MTA/26-27/0041', 'EXP/2026-27/MTA/000123456789', 'MTA/26-27/0012']) {
      expect(within(table).getByText(id)).toBeInTheDocument()
      expect(within(column).getByText(id)).toBeInTheDocument()
    }
  })
})

describe('section 8 States', () => {
  it('shows loading as skeleton rows and cards, both aria-busy', () => {
    render(<Preview />)
    const s = section('States')
    expect(s.querySelectorAll('[aria-busy="true"][data-variant="rows"]').length).toBeGreaterThan(0)
    expect(s.querySelectorAll('[aria-busy="true"][data-variant="cards"]').length).toBeGreaterThan(0)
  })

  it('shows empty with a next step and filtered-empty with Clear filters', () => {
    render(<Preview />)
    const s = section('States')
    expect(within(s).getByRole('heading', { name: 'No BRC / FIRC records yet' })).toBeInTheDocument()
    expect(within(s).getByRole('button', { name: 'Add BRC / FIRC record' })).toBeInTheDocument()
    expect(within(s).getByRole('heading', { name: 'No records match these filters.' })).toBeInTheDocument()
    expect(within(s).getByRole('button', { name: 'Clear filters' })).toBeInTheDocument()
  })

  it('shows the error banner with Retry loading, and a press says the preview does not reload', async () => {
    const user = userEvent.setup()
    render(<Preview />)
    const s = section('States')
    const alerts = within(s).getAllByRole('alert').map(el => el.textContent ?? '')
    expect(alerts.some(text => text.includes("Couldn't load your BRC / FIRC records."))).toBe(true)
    await user.click(within(s).getByRole('button', { name: 'Retry loading' }))
    expect(within(s).getByText('Retry loading pressed (the preview does not load anything).')).toBeInTheDocument()
  })

  it('shows Saving, Saved and Failed with Retry saving', () => {
    render(<Preview />)
    const s = section('States')
    expect(within(s).getByText('Saving…')).toBeInTheDocument()
    expect(within(s).getByText('Saved')).toBeInTheDocument()
    expect(within(s).getByText("Couldn't save -")).toBeInTheDocument()
    expect(within(s).getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
  })

  it('shows banners ok, warn and info, and an inline field error', () => {
    render(<Preview />)
    const s = section('States')
    expect(within(s).getByText('Your BRC / FIRC record was saved.')).toBeInTheDocument()
    expect(within(s).getByText('Two records are past their realisation deadline.')).toBeInTheDocument()
    expect(within(s).getByText('Sample - not for filing.')).toBeInTheDocument()
    const field = within(s).getByLabelText('Invoice no')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(within(s).getByText('Enter the invoice number.')).toBeInTheDocument()
  })
})

describe('section 9 Plan and role', () => {
  function group(name: string) {
    return within(section('Plan and role')).getByRole('group', { name })
  }

  it('shows the Locked card with its copy, no price and no plan name, and a working Upgrade plan', async () => {
    const user = userEvent.setup()
    render(<Preview />)
    const card = group('Locked card example')
    expect(within(card).getByRole('heading', { name: 'Contract review' })).toBeInTheDocument()
    expect(
      within(card).getByText('Checks a contract against your shipment and lists the clauses to look at.'),
    ).toBeInTheDocument()
    expect(card.textContent).not.toMatch(/₹|\bRs\b|\d/)
    await user.click(within(card).getByRole('button', { name: 'Upgrade plan' }))
    expect(
      within(section('Plan and role')).getByText('Upgrade plan pressed (the preview does not navigate).'),
    ).toBeInTheDocument()
  })

  it('shows 1 of 1 active shipment at the limit and 2 of 3 AI checks with its reset date', () => {
    render(<Preview />)
    const ship = group('Usage at the limit')
    expect(within(ship).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '1 of 1 active shipment')
    expect(within(ship).getByText("You've used your 1 active shipment.")).toBeInTheDocument()
    const ai = group('Usage with a reset date')
    expect(within(ai).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '2 of 3 AI checks this month')
    expect(within(ai).getByText('Resets 1 Nov 2026')).toBeInTheDocument()
  })

  it('steps the usage control through loading, 0%, 50%, 80% and 100%', () => {
    render(<Preview />)
    const box = group('Usage slider example')
    const slider = within(box).getByRole('slider', { name: 'Usage example' })
    // First step: loading dashes, never 0.
    expect(slider).toHaveValue('0')
    expect(box.textContent).toContain('– of – AI checks this month')
    expect(within(box).getByRole('progressbar')).toHaveAttribute('aria-busy', 'true')
    const fill = () => box.querySelector('[data-part="fill"]') as HTMLElement
    const step = (v: string) => fireEvent.change(slider, { target: { value: v } })
    step('1')
    expect(within(box).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '0 of 10 AI checks this month')
    step('2')
    expect(within(box).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '5 of 10 AI checks this month')
    expect(fill()).toHaveAttribute('data-tone', 'normal')
    step('3')
    expect(within(box).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '8 of 10 AI checks this month')
    expect(fill()).toHaveAttribute('data-tone', 'warn')
    step('4')
    expect(within(box).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '3 of 3 AI checks this month')
    expect(fill()).toHaveAttribute('data-tone', 'limit')
    expect(
      within(box).getByText("You've used all 3 AI checks this month. They reset on 1 Nov 2026."),
    ).toBeInTheDocument()
  })

  it('shows the usage-failed example: a banner with Retry loading above a meter in its loading look', () => {
    render(<Preview />)
    const box = group('Usage failed example')
    expect(within(box).getByText("Couldn't load your usage.")).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Retry loading' })).toBeInTheDocument()
    expect(box.textContent).toContain('– of –')
    expect(within(box).getByRole('progressbar')).toHaveAttribute('aria-busy', 'true')
  })

  it('switches pending, read-only and owner over the write buttons', async () => {
    const user = userEvent.setup()
    render(<Preview />)
    const box = group('Role example')
    const save = () => within(box).getByRole('button', { name: 'Save record' })
    const del = () => within(box).getByRole('button', { name: 'Delete record' })
    const exportCsv = () => within(box).getByRole('button', { name: 'Export CSV' })

    await user.click(within(box).getByRole('radio', { name: 'Pending' }))
    expect(within(box).getByText('You can make changes once your access has loaded.')).toBeInTheDocument()
    expect(within(box).queryByText('View only - ask the owner')).toBeNull()
    expect(save()).toHaveAttribute('aria-disabled', 'true')
    expect(del()).toHaveAttribute('aria-disabled', 'true')
    expect(exportCsv()).not.toHaveAttribute('aria-disabled')

    await user.click(within(box).getByRole('radio', { name: 'Viewer' }))
    expect(within(box).getByText('View only - ask the owner')).toBeInTheDocument()
    expect(within(box).queryByText('You can make changes once your access has loaded.')).toBeNull()
    expect(save()).toHaveAttribute('aria-disabled', 'true')
    expect(del()).toHaveAttribute('aria-disabled', 'true')
    expect(exportCsv()).not.toHaveAttribute('aria-disabled')

    await user.click(within(box).getByRole('radio', { name: 'Owner' }))
    expect(within(box).queryByText('View only - ask the owner')).toBeNull()
    expect(within(box).queryByText('You can make changes once your access has loaded.')).toBeNull()
    expect(save()).not.toHaveAttribute('aria-disabled')
    expect(del()).not.toHaveAttribute('aria-disabled')
    expect(exportCsv()).not.toHaveAttribute('aria-disabled')
  })

  it('shows the role-failed example: a banner with Retry loading while the write buttons stay locked', () => {
    render(<Preview />)
    const box = group('Role failed example')
    expect(within(box).getByText("Couldn't load your access.")).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Retry loading' })).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Save record' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(box).getByRole('button', { name: 'Delete record' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('names no price and no plan in sections 9 and 11', () => {
    render(<Preview />)
    for (const name of ['Plan and role', 'Sidebar']) {
      expect(section(name).textContent).not.toMatch(/₹|\bRs\b|\bFree\b|\bGrowth\b|\bEnterprise\b|\bPro\b/)
    }
  })
})

describe('section 10 Form controls', () => {
  it('renders the text field, select, text area, checkbox, date input, an error state and option cards', () => {
    render(<Preview />)
    const s = section('Form controls')
    expect(within(s).getByLabelText('Shipping bill no')).toBeInTheDocument()
    expect(within(s).getByRole('combobox', { name: 'Currency' })).toBeInTheDocument()
    expect(within(s).getByRole('textbox', { name: 'Remarks' })).toBeInTheDocument()
    expect(within(s).getByRole('checkbox', { name: 'The AD code matches my bank letter' })).toBeInTheDocument()
    expect(within(s).getByLabelText('Invoice date')).toBeInTheDocument()
    expect(within(s).getByLabelText('Realised amount')).toHaveAttribute('aria-invalid', 'true')
    expect(within(s).getByText('Enter the amount as a number.')).toBeInTheDocument()
  })

  it('shows one selected option card (2px border and a Check) and one not, and selecting moves it', async () => {
    const user = userEvent.setup()
    render(<Preview />)
    const s = section('Form controls')
    const first = within(s).getByRole('button', { name: /^BRC/ })
    const second = within(s).getByRole('button', { name: /^FIRC/ })
    expect(first).toHaveAttribute('aria-pressed', 'true')
    expect(first.style.border).toContain('2px')
    expect(first.querySelector('.lucide-check')).not.toBeNull()
    expect(second).toHaveAttribute('aria-pressed', 'false')
    expect(second.querySelector('.lucide-check')).toBeNull()
    await user.click(second)
    expect(second).toHaveAttribute('aria-pressed', 'true')
    expect(first).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('section 11 Sidebar', () => {
  const LIVE_ORDER = [
    'Dashboard', 'My Checklist', 'Regulatory Updates', 'Risk Score', 'Trade Deals', 'RoDTEP Recovery',
    'Shipments', 'Invoices', 'Masters', 'Document Review', 'Contract Review', 'EU Compliance',
    'CA Dashboard', 'Label Checker', 'IGST Refunds', 'BRC / FIRC', 'AA & EPCG', 'Upgrade',
  ]

  it('shows 18 items in the live order with 18 distinct icons, then Settings with a count and Logout', () => {
    render(<Preview />)
    const nav = screen.getByRole('navigation', { name: 'Sidebar preview' })
    const buttons = within(nav).getAllByRole('button')
    expect(buttons.map(b => b.getAttribute('title'))).toEqual([...LIVE_ORDER, 'Settings', 'Logout'])
    const icons = buttons
      .slice(0, 18)
      .map(b => (b.querySelector('svg[width="20"]') as Element).getAttribute('class'))
    expect(new Set(icons).size).toBe(18)
  })

  it('has the light surface and right border, BRC / FIRC active, one locked item, and a neutral Settings badge', () => {
    render(<Preview />)
    const nav = screen.getByRole('navigation', { name: 'Sidebar preview' })
    expect(nav.style.background).toBeTruthy()
    expect(nav.style.borderRight).toContain('1px solid')
    const active = nav.querySelectorAll('[aria-current="page"]')
    expect(active).toHaveLength(1)
    expect(active[0].getAttribute('title')).toBe('BRC / FIRC')
    expect(nav.querySelectorAll('.lucide-lock')).toHaveLength(1)
    const settings = within(nav).getByRole('button', { name: /^Settings/ })
    const badge = settings.querySelector('.ds-badge') as HTMLElement
    expect(badge.textContent).toBe('2')
    expect(badge).toHaveAttribute('data-variant', 'neutral')
  })

  it('moves the active item when one is pressed', async () => {
    const user = userEvent.setup()
    render(<Preview />)
    const nav = screen.getByRole('navigation', { name: 'Sidebar preview' })
    await user.click(within(nav).getByRole('button', { name: 'Shipments' }))
    expect(within(nav).getByRole('button', { name: 'Shipments' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('button', { name: 'BRC / FIRC' })).not.toHaveAttribute('aria-current')
  })

  it('shows a narrow strip so the longest label can be seen cut with an ellipsis', () => {
    render(<Preview />)
    const narrow = screen.getByRole('navigation', { name: 'Narrow sidebar preview' })
    expect(narrow.style.width).toBe('160px')
    expect(within(narrow).getByRole('button', { name: 'Regulatory Updates' })).toHaveAttribute('title', 'Regulatory Updates')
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

// Known limitation (d), closed in plan 02.1-11: the demo radios used 13px
// controls and 12px text. Each radio now sits in a 44px-high label at Body size
// with a 16px control. The inline style is what is checked, because the phone
// rule in ds.css only applies below 640px.
describe('demo radios are 44px targets (limitation d)', () => {
  function expectTappable(radios: HTMLElement[], expectedCount: number) {
    expect(radios).toHaveLength(expectedCount)
    for (const radio of radios) {
      const label = radio.closest('label') as HTMLLabelElement
      expect(label, `label for ${radio.getAttribute('value')}`).not.toBeNull()
      expect(label.style.minHeight).toBe('44px')
      expect(label.style.display).toBe('inline-flex')
      expect(label.style.alignItems).toBe('center')
      expect(label.style.fontSize).toBe(ds.fontSize.body)
      expect(radio.style.width).toBe('16px')
      expect(radio.style.height).toBe('16px')
    }
  }

  it('Role example radios in preview section 9', () => {
    render(<Preview />)
    const box = within(section('Plan and role')).getByRole('group', { name: 'Role example' })
    expectTappable(within(box).getAllByRole('radio'), 3)
  })

  it('Preview state radios on ?demo=brc', () => {
    render(<BRCDemoPage />)
    const group = screen.getByRole('radiogroup', { name: 'Preview state' })
    expectTappable(within(group).getAllByRole('radio'), 8)
  })
})
