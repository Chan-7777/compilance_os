// ============================================================================
// One titled section of the EU document drafting tab, on the design system:
// a named region with an h2, an optional badge and one description paragraph.
// ============================================================================

import { useId, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { ScreenHeading } from '@/components/ds/embedded'
import { useMobile } from '@/hooks/useMobile'

export function EUSection({
  title,
  badge,
  description,
  children,
}: {
  title: string
  badge?: ReactNode
  description?: string
  children?: ReactNode
}) {
  const titleId = useId()
  const phone = useMobile(641)
  return (
    <section
      aria-labelledby={titleId}
      style={{
        background: ds.colors.surface,
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
        padding: phone ? ds.spacing.md : ds.spacing.lg,
        marginBottom: ds.spacing.lg,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm, flexWrap: 'wrap', marginBottom: ds.spacing.xs }}>
        <ScreenHeading level={2}
          id={titleId}
          style={{ margin: 0, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}
        >
          {title}
        </ScreenHeading>
        {badge}
      </div>
      {description ? (
        <p
          style={{
            margin: `0 0 ${ds.spacing.md}`,
            fontSize: ds.fontSize.body,
            lineHeight: ds.lineHeight.body,
            color: ds.colors.textMuted,
          }}
        >
          {description}
        </p>
      ) : null}
      {children}
    </section>
  )
}
