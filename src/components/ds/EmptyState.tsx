import { ds } from '@theme/ds'
import { Button } from './Button'
import { useScreenHeadingLevel } from './embedded'

// ds EmptyState (Release B-1): left-aligned, no icon or illustration, one plain
// sentence and exactly one next step (DS-07, D-04, D-06). A new file beside the
// live EmptyState, which is not edited. A screen renders this when a list has
// zero rows (DataTable itself renders nothing for zero rows).

interface EmptyStateProps {
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
  actionVariant?: 'primary' | 'secondary'
  /** The action changes data: it is greyed inside a read-only scope (DS-09). */
  actionWrite?: boolean
  /** h2 by default; use 3 when the page already has an h2 above. Inside an embedded scope it draws two levels lower. */
  headingLevel?: 2 | 3
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  actionVariant = 'primary',
  actionWrite = false,
  headingLevel = 2,
}: EmptyStateProps) {
  const Heading = `h${useScreenHeadingLevel(headingLevel)}` as 'h2' | 'h3' | 'h4' | 'h5'
  return (
    <section style={{ padding: `${ds.spacing['2xl']} 0` }}>
      <Heading
        style={{
          margin: `0 0 ${ds.spacing.sm}`,
          fontFamily: ds.fontFamily.ui,
          fontSize: ds.fontSize.heading,
          fontWeight: ds.fontWeight.strong,
          lineHeight: ds.lineHeight.tight,
          color: ds.colors.text,
        }}
      >
        {title}
      </Heading>
      <p
        style={{
          margin: `0 0 ${ds.spacing.md}`,
          maxWidth: '560px',
          fontFamily: ds.fontFamily.ui,
          fontSize: ds.fontSize.body,
          lineHeight: ds.lineHeight.body,
          color: ds.colors.textMuted,
        }}
      >
        {description}
      </p>
      {actionLabel && (
        <Button variant={actionVariant} write={actionWrite} onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </section>
  )
}
