// useRun is the one action wrapper for Invoices and Masters: busy, the result message,
// the console log of a failure, and one action at a time (a second click while one is
// in flight is skipped, so a double click cannot write two rows).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useRun, type RunResult } from './useRun'

afterEach(() => {
  vi.restoreAllMocks()
})

/** A promise the test settles itself, to hold an action in flight. */
function deferred() {
  let resolve!: () => void
  let reject!: (e: unknown) => void
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('useRun', () => {
  it('starts idle: not busy, no message', () => {
    const { result } = renderHook(() => useRun('Masters'))
    expect(result.current.busy).toBe(false)
    expect(result.current.message).toBeNull()
  })

  it('is busy and has cleared the message while the action is pending, then shows okText', async () => {
    const { result } = renderHook(() => useRun('Masters'))
    act(() => result.current.setMessage({ kind: 'error', text: 'old' }))
    const held = deferred()
    let outcome!: Promise<RunResult>
    act(() => { outcome = result.current.run(() => held.promise, 'Saved') })
    expect(result.current.busy).toBe(true)
    expect(result.current.message).toBeNull()
    await act(async () => { held.resolve(); await outcome })
    expect(result.current.busy).toBe(false)
    expect(result.current.message).toEqual({ kind: 'ok', text: 'Saved' })
    await expect(outcome).resolves.toBe('ok')
  })

  it('leaves the message empty after a success when no okText is given', async () => {
    const { result } = renderHook(() => useRun('Invoices'))
    let outcome: RunResult | undefined
    await act(async () => { outcome = await result.current.run(async () => {}) })
    expect(outcome).toBe('ok')
    expect(result.current.message).toBeNull()
    expect(result.current.busy).toBe(false)
  })

  it('shows the raw error text as an error, logs it with the screen label, and ends not busy', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const boom = new Error('boom')
    const { result } = renderHook(() => useRun('Masters'))
    let outcome: RunResult | undefined
    await act(async () => { outcome = await result.current.run(async () => { throw boom }, 'Saved') })
    expect(outcome).toBe('failed')
    expect(result.current.message).toEqual({ kind: 'error', text: 'boom' })
    expect(result.current.busy).toBe(false)
    expect(log).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalledWith('[Masters] action failed', boom)
  })

  it('shows String(value) for a rejection that is not an Error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useRun('Masters'))
    await act(async () => { await result.current.run(() => Promise.reject('plain text failure')) })
    expect(result.current.message).toEqual({ kind: 'error', text: 'plain text failure' })
  })

  it('skips a second run while the first is in flight, without calling it or touching the message', async () => {
    const { result } = renderHook(() => useRun('Masters'))
    const held = deferred()
    let first!: Promise<RunResult>
    act(() => { first = result.current.run(() => held.promise, 'Saved') })
    act(() => result.current.setMessage({ kind: 'info', text: 'shown meanwhile' }))
    const second = vi.fn(async () => {})
    let skipped: RunResult | undefined
    await act(async () => { skipped = await result.current.run(second, 'Second') })
    expect(skipped).toBe('skipped')
    expect(second).not.toHaveBeenCalled()
    expect(result.current.message).toEqual({ kind: 'info', text: 'shown meanwhile' })
    expect(result.current.busy).toBe(true)

    await act(async () => { held.resolve(); await first })
    expect(result.current.busy).toBe(false)

    // Once the first has settled, a new run goes ahead.
    const third = vi.fn(async () => {})
    let outcome: RunResult | undefined
    await act(async () => { outcome = await result.current.run(third, 'Third') })
    expect(outcome).toBe('ok')
    expect(third).toHaveBeenCalledTimes(1)
    expect(result.current.message).toEqual({ kind: 'ok', text: 'Third' })
  })

  it('never sticks busy: after a failed run the next run starts normally and can succeed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useRun('Masters'))
    await act(async () => { await result.current.run(async () => { throw new Error('first failed') }) })
    expect(result.current.busy).toBe(false)

    const held = deferred()
    let next!: Promise<RunResult>
    act(() => { next = result.current.run(() => held.promise, 'Recovered') })
    expect(result.current.busy).toBe(true)
    expect(result.current.message).toBeNull()
    await act(async () => { held.resolve(); await next })
    await expect(next).resolves.toBe('ok')
    expect(result.current.message).toEqual({ kind: 'ok', text: 'Recovered' })
  })

  it('keeps the same run function across re-renders', async () => {
    const { result, rerender } = renderHook(() => useRun('Masters'))
    const first = result.current.run
    rerender()
    await act(async () => { await result.current.run(async () => {}, 'Saved') })
    rerender()
    expect(result.current.run).toBe(first)
  })

  it('setMessage shows a message and null clears it', () => {
    const { result } = renderHook(() => useRun('Masters'))
    act(() => result.current.setMessage({ kind: 'error', text: 'Buyer name is required' }))
    expect(result.current.message).toEqual({ kind: 'error', text: 'Buyer name is required' })
    act(() => result.current.setMessage(null))
    expect(result.current.message).toBeNull()
  })
})
