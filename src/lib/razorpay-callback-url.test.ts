// razorpay-create-link used to default callback_url to
// https://app.complianceos.in (not our domain) and pass any client-supplied
// URL straight to Razorpay. Now: default to the live app, and accept only
// https URLs on www/apex complianceos.co.in (anything else is a 400).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { resolveCallbackUrl, DEFAULT_CALLBACK_URL } from '../../supabase/functions/_shared/callback-url.ts'

describe('resolveCallbackUrl', () => {
  it('defaults to the live app when none is sent', () => {
    expect(DEFAULT_CALLBACK_URL).toBe('https://www.complianceos.co.in/?payment=success')
    expect(resolveCallbackUrl(undefined)).toBe(DEFAULT_CALLBACK_URL)
    expect(resolveCallbackUrl(null)).toBe(DEFAULT_CALLBACK_URL)
  })

  it.each([
    'https://www.complianceos.co.in/?payment=success&plan=growth',
    'https://complianceos.co.in/?payment=success&plan=enterprise',
    'https://WWW.ComplianceOS.co.in/',
  ])('accepts %s', url => {
    expect(resolveCallbackUrl(url)).toBe(new URL(url).toString())
  })

  it.each([
    'https://app.complianceos.in/?payment=success',
    'http://www.complianceos.co.in/?payment=success',
    'https://evil.com/?x=https://www.complianceos.co.in',
    'https://www.complianceos.co.in.evil.com/',
    'https://evil.complianceos.co.in/',
    'https://www.complianceos.co.in:8443/',
    'https://user:pw@www.complianceos.co.in/',
    'javascript:alert(1)',
    'http://localhost:5173/?payment=success',
    '//www.complianceos.co.in/',
    'not a url',
    '',
    42,
    {},
  ])('rejects %s', url => {
    expect(resolveCallbackUrl(url)).toBeNull()
  })
})

describe('razorpay-create-link', () => {
  const src = readFileSync(resolve(__dirname, '../../supabase/functions/razorpay-create-link/index.ts'), 'utf8')

  it('no longer mentions the wrong domain and uses the allow-list', () => {
    expect(src).not.toContain('app.complianceos.in')
    expect(src).toContain("from '../_shared/callback-url.ts'")
    expect(src).toMatch(/resolveCallbackUrl\(callback_url\)/)
  })

  it('answers 400 for a callback URL outside the allow-list', () => {
    expect(src).toMatch(/Invalid callback_url[\s\S]{0,120}status: 400/)
  })
})
