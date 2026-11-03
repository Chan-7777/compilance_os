import type { ReactNode } from 'react'
import { ds } from '@theme/ds'

// Small layout pieces shared by the preview sections. Nothing here is a design
// system component: they only place the real components on the preview page.

export function PreviewSection({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  const headingId = `${id}-heading`
  return (
    <section id={id} aria-labelledby={headingId} style={{ marginTop: ds.spacing.xl, scrollMarginTop: ds.spacing.md }}>
      <h2
        id={headingId}
        style={{
          margin: 0,
          paddingBottom: ds.spacing.sm,
          borderBottom: `1px solid ${ds.colors.divider}`,
          fontSize: ds.fontSize.heading,
          fontWeight: ds.fontWeight.strong,
          lineHeight: ds.lineHeight.tight,
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  )
}

/** A small label above a group of examples (12px, 600, muted). */
export function Sub({ children }: { children: ReactNode }) {
  return (
    <h3
      style={{
        margin: `${ds.spacing.lg} 0 ${ds.spacing.sm}`,
        fontSize: ds.fontSize.caption,
        fontWeight: ds.fontWeight.strong,
        color: ds.colors.textMuted,
      }}
    >
      {children}
    </h3>
  )
}

export function Caption({ children }: { children: ReactNode }) {
  return (
    <p style={{ margin: `${ds.spacing.xs} 0 0`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
      {children}
    </p>
  )
}
