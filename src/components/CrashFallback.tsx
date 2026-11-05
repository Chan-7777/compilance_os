import { TriangleAlert } from 'lucide-react'
import { ds } from '@theme/ds'
import { Button } from './ds/Button'
import { DsIcon } from './ds/icons'

// Shown by the Sentry error boundaries in main.tsx when the app crashes or a
// ?demo chunk fails to load (review WR-11). A line icon and the ds primary
// button; colours and sizes come from the ds tokens only (D-01, D-17).

export function CrashFallback({ onReload }: { onReload: () => void }) {
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: ds.spacing.sm,
        padding: ds.spacing.lg,
        maxWidth: '480px',
        margin: '0 auto',
        fontFamily: ds.fontFamily.ui,
        color: ds.colors.text,
      }}
    >
      <span style={{ color: ds.colors.status.needs.mark, display: 'inline-flex' }}>
        <DsIcon icon={TriangleAlert} size={20} />
      </span>
      <div style={{ fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong }}>
        Something went wrong
      </div>
      <div style={{ fontSize: ds.fontSize.body, color: ds.colors.textMuted }}>
        Our team has been notified. Please refresh to continue.
      </div>
      <Button variant="primary" onClick={onReload}>
        Refresh page
      </Button>
    </div>
  )
}
