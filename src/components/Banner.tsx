// ============================================================================
// Banner - shared inline error / ok message with an optional Retry button.
//
// Moved out of Invoices.tsx unchanged in look. Error banners use role="alert"
// and ok banners role="status". Prefer this over toasts for anything a user
// must not miss: several views call useToast() without ever rendering a toast.
// ============================================================================

import { borderRadius, spacing } from '@theme/index'

export type BannerMessage = { kind: 'error' | 'ok'; text: string }

/** Lifecycle of a write the user asked for, shared by every "did it save?" display. */
export type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

export function Banner({ kind, text, onRetry, retryLabel = 'Retry' }: BannerMessage & {
  onRetry?: () => void
  retryLabel?: string
}) {
  const error = kind === 'error'
  return (
    <div role={error ? 'alert' : 'status'} style={{
      whiteSpace: 'pre-line', padding: '10px 14px', borderRadius: borderRadius.md, marginBottom: spacing.md, fontSize: '0.85rem',
      background: error ? '#FEF2F2' : '#F0FDF4', color: error ? '#991B1B' : '#166534',
      border: `1px solid ${error ? '#FECACA' : '#BBF7D0'}`,
      ...(onRetry && { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }),
    }}>
      <span>{text}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} style={{
          background: 'none', border: `1px solid ${error ? '#991B1B' : '#166534'}`, color: 'inherit',
          borderRadius: borderRadius.md, padding: '4px 12px', fontSize: '0.8rem', fontWeight: 600,
          cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0,
        }}>{retryLabel}</button>
      )}
    </div>
  )
}
