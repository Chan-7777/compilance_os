import type { ReactNode } from 'react'
import { ds } from '@theme/ds'
import { PENDING, NO_VALUE } from '@/lib/glyphs'

// ds StatStrip (Release B-1): one bordered strip of labelled figures that
// replaces stat cards (DS-02, DS-06). Layout (4 columns, 2x2 at 640px and
// under) comes from .ds-stats in ds.css.
//
// Honest numbers (T-02-08): a stat that is still loading shows one en dash
// (PENDING) and an empty sub-line, never 0 or "none overdue". A loaded stat
// with no values shows the em dash. The component never formats, joins or sums
// values; callers pass ready strings, one per currency, in the order to show.
// The value colour never carries status: status goes in the sub-line as an
// icon plus a word (DS-06).

export interface StatItem {
  label: string
  values: string[]
  sub?: ReactNode
  waiting?: boolean
}

interface StatStripProps {
  stats: StatItem[]
  /** Accessible name for the group. */
  label?: string
}

export function StatStrip({ stats, label }: StatStripProps) {
  return (
    <div className="ds-stats" role="group" aria-label={label}>
      {stats.map((stat, index) => {
        const waiting = stat.waiting === true
        const values = waiting ? [PENDING] : stat.values.length > 0 ? stat.values : [NO_VALUE]
        return (
          <div
            key={`${index}-${stat.label}`}
            className="ds-stats__cell"
            aria-busy={waiting ? true : undefined}
          >
            <div
              style={{
                marginBottom: ds.spacing.xs,
                fontFamily: ds.fontFamily.ui,
                fontSize: ds.fontSize.caption,
                fontWeight: ds.fontWeight.strong,
                color: ds.colors.textMuted,
              }}
            >
              {stat.label}
            </div>
            {values.map((value, i) => (
              <div
                key={`${i}-${value}`}
                className="ds-num"
                data-part="value"
                style={{
                  fontFamily: ds.fontFamily.num,
                  fontSize: ds.fontSize.display,
                  fontWeight: ds.fontWeight.strong,
                  lineHeight: ds.lineHeight.tight,
                  color: ds.colors.text,
                }}
              >
                {value}
              </div>
            ))}
            <div
              data-part="sub"
              style={{
                marginTop: ds.spacing.xs,
                minHeight: '1.5em',
                fontFamily: ds.fontFamily.ui,
                fontSize: ds.fontSize.caption,
                fontWeight: ds.fontWeight.regular,
                lineHeight: ds.lineHeight.body,
                color: ds.colors.textMuted,
              }}
            >
              {waiting ? null : stat.sub}
            </div>
          </div>
        )
      })}
    </div>
  )
}
