import type { ViewType } from '@/types'
import { PageShell } from '@/components/ds/PageShell'
import { PageHeader } from '@/components/ds/PageHeader'
import { LockedCard } from '@/components/ds/plan'
import { ds } from '@theme/ds'
import { PAGE_TITLES } from '@/components/page-titles'
import { FEATURE_ACCESS } from '@/lib/feature-access'

export const UNLOCK_LINE = 'Opens for good after your first credit purchase'

/** The unlock rule, shown on every locked recovery card. */
export function UnlockLine() {
  return (
    <p style={{ margin: `0 0 ${ds.spacing.md}`, fontSize: ds.fontSize.body, color: ds.colors.text }}>
      {UNLOCK_LINE}
    </p>
  )
}

/**
 * What a locked recovery screen shows at its own URL (D-09, D-18): the screen's title and a locked
 * card with the map's one-sentence description, the unlock rule, and Buy credits.
 */
export function LockedScreen({ view, onUpgrade }: { view: ViewType; onUpgrade: () => void }) {
  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES[view]} />
      <LockedCard
        title="Opens after your first purchase"
        description={FEATURE_ACCESS[view].description}
        planLine={<UnlockLine />}
        buttonLabel="Buy credits"
        onUpgrade={onUpgrade}
      />
    </PageShell>
  )
}
