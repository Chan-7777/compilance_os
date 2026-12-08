import { it, expect, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { h, reset } from './test-supabase'

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('./test-supabase')).supabase }))

import { useChecklistProgress } from '@/hooks/useChecklistProgress'

it('a read-only checklist never ticks or saves', async () => {
  reset()
  const { result } = renderHook(() => useChecklistProgress({
    companyId: 'client-co', countryCode: 'EU', product: 'steel', enabled: true, readOnly: true,
  }))
  await waitFor(() => expect(result.current.loadState).toBe('ready'))
  act(() => result.current.toggle('a'))
  await act(async () => { await new Promise((r) => setTimeout(r, 600)) })
  window.dispatchEvent(new Event('pagehide'))
  expect(result.current.checkedItems).toEqual({})
  expect(h.writes).toEqual([])
})
