// Where Razorpay may send the payer back after a payment link.
// Only https on the live app's hosts; anything else is refused so a link
// can never redirect a payer to another site.

export const DEFAULT_CALLBACK_URL = 'https://www.complianceos.co.in/?payment=success'

const ALLOWED_HOSTS = new Set(['www.complianceos.co.in', 'complianceos.co.in'])

/** The URL to use, or null when the supplied one is not allowed. */
export function resolveCallbackUrl(input: unknown): string | null {
  if (input === undefined || input === null) return DEFAULT_CALLBACK_URL
  if (typeof input !== 'string') return null
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return null
  if (!ALLOWED_HOSTS.has(url.hostname)) return null
  return url.toString()
}
