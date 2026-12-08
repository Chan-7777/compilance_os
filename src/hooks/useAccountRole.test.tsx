import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }))

import { useAccountRole } from './useAccountRole'

const profile = (account_role: string | null, role = 'owner', company_id = 'co-1') =>
  ({ company_id, role, company: { account_role } })

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ data: [{ id: 'l1' }], error: null })
  localStorage.clear()
})

describe('useAccountRole', () => {
  it('exporter: not CA mode, manages accountants, never reads links', () => {
    const p = profile('exporter')
    const { result } = renderHook(() => useAccountRole(p, true))
    expect(result.current).toMatchObject({ role: 'exporter', isCaMode: false, canManageAccountants: true, legacyCaLinks: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('ca: CA mode and no accountant management', () => {
    const { result } = renderHook(() => useAccountRole(profile('ca'), true))
    expect(result.current).toMatchObject({ isCaMode: true, canManageAccountants: false })
  })

  it('both: starts as exporter, switches, keeps accountant access, remembers per company', () => {
    const { result } = renderHook(() => useAccountRole(profile('both', 'admin'), true))
    expect(result.current.isCaMode).toBe(false)
    act(() => result.current.setMode('ca'))
    expect(result.current).toMatchObject({ mode: 'ca', isCaMode: true, canManageAccountants: true })
    expect(renderHook(() => useAccountRole(profile('both'), true)).result.current.isCaMode).toBe(true)
    expect(renderHook(() => useAccountRole(profile('both', 'owner', 'co-2'), true)).result.current.isCaMode).toBe(false)
    expect(renderHook(() => useAccountRole(profile('exporter'), true)).result.current.isCaMode).toBe(false)
  })

  it('NULL role: exporter menu, with the old link check until the role is answered', async () => {
    const p = profile(null)
    const { result } = renderHook(() => useAccountRole(p, true))
    await waitFor(() => expect(result.current.legacyCaLinks).toBe(true))
    expect(result.current).toMatchObject({ role: null, isCaMode: false, canManageAccountants: true })
    act(() => result.current.saveRole('ca'))
    expect(result.current).toMatchObject({ role: 'ca', isCaMode: true, legacyCaLinks: false })
  })

  it('a viewer manages no accountants', () => {
    const { result } = renderHook(() => useAccountRole(profile('exporter', 'viewer'), true))
    expect(result.current.canManageAccountants).toBe(false)
  })
})
