import { PageShell } from './ds/PageShell'
import { PageHeader } from './ds/PageHeader'
import { EmptyState } from './ds/EmptyState'
import { NOT_FOUND_TITLE } from './page-titles'

// A path that is no screen (D-03). One h1, one way home. Built from ds parts only.
export function NotFound({ onHome }: { onHome: () => void }) {
  return (
    <PageShell>
      <PageHeader title={NOT_FOUND_TITLE} />
      <EmptyState
        title="We could not find that page"
        description="The link may be old or mistyped. Nothing was lost."
        actionLabel="Go to Dashboard"
        onAction={onHome}
      />
    </PageShell>
  )
}
