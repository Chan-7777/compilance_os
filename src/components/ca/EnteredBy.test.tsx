import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, renderHook, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/lib/ca-write', async (orig) => ({ ...(await orig<object>()), loadCaChanges: h.load }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))

import { EnteredBy } from './EnteredBy'
import { useCaChanges } from './useCaChanges'

const entries = [{
  id: 'c1', row_id: 'r1', ca_display_name: 'Rao & Co', op: 'UPDATE',
  old: { refund_status: 'pending' }, new: { refund_status: 'credited' }, at: '2026-12-08T10:00:00',
}]

beforeEach(() => { h.load.mockReset().mockResolvedValue(new Map()) })
afterEach(cleanup)

describe('EnteredBy', () => {
  it('shows the firm and date, and the history on request', () => {
    render(<EnteredBy entries={entries} />)
    expect(screen.getByText('Entered by Rao & Co, 8 Dec 2026')).toBeTruthy()
    expect(screen.queryByRole('list')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'History' }))
    expect(screen.getByRole('listitem').textContent).toContain('Refund status: pending to credited')
  })
  it('shows nothing without entries', () => {
    const { container } = render(<EnteredBy entries={undefined} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('useCaChanges', () => {
  it('loads once for the rows shown', async () => {
    h.load.mockResolvedValue(new Map([['r1', entries]]))
    const { result, rerender } = renderHook(() => useCaChanges('co', 'igst_claims', [{ id: 'r1' }]))
    await waitFor(() => expect(result.current.get('r1')).toEqual(entries))
    rerender()
    expect(h.load).toHaveBeenCalledTimes(1)
    expect(h.load).toHaveBeenCalledWith('co', 'igst_claims', ['r1'])
  })
  it('shows nothing and logs when the read fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    h.load.mockRejectedValue(new Error('x'))
    const { result } = renderHook(() => useCaChanges('co', 'igst_claims', [{ id: 'r1' }]))
    await waitFor(() => expect(log).toHaveBeenCalled())
    expect(result.current.size).toBe(0)
    log.mockRestore()
  })
  it('drops a late answer for another company', async () => {
    let late!: (m: Map<string, unknown>) => void
    h.load.mockImplementationOnce(() => new Promise(r => { late = r }))
    const { result, rerender } = renderHook(({ co }) => useCaChanges(co, 'igst_claims', [{ id: 'r1' }]), {
      initialProps: { co: 'a' },
    })
    rerender({ co: 'b' })
    late(new Map([['r1', entries]]))
    await waitFor(() => expect(h.load).toHaveBeenCalledTimes(2))
    expect(result.current.size).toBe(0)
  })
})
