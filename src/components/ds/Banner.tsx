import type { CSSProperties } from 'react'
import { CircleAlert, CircleCheck, Info, RotateCw, TriangleAlert, type LucideIcon } from 'lucide-react'
import { ds } from '@theme/ds'
import { Button } from './Button'
import { DsIcon } from './icons'

// ds Banner (Release B-1): the shared inline message with four kinds and an
// optional Retry (DS-07). It prints only the text its caller passes; callers
// pass fixed neutral wording and never a server or provider error string.
// The live Banner is not edited; BannerMessage and SaveState keep the live names.

export type BannerKind = 'error' | 'ok' | 'warn' | 'info'

export type BannerMessage = { kind: BannerKind; text: string }

/** Lifecycle of a write the user asked for, shared by every "did it save?" display. */
export type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

interface Look {
  icon: LucideIcon
  bg: string
  text: string
  border: string
  role: 'alert' | 'status'
}

const LOOK: Record<BannerKind, Look> = {
  error: { icon: CircleAlert, bg: ds.colors.status.breach.banner, text: ds.colors.status.breach.text, border: ds.colors.status.breach.border, role: 'alert' },
  ok: { icon: CircleCheck, bg: ds.colors.status.done.banner, text: ds.colors.status.done.text, border: ds.colors.status.done.border, role: 'status' },
  // warn marks something the user should do, not a failure, so it is a status.
  warn: { icon: TriangleAlert, bg: ds.colors.status.needs.banner, text: ds.colors.status.needs.text, border: ds.colors.status.needs.border, role: 'status' },
  info: { icon: Info, bg: ds.colors.status.info.bg, text: ds.colors.status.info.text, border: ds.colors.status.info.border, role: 'status' },
}

export function Banner({ kind, text, onRetry, retryLabel = 'Retry' }: BannerMessage & {
  onRetry?: () => void
  retryLabel?: string
}) {
  const look = LOOK[kind]
  const style: CSSProperties = {
    display: 'flex',
    alignItems: 'flex-start',
    gap: ds.spacing.sm,
    padding: ds.spacing.md,
    marginBottom: ds.spacing.md,
    borderRadius: ds.radius.base,
    fontSize: ds.fontSize.body,
    lineHeight: ds.lineHeight.body,
    backgroundColor: look.bg,
    color: look.text,
    border: `1px solid ${look.border}`,
  }
  return (
    <div role={look.role} style={style}>
      {/* One line high and top-aligned, so the icon sits on the first text line. */}
      <span style={{ display: 'inline-flex', alignItems: 'center', height: '1.5em', flexShrink: 0, alignSelf: 'flex-start' }}>
        <DsIcon icon={look.icon} size={16} />
      </span>
      <span style={{ flex: 1, whiteSpace: 'pre-line' }}>{text}</span>
      {onRetry && (
        <Button variant="secondary" size="sm" leftIcon={<DsIcon icon={RotateCw} size={16} />} onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  )
}
