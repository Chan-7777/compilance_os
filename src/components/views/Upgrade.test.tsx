// Upgrade renders from the shared plans file, sends only { plan, callback_url }
// to razorpay-create-link (the server decides the amount), and shows a failed
// checkout as a visible message instead of an unrendered toast.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke } },
}))

vi.mock('@/lib/api', () => ({
  functionErrorDetail: () => Promise.resolve('Razorpay credentials not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Supabase secrets.'),
}))

import { Upgrade } from './Upgrade'
import { CHECKOUT_PLANS, formatInr } from '../../../supabase/functions/_shared/plans.ts'

const failure = (status: number) => ({
  data: null,
  error: { message: 'Edge Function returned a non-2xx status code', context: { status } },
})

afterEach(() => {
  vi.unstubAllEnvs()
})

beforeEach(() => {
  invoke.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('Upgrade checkout', () => {
  it('sends plan and callback_url and no amount_paise', async () => {
    invoke.mockResolvedValue(failure(500))
    render(<Upgrade onNavigate={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /upgrade to growth/i }))
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    const [name, options] = invoke.mock.calls[0]
    expect(name).toBe('razorpay-create-link')
    expect(Object.keys(options.body).sort()).toEqual(['callback_url', 'plan'])
    expect(options.body.plan).toBe('growth')
    expect(JSON.stringify(options.body)).not.toContain('amount')
  })

  it('shows "Payments are not set up yet." for a 503, with no secret name and no Retry', async () => {
    invoke.mockResolvedValue(failure(503))
    render(<Upgrade onNavigate={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /upgrade to enterprise/i }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Payments are not set up yet.')
    expect(document.body.textContent ?? '').not.toMatch(/razorpay_/i)
    expect(document.body.textContent ?? '').not.toMatch(/RAZORPAY_KEY/)
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
  })

  it('shows "Couldn\'t start the payment." with Retry for any other failure, and Retry tries again', async () => {
    invoke.mockResolvedValue(failure(500))
    render(<Upgrade onNavigate={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /upgrade to growth/i }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't start the payment.")
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2))
    expect(invoke.mock.calls[1][1].body.plan).toBe('growth')
  })

  it('keeps technical detail in the console only', async () => {
    invoke.mockResolvedValue(failure(503))
    render(<Upgrade onNavigate={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /upgrade to growth/i }))
    await screen.findByRole('alert')
    expect(console.error).toHaveBeenCalled()
  })
})

describe('Upgrade prices', () => {
  it('displays prices equal to formatInr(priceInr) from the plans file, in the file order', () => {
    render(<Upgrade onNavigate={vi.fn()} />)
    const text = document.body.textContent ?? ''
    let last = -1
    for (const plan of CHECKOUT_PLANS) {
      const at = text.indexOf(formatInr(plan.priceInr))
      expect(at).toBeGreaterThan(last)
      last = at
      expect(screen.getByRole('button', { name: `Upgrade to ${plan.name}` })).toBeInTheDocument()
    }
  })
})

describe('Upgrade wording while the paywall is off', () => {
  it('says "Plans" and that every screen is open, and never says paying unlocks anything', () => {
    vi.stubEnv('VITE_ENFORCE_PAYWALL', '')
    render(<Upgrade onNavigate={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Plans' })).toBeInTheDocument()
    expect(screen.getByText('Every screen is open on every plan for now.')).toBeInTheDocument()
    expect(document.body.textContent ?? '').not.toMatch(/unlock/i)
  })

  it('keeps the upgrade wording when the paywall is enforced', () => {
    vi.stubEnv('VITE_ENFORCE_PAYWALL', 'true')
    render(<Upgrade onNavigate={vi.fn()} />)
    // The h1 is the shared title (D-27); the upgrade wording moves to the description line.
    expect(screen.getByRole('heading', { level: 1, name: 'Plans' })).toBeInTheDocument()
    expect(screen.getByText(/upgrade to unlock full access/i)).toBeInTheDocument()
    expect(screen.queryByText('Every screen is open on every plan for now.')).not.toBeInTheDocument()
  })
})

describe('Upgrade features', () => {
  it('lists no API access, multi-user, white-label, TReDS or live ICEGATE line', () => {
    render(<Upgrade onNavigate={vi.fn()} />)
    const items = screen.getAllByRole('listitem').map(li => li.textContent ?? '')
    expect(items.length).toBeGreaterThan(0)
    for (const text of items) expect(text).not.toMatch(/\bapi\b|white[\s-]?label|multi[\s-]?user|treds|live\s+icegate/i)
  })
})

describe('Upgrade page structure (D-21)', () => {
  it('has exactly one h1, with or without a blocked feature', () => {
    const { rerender } = render(<Upgrade onNavigate={vi.fn()} />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    rerender(<Upgrade onNavigate={vi.fn()} blockedFeature="Invoices" />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('names the blocked feature in a status message', () => {
    render(<Upgrade onNavigate={vi.fn()} blockedFeature="Invoices" />)
    expect(screen.getByRole('status')).toHaveTextContent('Invoices requires a paid plan.')
  })

  it('shows the current plan and goes back to the dashboard', () => {
    const onNavigate = vi.fn()
    render(<Upgrade onNavigate={onNavigate} currentPlan="growth" />)
    expect(screen.getByText(/current plan/i)).toHaveTextContent(/growth/i)
    fireEvent.click(screen.getByRole('button', { name: /back to dashboard/i }))
    expect(onNavigate).toHaveBeenCalledWith('dashboard')
  })

  it('disables the other plan buttons while one checkout is opening', async () => {
    invoke.mockReturnValue(new Promise(() => {}))
    render(<Upgrade onNavigate={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /upgrade to growth/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /opening payment/i })).toBeInTheDocument())
    const others = CHECKOUT_PLANS.filter(p => p.id !== 'growth').map(p => screen.getByRole('button', { name: `Upgrade to ${p.name}` }))
    for (const b of others) expect(b).toBeDisabled()
  })
})
