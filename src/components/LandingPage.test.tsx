// The public landing page makes no claim that is false today (no trial, no
// India hosting or data-in-India, no "Notif. 60", no WhatsApp alerts) and shows
// prices from the one plans file (supabase/functions/_shared/plans.ts). Claims
// the owner and lawyer have not decided yet stay exactly as they are.
import { describe, it, expect, vi } from 'vitest'
import { render, within, fireEvent, screen } from '@testing-library/react'
import { LandingPage } from './LandingPage'
import { colors } from '@theme/index'
import { CREDIT_PRICING, formatInr, packTotals } from '../../supabase/functions/_shared/plans.ts'

function renderPage() {
  return render(
    <LandingPage
      onSignIn={vi.fn().mockResolvedValue({ error: null })}
      onSignUp={vi.fn().mockResolvedValue({ error: null })}
    />,
  )
}

describe('LandingPage claims', () => {
  it.each(['14-Day', 'Hosted in India', 'Data in India', 'Notif. 60', 'WhatsApp Alerts'])(
    'does not say "%s"',
    claim => {
      const { container } = renderPage()
      expect(container.textContent).not.toContain(claim)
    },
  )

  it.each(['AES-256', 'DPDP Act', 'Free for your first shipment', 'DGFT · ICEGATE · GST Portal · AES-256'])(
    'leaves the undecided claim "%s" unchanged',
    claim => {
      const { container } = renderPage()
      expect(container.textContent).toContain(claim)
    },
  )
})

describe('LandingPage pricing', () => {
  it('shows the three price lines, built from the price file', () => {
    const { container } = renderPage()
    const pricing = container.querySelector('#lp-pricing') as HTMLElement
    expect(pricing).not.toBeNull()
    const one = packTotals(1)
    expect(within(pricing).getByText('First shipment free')).toBeTruthy()
    expect(within(pricing).getByText(`${formatInr(CREDIT_PRICING.creditPriceInr * CREDIT_PRICING.cost.shipment)} + GST per shipment`)).toBeTruthy()
    expect(within(pricing).getByText(
      `${CREDIT_PRICING.packCredits} credits for ${formatInr(one.basePaise / 100)} + GST (${formatInr(one.totalPaise / 100)})`,
    )).toBeTruthy()
    // The literal wording the owner approved.
    expect(pricing.textContent).toContain('₹2,100 + GST per shipment')
    expect(pricing.textContent).toContain('50 credits for ₹10,500 + GST (₹12,390)')
  })

  it('has one sign-up button and no monthly plan', () => {
    const { container } = renderPage()
    const pricing = container.querySelector('#lp-pricing') as HTMLElement
    expect(within(pricing).getAllByRole('button')).toHaveLength(1)
    expect(pricing.textContent).not.toMatch(/\/month|Exporter|CA \/ Professional/)
  })
})

describe('LandingPage theme (D-20, D-01, D-17)', () => {
  /** What the browser would compute for a CSS colour value, so hex and rgb() compare equal. */
  function normalise(value: string): string {
    const probe = document.createElement('div')
    probe.style.background = value
    return probe.style.background
  }

  it('closes the sign-in dialog with a lucide X labelled "Close sign-in"', () => {
    renderPage()
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign In' })[0])
    const close = screen.getByRole('button', { name: 'Close sign-in' })
    expect(close.querySelector('svg.lucide-x')).not.toBeNull()
    expect(close.textContent).toBe('')
  })

  it('uses no gradient and no blur in any rendered style, including the open dialog', () => {
    const { container } = renderPage()
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign In' })[0])
    const styled = [
      ...Array.from(container.querySelectorAll('[style]')),
      ...Array.from(document.body.querySelectorAll('[style]')),
    ]
    const bad = styled
      .map(el => el.getAttribute('style') ?? '')
      .filter(s => /gradient|backdrop|blur/i.test(s))
    expect(bad).toEqual([])
  })

  it('puts the footer band on colors.primary', () => {
    const { container } = renderPage()
    const footer = container.querySelector('footer') as HTMLElement
    expect(footer).not.toBeNull()
    expect(footer.style.background).toBe(normalise(colors.primary))
  })
})

// D-20 / HR-10: Release B-2 changed the landing page theme and emoji only. The
// headline, section headings, button labels and tier names stay as they were.
describe('LandingPage wording and structure (D-20)', () => {
  it('keeps the headline and the four section headings in order', () => {
    const { container } = renderPage()
    const h1s = Array.from(container.querySelectorAll('h1'))
    expect(h1s).toHaveLength(1)
    expect(h1s[0].textContent).toBe('Your refund is stuck.We tell you exactly why.')
    expect(Array.from(container.querySelectorAll('h2')).map(h => h.textContent)).toEqual([
      'The errors that nobody tells you about',
      'Everything in one place',
      'Pay when it pays for itself',
      'Stop chasing. Start knowing.',
    ])
  })

  it('keeps every call-to-action label in page order', () => {
    const { container } = renderPage()
    expect(Array.from(container.querySelectorAll('button')).map(b => b.textContent)).toEqual([
      'Pricing', 'Sign In', 'Start Free', 'Start Free', 'View pricing',
      "Start diagnosing — it's free", 'Start Free', 'Create Free Account',
    ])
  })
})
