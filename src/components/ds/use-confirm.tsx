import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from './Dialog'

// useConfirm (Release B-3.1, DS-07): a promise-returning confirm for flows that
// ask before they go on (RoDTEP's HS-mismatch check). Only the confirm button
// resolves true. Keep, Escape, a superseding request and unmount all resolve
// false, so a write that waits on this can never run on anything but a yes
// (T-02.2-04).

export interface ConfirmOptions {
  title: string
  body: ReactNode
  confirmLabel: string
  keepLabel: string
  /** 'danger' (default) for a delete; 'primary' when the action is not destructive. */
  confirmVariant?: 'danger' | 'primary'
}

interface Pending {
  options: ConfirmOptions
  resolve: (answer: boolean) => void
}

export function useConfirm(): { confirm: (options: ConfirmOptions) => Promise<boolean>; dialog: ReactNode } {
  const [request, setRequest] = useState<ConfirmOptions | null>(null)
  // The resolver lives in a ref so a superseding call and the unmount cleanup
  // see the current one without waiting for a render.
  const pendingRef = useRef<Pending | null>(null)

  const settle = useCallback((answer: boolean) => {
    const current = pendingRef.current
    pendingRef.current = null
    setRequest(null)
    current?.resolve(answer)
  }, [])

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>(resolve => {
      // A second request while one is open answers the first with no.
      pendingRef.current?.resolve(false)
      pendingRef.current = { options, resolve }
      setRequest(options)
    })
  }, [])

  useEffect(
    () => () => {
      const current = pendingRef.current
      pendingRef.current = null
      current?.resolve(false)
    },
    [],
  )

  const dialog = (
    <ConfirmDialog
      open={request !== null}
      title={request?.title ?? ''}
      body={request?.body ?? ''}
      confirmLabel={request?.confirmLabel ?? ''}
      keepLabel={request?.keepLabel ?? ''}
      confirmVariant={request?.confirmVariant}
      onConfirm={() => settle(true)}
      onKeep={() => settle(false)}
    />
  )

  return { confirm, dialog }
}
