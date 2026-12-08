import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Onboarding } from './Onboarding'
import { ds } from '@theme/ds'

// Release B-2 plan 02.1-06 (D-11, D-12, D-17, D-08): role cards use lucide line icons,
// markets are grey country chips (no flag emoji), the selected tick is a lucide Check,
// and the primary action fill is the teal accent.
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchHSLookup: vi.fn().mockResolvedValue([]),
}))

const REGIONAL_INDICATOR = /[\u{1F1E6}-\u{1F1FF}]/u
const EMOJI = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

function renderOnboarding() {
  return render(<Onboarding onComplete={vi.fn()} />)
}

function goToMarkets() {
  fireEvent.click(screen.getByRole('button', { name: /^Exporter/ }))
  fireEvent.click(screen.getByRole('button', { name: /Next/ }))
  fireEvent.change(screen.getByPlaceholderText('ABC Exports Pvt Ltd'), { target: { value: 'Acme Exports' } })
  fireEvent.click(screen.getByRole('button', { name: /Next/ }))
  fireEvent.click(screen.getByRole('button', { name: /Food & Agriculture/ }))
  fireEvent.click(screen.getByRole('button', { name: /Next/ }))
}

describe('Onboarding role step', () => {
  it('draws three role cards with lucide arrow icons, not text arrows', () => {
    const { container } = renderOnboarding()
    expect(container.querySelector('svg.lucide-arrow-right')).not.toBeNull()
    expect(container.querySelector('svg.lucide-arrow-left-right')).not.toBeNull()
    expect(container.querySelector('svg.lucide-arrow-left')).toBeNull()
    const exporter = screen.getByRole('button', { name: /^Exporter/ })
    expect(exporter.textContent).not.toMatch(/[←→⇄]/)
    expect(screen.getByRole('button', { name: /^Both/ })).toBeInTheDocument()
  })

  it('offers no Importer role', () => {
    renderOnboarding()
    expect(screen.queryByRole('button', { name: /Importer/ })).toBeNull()
  })

  it('shows a lucide Check on the chosen role and no emoji', () => {
    const { container } = renderOnboarding()
    expect(container.querySelector('svg.lucide-check')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Exporter/ }))
    expect(container.querySelector('svg.lucide-check')).not.toBeNull()
    expect(container.textContent ?? '').not.toMatch(EMOJI)
  })

  it('fills the enabled Continue button with the teal accent', () => {
    renderOnboarding()
    fireEvent.click(screen.getByRole('button', { name: /^Exporter/ }))
    const next = screen.getByRole('button', { name: /Next/ })
    expect(next).toBeEnabled()
    expect(next).toHaveStyle({ backgroundColor: ds.colors.accent })
  })
})

describe('Onboarding markets step', () => {
  it('lists the same six markets as grey country chips with no regional indicator', () => {
    const { container } = renderOnboarding()
    goToMarkets()
    expect(container.textContent ?? '').not.toMatch(REGIONAL_INDICATOR)
    for (const name of ['European Union', 'United States', 'United Kingdom', 'UAE / GCC', 'Japan', 'Australia']) {
      expect(screen.getByText(name)).toBeInTheDocument()
    }
    expect(container.querySelectorAll('.ds-chip').length).toBe(6)
    expect(screen.getByLabelText('European Union')).toHaveTextContent('EU')
    expect(screen.getByLabelText('United Kingdom')).toHaveTextContent('GB')
  })

  it('shows a lucide Check on a chosen market', () => {
    const { container } = renderOnboarding()
    goToMarkets()
    fireEvent.click(screen.getByRole('button', { name: /European Union/ }))
    expect(container.querySelector('svg.lucide-check')).not.toBeNull()
  })
})

describe('Onboarding role paths (CA-02, D-12, D-15)', () => {
  const next = () => fireEvent.click(screen.getByRole('button', { name: /Next/ }))
  const pick = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }))

  it('offers Exporter, CA or CHA and Both, without the old import wording', () => {
    const { container } = renderOnboarding()
    expect(screen.getByRole('button', { name: /^CA or CHA/ })).toBeInTheDocument()
    expect(container.textContent).toContain('I export and I advise exporters')
    expect(container.textContent).not.toContain('export and import')
  })

  it('CA path: firm name, optional unverified number, then Finish', () => {
    const onComplete = vi.fn()
    render(<Onboarding onComplete={onComplete} />)
    pick(/^CA or CHA/); next()
    fireEvent.change(screen.getByLabelText(/Firm name/), { target: { value: 'Rao & Co' } })
    next()
    expect(screen.getByText(/not verified/i)).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Step 3 of 3')
    fireEvent.change(screen.getByLabelText(/membership or CHA licence/i), { target: { value: '  012345 ' } })
    pick(/Finish/)
    expect(onComplete).toHaveBeenCalledWith('', [], { accountRole: 'ca', caMembershipNo: '012345', name: 'Rao & Co' })
  })

  it('CA path: an empty number is saved as null', () => {
    const onComplete = vi.fn()
    render(<Onboarding onComplete={onComplete} />)
    pick(/^CA or CHA/); next()
    fireEvent.change(screen.getByLabelText(/Firm name/), { target: { value: 'Rao & Co' } })
    next(); pick(/Finish/)
    expect(onComplete.mock.calls[0][2].caMembershipNo).toBeNull()
  })

  it.each([
    [/^Exporter/, 'exporter', 6],
    [/^Both/, 'both', 7],
  ])('path %s completes with account role %s in %i steps', (card, role, total) => {
    const onComplete = vi.fn()
    render(<Onboarding onComplete={onComplete} />)
    pick(card); next()
    fireEvent.change(screen.getByPlaceholderText('ABC Exports Pvt Ltd'), { target: { value: 'Acme Exports' } })
    next(); pick(/Food & Agriculture/); next(); pick(/European Union/); next(); next()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', `Step 6 of ${total}`)
    if (total === 7) next()
    pick(/Set up my dashboard/)
    expect(onComplete.mock.calls[0][2]).toMatchObject({ accountRole: role, tradeRole: 'exporter' })
  })
})
