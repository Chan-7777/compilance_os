import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }))

import { useCaAccount } from './useCaAccount'

beforeEach(() => {
  rpc.mockReset()
})

describe('useCaAccount', () => {
  it('is false until a read answers, then true when any link row comes back (any status)', async () => {
    rpc.mockResolvedValue({ data: [{ id: 'l1', status: 'pending' }], error: null })
    const { result } = renderHook(() => useCaAccount('co-1', true))
    expect(result.current.isCa).toBe(false)
    await waitFor(() => expect(result.current.isCa).toBe(true))
    expect(rpc).toHaveBeenCalledWith('list_ca_links')
  })

  it('stays false for no rows', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    const { result } = renderHook(() => useCaAccount('co-1', true))
    await waitFor(() => expect(rpc).toHaveBeenCalled())
    await act(async () => {})
    expect(result.current.isCa).toBe(false)
  })

  it('stays false after an error and after a rejected call', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    const first = renderHook(() => useCaAccount('co-1', true))
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(first.result.current.isCa).toBe(false)

    rpc.mockRejectedValueOnce(new Error('network'))
    const second = renderHook(() => useCaAccount('co-2', true))
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(second.result.current.isCa).toBe(false)
  })

  it('does not call the RPC when disabled or when there is no company id', async () => {
    renderHook(() => useCaAccount('co-1', false))
    renderHook(() => useCaAccount(null, true))
    await act(async () => {})
    expect(rpc).not.toHaveBeenCalled()
  })

  it('refresh re-reads', async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null })
    const { result } = renderHook(() => useCaAccount('co-1', true))
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1))
    rpc.mockResolvedValueOnce({ data: [{ id: 'l1', status: 'pending' }], error: null })
    act(() => result.current.refresh())
    await waitFor(() => expect(result.current.isCa).toBe(true))
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('ignores an answer for a previous company id', async () => {
    let resolveFirst: (v: unknown) => void = () => {}
    rpc.mockImplementationOnce(() => new Promise(res => { resolveFirst = res }))
    rpc.mockResolvedValueOnce({ data: [], error: null })
    const { result, rerender } = renderHook(({ id }) => useCaAccount(id, true), { initialProps: { id: 'co-1' } })
    rerender({ id: 'co-2' })
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2))
    await act(async () => { resolveFirst({ data: [{ id: 'l1', status: 'accepted' }], error: null }) })
    expect(result.current.isCa).toBe(false)
  })
})
