// Buy credits page (07-09): every figure comes from CREDIT_PRICING, the balance
// comes only from credit_summary, only the owner can buy, and the client sends
// { packs, buyerGstin, callbackUrl } and never an amount.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const { invoke, rpc } = vi.hoisted(() => ({ invoke: vi.fn(), rpc: vi.fn() }))

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke }, rpc },
}))

vi.mock('@/lib/api', () => ({
  functionErrorDetail: () => Promise.resolve('Razorpay credentials not configured. Set RAZORPAY_KEY_ID in Supabase secrets.'),
}))

import { Upgrade } from './Upgrade'
import { CREDIT_PRICING, formatInr, packTotals } from '../../../supabase/functions/_shared/plans.ts'

const summary = (over: Record<string, unknown> = {}) => ({
  balance: 42,
  held: 0,
  next_expiry_at: '2027-11-03T00:00:00Z',
  next_expiry_credits: 40,
  lots: [
    { source: 'free', usable_for: 'shipment', granted: 10, remaining: 10 },
    { source: 'free', usable_for: 'ai', granted: 3, remaining: 2 },
    { source: 'purchase', usable_for: null, granted: 50, remaining: 40 },
  ],
  orders: [
    { paid_at: '2026-11-03T10:00:00Z', packs: 1, credits: 50, base_paise: 1050000, gst_paise: 189000, amount_paise: 1239000, buyer_gstin: null, razorpay_payment_id: 'pay_1' },
  ],
  ...over,
})

const failure = (status: number) => ({
  data: null,
  error: { message: 'Edge Function returned a non-2xx status code', context: { status } },
})

afterEach(() => {
  vi.unstubAllEnvs()
})

beforeEach(() => {
  invoke.mockReset()
  rpc.mockReset()
  rpc.mockResolvedValue({ data: summary(), error: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('Buy credits while the paywall is off', () => {
  it('says credits are not on sale, makes no function or RPC call, and has no buy button', () => {
    vi.stubEnv('VITE_ENFORCE_PAYWALL', '')
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Buy credits' })).toBeInTheDocument()
    expect(screen.getByText(/credits are not on sale yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /buy/i })).not.toBeInTheDocument()
    expect(invoke).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('still shows the price list', () => {
    vi.stubEnv('VITE_ENFORCE_PAYWALL', '')
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    expect(document.body.textContent).toContain(`${CREDIT_PRICING.cost.shipment} credits`)
  })
})

describe('Buy credits with the paywall on', () => {
  beforeEach(() => vi.stubEnv('VITE_ENFORCE_PAYWALL', 'true'))

  it('reads the balance once from credit_summary and shows it', async () => {
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    expect(await screen.findByText(/42 credits/)).toBeInTheDocument()
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('credit_summary')
  })

  it('shows held credits as a separate line only when above zero', async () => {
    const { unmount } = render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    await screen.findByText(/42 credits/)
    expect(screen.queryByText(/held by checks in progress/i)).not.toBeInTheDocument()
    unmount()
    rpc.mockResolvedValue({ data: summary({ held: 3 }), error: null })
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    expect(await screen.findByText('3 credits held by checks in progress')).toBeInTheDocument()
  })

  it('shows free grant use, next expiry, history and the expiry and no-refund line', async () => {
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    await screen.findByText(/42 credits/)
    expect(screen.getByText('Free shipment')).toBeInTheDocument()
    expect(screen.getByText('Free AI checks')).toBeInTheDocument()
    expect(screen.getByText(/40 credits expire on/i)).toBeInTheDocument()
    expect(document.body.textContent).toContain(formatInr(packTotals(1).totalPaise / 100))
    expect(screen.getByText(/credits expire 12 months after purchase\. no refunds\./i)).toBeInTheDocument()
  })

  it('states the import, CA and IEC/GSTIN rules', async () => {
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    await screen.findByText(/42 credits/)
    const text = document.body.textContent ?? ''
    expect(text).toMatch(/dated before you signed up import free, once each/i)
    expect(text).toMatch(/your CA adds for you costs your CA 10 credits/i)
    expect(text).toMatch(/valid IEC or GSTIN/i)
    expect(text).toMatch(/one free grant per PAN/i)
  })

  it('sends only packs, buyerGstin and callbackUrl', async () => {
    // No link in the answer, so the page stays put instead of navigating.
    invoke.mockResolvedValue({ data: null, error: { message: 'x', context: { status: 500 } } })
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    await screen.findByText(/42 credits/)
    fireEvent.change(screen.getByLabelText(/packs/i), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText(/gstin/i), { target: { value: '27AAPFU0939F1ZV' } })
    fireEvent.click(screen.getByRole('button', { name: /buy 100 credits/i }))
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1))
    const [name, options] = invoke.mock.calls[0]
    expect(name).toBe('razorpay-create-link')
    expect(Object.keys(options.body).sort()).toEqual(['buyerGstin', 'callbackUrl', 'packs'])
    expect(options.body.packs).toBe(2)
    expect(JSON.stringify(options.body)).not.toMatch(/amount|plan/i)
    expect(options.body.buyerGstin).toBe('27AAPFU0939F1ZV')
    expect(options.body.callbackUrl).toMatch(/\?payment=success$/)
  })

  it('shows the total with GST for the chosen packs from packTotals', async () => {
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    await screen.findByText(/42 credits/)
    fireEvent.change(screen.getByLabelText(/packs/i), { target: { value: '3' } })
    expect(document.body.textContent).toContain(formatInr(packTotals(3).totalPaise / 100))
  })

  it('shows "Payments are not set up yet." for a 503 with no Retry and no secret name', async () => {
    invoke.mockResolvedValue(failure(503))
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    await screen.findByText(/42 credits/)
    fireEvent.click(screen.getByRole('button', { name: /buy 50 credits/i }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Payments are not set up yet.')
    expect(document.body.textContent ?? '').not.toMatch(/RAZORPAY_KEY/)
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument()
  })

  it('shows "Couldn\'t start the payment." with Retry for another failure, and Retry tries again', async () => {
    invoke.mockResolvedValue(failure(500))
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    await screen.findByText(/42 credits/)
    fireEvent.click(screen.getByRole('button', { name: /buy 50 credits/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't start the payment.")
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2))
    expect(console.error).toHaveBeenCalled()
  })

  it('greys the buy button for an admin and says only the owner can buy', async () => {
    render(<Upgrade onNavigate={vi.fn()} teamRole="admin" />)
    await screen.findByText(/42 credits/)
    expect(screen.getByRole('button', { name: /buy 50 credits/i })).toBeDisabled()
    expect(screen.getByText('Only the account owner can buy credits')).toBeInTheDocument()
    expect(screen.getByText(/credits expire 12 months after purchase/i)).toBeInTheDocument()
  })

  it('shows a retryable message when the balance cannot load, and never a balance', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    render(<Upgrade onNavigate={vi.fn()} teamRole="owner" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't load your credits/i)
    expect(document.body.textContent ?? '').not.toMatch(/\b0 credits\b/)
    expect(document.body.textContent ?? '').not.toContain('boom')
  })
})

describe('Buy credits page structure', () => {
  it('has exactly one h1, with or without a blocked feature', () => {
    const { rerender } = render(<Upgrade onNavigate={vi.fn()} />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    rerender(<Upgrade onNavigate={vi.fn()} blockedFeature="Invoices" />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('names the blocked feature in a status message and goes back to the dashboard', () => {
    const onNavigate = vi.fn()
    render(<Upgrade onNavigate={onNavigate} blockedFeature="Invoices" />)
    expect(screen.getByRole('status')).toHaveTextContent('Invoices needs credits.')
    fireEvent.click(screen.getByRole('button', { name: /back to dashboard/i }))
    expect(onNavigate).toHaveBeenCalledWith('dashboard')
  })
})
