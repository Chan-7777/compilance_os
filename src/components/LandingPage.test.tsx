// The public landing page makes no claim that is false today (no trial, no
// India hosting or data-in-India, no "Notif. 60", no WhatsApp alerts) and shows
// prices from the one plans file (supabase/functions/_shared/plans.ts). Claims
// the owner and lawyer have not decided yet stay exactly as they are.
import { describe, it, expect, vi } from 'vitest'
import { render, within } from '@testing-library/react'
import { LandingPage } from './LandingPage'
import { LANDING_TIERS, formatInr } from '../../supabase/functions/_shared/plans.ts'

function renderPage() {
  return render(
    <LandingPage
      onSignIn={vi.fn().mockResolvedValue({ error: null })}
      onSignUp={vi.fn().mockResolvedValue({ error: null })}
    />,
  )
}

/** The element's own text, without the text of its child elements. */
function ownText(el: Element): string {
  return Array.from(el.childNodes)
    .filter(n => n.nodeType === Node.TEXT_NODE)
    .map(n => n.textContent ?? '')
    .join('')
    .trim()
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
  it('renders one price per landing tier, from the plans file, in file order', () => {
    const { container } = renderPage()
    const pricing = container.querySelector('#lp-pricing') as HTMLElement
    expect(pricing).not.toBeNull()
    const prices = within(pricing).getAllByText(/^₹[\d,]+$/).map(ownText)
    expect(LANDING_TIERS.length).toBe(3)
    expect(prices).toEqual(LANDING_TIERS.map(t => formatInr(t.priceInr)))
  })

  it('shows each tier name and button label from the plans file', () => {
    const { container } = renderPage()
    const pricing = container.querySelector('#lp-pricing') as HTMLElement
    for (const tier of LANDING_TIERS) {
      expect(within(pricing).getByText(tier.name)).toBeTruthy()
      expect(within(pricing).getAllByRole('button', { name: tier.cta }).length).toBeGreaterThan(0)
    }
  })
})
