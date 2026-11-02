import type { CSSProperties } from 'react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'

// ds Skeleton and StateLoading (Release B-1): the one Loading look (DS-07).
// Grey bars in the shape of the content, no visible words. The container is
// aria-busy and carries visually hidden "Loading" text for screen readers.
// The pulse animation and its reduced-motion rule live in ds.css (.ds-skeleton).

const BAR: CSSProperties = {
  backgroundColor: ds.colors.skeleton,
  borderRadius: ds.radius.base,
}

interface SkeletonProps {
  variant?: 'rows' | 'cards'
  rows?: number
}

export function Skeleton({ variant = 'rows', rows = 5 }: SkeletonProps) {
  const items = Array.from({ length: rows }, (_, i) => i)
  return (
    <div aria-busy="true" data-variant={variant}>
      <span className="ds-visually-hidden">Loading</span>
      {variant === 'rows' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
          {items.map((i) => (
            <div key={i} className="ds-skeleton" aria-hidden="true" style={{ ...BAR, height: '40px' }} />
          ))}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
          {items.map((i) => (
            <div
              key={i}
              data-part="card"
              aria-hidden="true"
              style={{
                border: `1px solid ${ds.colors.divider}`,
                borderRadius: ds.radius.base,
                padding: ds.spacing.md,
                display: 'flex',
                flexDirection: 'column',
                gap: ds.spacing.sm,
                backgroundColor: ds.colors.surface,
              }}
            >
              <div className="ds-skeleton" style={{ ...BAR, height: '12px', width: '40%' }} />
              <div className="ds-skeleton" style={{ ...BAR, height: '12px', width: '90%' }} />
              <div className="ds-skeleton" style={{ ...BAR, height: '12px', width: '70%' }} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Table-row bars on desktop, card outlines at 640px and below (same edge as ds.css). */
export function StateLoading({ rows = 5 }: { rows?: number }) {
  const phone = useMobile(641)
  return <Skeleton variant={phone ? 'cards' : 'rows'} rows={rows} />
}
