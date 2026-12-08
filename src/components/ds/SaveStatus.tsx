import type { CSSProperties } from 'react'
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react'
import { ds } from '@theme/ds'
import type { SaveState } from './Banner'
import { Button } from './Button'
import { DsIcon } from './icons'

// Inline Saving / Saved / Failed (DS-07). The failed state says what happened
// and gives the next step (D-06). Copy: straight apostrophe, one ellipsis char.

const ROW: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: ds.spacing.xs,
  fontSize: ds.fontSize.body,
}

export function SaveStatus({ state, onRetry, failedText }: {
  state: SaveState
  onRetry?: () => void
  /** Replaces "Couldn't save" when the caller knows why. */
  failedText?: string
}) {
  if (state === 'idle') return null

  if (state === 'saving') {
    return (
      <span role="status" style={{ ...ROW, color: ds.colors.textMuted }}>
        <span className="ds-spin" style={{ display: 'inline-flex' }}>
          <DsIcon icon={LoaderCircle} size={16} />
        </span>
        Saving…
      </span>
    )
  }

  if (state === 'saved') {
    return (
      <span role="status" style={{ ...ROW, color: ds.colors.status.done.text }}>
        <DsIcon icon={CircleCheck} size={16} />
        Saved
      </span>
    )
  }

  return (
    <span role="alert" style={{ ...ROW, color: ds.colors.status.breach.text }}>
      <DsIcon icon={CircleAlert} size={16} />
      {failedText ?? (onRetry ? "Couldn't save -" : "Couldn't save.")}
      {onRetry && (
        <Button variant="ghost" size="sm" write onClick={onRetry}>
          Retry saving
        </Button>
      )}
    </span>
  )
}
