import type { ReactNode } from 'react'
import { ds } from '@theme/ds'
import { useEmbedded, useNoPageFrame } from './embedded'

// ds PageHeader (Release B-1): the one h1 of a page, an optional status badge,
// a one-line description and the page's one action (DS-05, DS-06). A new file
// beside the live PageHeader, which is not edited. The title is never
// truncated: it wraps (overflow-wrap anywhere), UI-SPEC E10. Under 640px
// ds.css puts the action full width under the description.

export interface PageHeaderProps {
  title: string
  subtitle?: string
  action?: ReactNode
  badge?: ReactNode
}

export function PageHeader({ title, subtitle, action, badge }: PageHeaderProps) {
  // Inside a tool panel the page already has its one h1 and the panel its title.
  const embedded = useEmbedded()
  const noFrame = useNoPageFrame()
  if (embedded || noFrame) return null
  return (
    <header
      className="ds-page-header"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: ds.spacing.md,
        paddingBottom: ds.spacing.lg,
        borderBottom: `1px solid ${ds.colors.divider}`,
        marginBottom: ds.spacing.lg,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: ds.spacing.sm }}>
          <h1
            style={{
              margin: 0,
              fontFamily: ds.fontFamily.ui,
              fontSize: ds.fontSize.display,
              fontWeight: ds.fontWeight.strong,
              lineHeight: ds.lineHeight.tight,
              color: ds.colors.text,
              overflowWrap: 'anywhere',
            }}
          >
            {title}
          </h1>
          {badge}
        </div>
        {subtitle && (
          <p
            style={{
              margin: `${ds.spacing.xs} 0 0`,
              fontFamily: ds.fontFamily.ui,
              fontSize: ds.fontSize.body,
              lineHeight: ds.lineHeight.body,
              color: ds.colors.textMuted,
            }}
          >
            {subtitle}
          </p>
        )}
      </div>
      {action && (
        <div className="ds-page-header__action" style={{ flexShrink: 0 }}>
          {action}
        </div>
      )}
    </header>
  )
}
