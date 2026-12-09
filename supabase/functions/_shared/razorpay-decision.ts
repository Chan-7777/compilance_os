// The Razorpay webhook's two pure rules: is it really Razorpay, and what to do.
// Field names follow Razorpay's payment-link webhook docs.

/** HMAC-SHA256 hex of the raw body, compared in constant time. */
export async function verifySignature(body: string, signature: string, secret: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const key = await globalThis.crypto.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(body)))
  const expected = Array.from(mac, b => b.toString(16).padStart(2, '0')).join('')
  if (signature.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
  return diff === 0
}

export interface PaymentOrder {
  status: string
  amount_paise: number
  razorpay_link_id: string | null
}

export type WebhookDecision =
  | { action: 'ignore'; reason: string }
  | { action: 'duplicate' }
  // 'reject' carries the wrong value, so the database marks the order mismatch.
  | { action: 'apply' | 'reject'; paymentId: string; linkId: string; amount: number; currency: string }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function decideWebhook(event: any, order: PaymentOrder | null): WebhookDecision {
  if (event?.event !== 'payment_link.paid') return { action: 'ignore', reason: 'event' }
  const link = event.payload?.payment_link?.entity
  const payment = event.payload?.payment?.entity
  if (!link || !payment?.id) return { action: 'ignore', reason: 'payload' }
  if (!order) return { action: 'ignore', reason: 'unknown reference' }
  if (order.status === 'paid') return { action: 'duplicate' }
  if (payment.status !== 'captured') return { action: 'ignore', reason: 'not captured' }

  const wrongAmount = [payment.amount, link.amount, link.amount_paid].find(a => a !== order.amount_paise)
  const ok = wrongAmount === undefined && payment.currency === 'INR' && link.id === order.razorpay_link_id
  return {
    action: ok ? 'apply' : 'reject',
    paymentId: String(payment.id),
    linkId: String(link.id),
    // A missing amount must not read as the right one.
    amount: wrongAmount === undefined ? order.amount_paise : Number(wrongAmount) || 0,
    currency: String(payment.currency),
  }
}
