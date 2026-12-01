import type { ViewType } from '@/types'
import { PageShell } from '@/components/ds/PageShell'
import { PageHeader } from '@/components/ds/PageHeader'
import { LockedCard } from '@/components/ds/plan'
import { PAGE_TITLES } from '@/components/page-titles'
import { FEATURE_ACCESS } from '@/lib/feature-access'

/**
 * What a locked screen shows at its own URL (D-09): the screen's title and a locked card with
 * the map's one-sentence description. The plan line stays empty until Phase 7 fills it.
 */
export function LockedScreen({ view, onUpgrade }: { view: ViewType; onUpgrade: () => void }) {
  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES[view]} />
      <LockedCard title="Not in your plan" description={FEATURE_ACCESS[view].description} onUpgrade={onUpgrade} />
    </PageShell>
  )
}
