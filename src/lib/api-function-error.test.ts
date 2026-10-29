import { describe, it, expect, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: { from: vi.fn(), functions: { invoke: vi.fn() } } }))

import { functionErrorDetail } from './api'

describe('functionErrorDetail', () => {
  it('prefers the error field of the function response body', async () => {
    const err = { message: 'Edge Function returned a non-2xx status code', context: { json: async () => ({ error: 'Zonos said no' }) } }
    expect(await functionErrorDetail(err)).toBe('Zonos said no')
  })

  it('falls back to the error message when the body cannot be read', async () => {
    const err = { message: 'plain failure', context: { json: async () => { throw new Error('not json') } } }
    expect(await functionErrorDetail(err)).toBe('plain failure')
  })

  it('falls back to the error message when there is no response', async () => {
    expect(await functionErrorDetail(new Error('network down'))).toBe('network down')
  })

  it('returns unknown for something that is not an error', async () => {
    expect(await functionErrorDetail(undefined)).toBe('unknown')
  })
})
