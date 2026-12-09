// The Razorpay webhook's two pure rules: is it really Razorpay, and what to do.
import { describe, it, expect } from 'vitest'
import { createHmac } from 'node:crypto'
import { verifySignature, decideWebhook } from '../../supabase/functions/_shared/razorpay-decision'

const SECRET = 'test-webhook-secret'
const sign = (body: string, secret = SECRET) => createHmac('sha256', secret).update(body).digest('hex')

describe('verifySignature', () => {
  const body = '{"event":"payment_link.paid"}'
  it('accepts the HMAC of the raw body', async () => {
    expect(await verifySignature(body, sign(body), SECRET)).toBe(true)
  })
  it.each([
    ['a changed body', body + ' ', sign(body)],
    ['another secret', body, sign(body, 'other')],
    ['no header', body, ''],
    ['a short header', body, sign(body).slice(0, 62)],
    ['a long header', body, sign(body) + '00'],
  ])('refuses %s', async (_what, b, sig) => {
    expect(await verifySignature(b, sig, SECRET)).toBe(false)
  })
})

const order = { status: 'created', amount_paise: 1239000, razorpay_link_id: 'plink_1' }
const event = (link: object = {}, payment: object = {}, name = 'payment_link.paid') => ({
  event: name,
  payload: {
    payment_link: { entity: { id: 'plink_1', reference_id: 'o1', amount: 1239000, amount_paid: 1239000, ...link } },
    payment: { entity: { id: 'pay_1', status: 'captured', currency: 'INR', amount: 1239000, ...payment } },
  },
})

describe('decideWebhook', () => {
  it('applies an exact, captured payment', () => {
    expect(decideWebhook(event(), order)).toEqual(
      { action: 'apply', paymentId: 'pay_1', linkId: 'plink_1', amount: 1239000, currency: 'INR' })
  })
  it('calls a paid order a duplicate', () => {
    expect(decideWebhook(event(), { ...order, status: 'paid' }).action).toBe('duplicate')
  })
  it.each([
    ['link amount', event({ amount: 100 }), { amount: 100 }],
    ['amount paid', event({ amount_paid: 100 }), { amount: 100 }],
    ['payment amount', event({}, { amount: 100 }), { amount: 100 }],
    ['currency', event({}, { currency: 'USD' }), { currency: 'USD' }],
    ['link id', event({ id: 'plink_2' }), { linkId: 'plink_2' }],
  ])('rejects a wrong %s for good, passing the wrong value on', (_what, e, wrong) => {
    expect(decideWebhook(e, order)).toMatchObject({ action: 'reject', ...wrong })
  })
  it.each([
    ['no order for the reference', event(), null],
    ['another event', event({}, {}, 'payment.captured'), order],
    ['a payment not captured', event({}, { status: 'authorized' }), order],
    ['an empty body', {}, order],
  ])('ignores %s', (_what, e, o) => {
    expect(decideWebhook(e, o).action).toBe('ignore')
  })
})
