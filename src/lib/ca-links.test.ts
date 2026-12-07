import { describe, it, expect, vi, beforeEach } from 'vitest'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }))

import { acceptCaLink, approveCaScope, setCaWrite, CA_LINK_FAILED } from './ca-links'

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: null, error: null })
})

describe('ca-links', () => {
  it('a new accept grants the full scope', async () => {
    await acceptCaLink('l1')
    expect(rpc).toHaveBeenCalledWith('respond_ca_link', { p_link_id: 'l1', p_accept: true, p_scope: 2 })
  })

  it('approve and data entry call their functions', async () => {
    await approveCaScope('l1')
    await setCaWrite('l1', false)
    expect(rpc.mock.calls).toEqual([
      ['approve_ca_scope', { p_link_id: 'l1' }],
      ['set_ca_write', { p_link_id: 'l1', p_on: false }],
    ])
  })

  it.each([
    ['accept', () => acceptCaLink('l1')],
    ['approve', () => approveCaScope('l1')],
    ['write', () => setCaWrite('l1', true)],
  ] as const)('a failed %s logs the real error and throws the fixed sentence', async (key, call) => {
    const error = { message: 'internal detail' }
    rpc.mockResolvedValue({ data: null, error })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(call()).rejects.toThrow(CA_LINK_FAILED[key])
    expect(log).toHaveBeenCalledWith(expect.any(String), error)
    log.mockRestore()
  })
})
