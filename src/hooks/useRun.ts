// useRun: the one action wrapper for the Invoices and Masters screens (02.3-01).
//
// run(fn, okText?) clears the message and sets busy, awaits fn, then shows okText as an
// 'ok' message (nothing when okText is omitted) or the raw error text as an 'error'
// message, and always puts busy back. Only one action runs at a time: a run that starts
// while another is in flight is skipped and touches nothing, so a double click cannot
// write two rows. A failure is also logged with the screen label.
//
// The message carries action results only. A screen's load failure belongs to its own
// load-error state, not here.

import { useCallback, useRef, useState } from 'react'
import type { BannerMessage } from '@/components/ds/Banner'

export type RunResult = 'ok' | 'failed' | 'skipped'

export function useRun(label: string): {
  busy: boolean
  message: BannerMessage | null
  setMessage: (m: BannerMessage | null) => void
  run: (fn: () => Promise<void>, okText?: string) => Promise<RunResult>
} {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<BannerMessage | null>(null)
  // A ref, not state: two clicks in one tick must both see the first one in flight.
  const busyRef = useRef(false)

  const run = useCallback(async (fn: () => Promise<void>, okText?: string): Promise<RunResult> => {
    if (busyRef.current) return 'skipped'
    busyRef.current = true
    setBusy(true)
    setMessage(null)
    try {
      await fn()
      if (okText) setMessage({ kind: 'ok', text: okText })
      return 'ok'
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : String(error) })
      console.error(`[${label}] action failed`, error)
      return 'failed'
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [label])

  return { busy, message, setMessage, run }
}
