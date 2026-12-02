// ============================================================================
// Figure (Phase 4, plan 04-04, SHIP-03)
//
// One money figure in four honest states, never a fake zero:
//   loading        the en dash (PENDING), no digit;
//   failed         "Couldn't load." and, when a retry is given, Retry loading;
//   ready, missing "No data yet";
//   ready, number  Money, in the currency it was recorded in (never converted).
// Zero-token: neutral text colours only.
// ============================================================================

import { ds } from '@theme/ds'
import { Button } from '@/components/ds/Button'
import { Money, Num } from '@/components/ds/Num'
import { PENDING } from '@/lib/glyphs'
import type { Loadable } from './loadable'

export const FIGURE_FAILED = "Couldn't load."
export const FIGURE_NO_DATA = 'No data yet'
export const FIGURE_RETRY = 'Retry loading'

interface FigureProps {
  value: Loadable<number | null>
  /** The currency the amount was recorded in. */
  currency: string | null
  onRetry?: () => void
}

export function Figure({ value, currency, onRetry }: FigureProps) {
  if (value.state === 'loading') return <Num>{PENDING}</Num>

  if (value.state === 'failed') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: ds.spacing.sm }}>
        <span style={{ color: ds.colors.text }}>{FIGURE_FAILED}</span>
        {onRetry && (
          <Button variant="ghost" size="sm" onClick={onRetry}>
            {FIGURE_RETRY}
          </Button>
        )}
      </span>
    )
  }

  const amount = value.data
  if (amount === null || !Number.isFinite(amount)) {
    return <span style={{ color: ds.colors.textMuted }}>{FIGURE_NO_DATA}</span>
  }
  return <Money amount={amount} currency={currency} />
}
