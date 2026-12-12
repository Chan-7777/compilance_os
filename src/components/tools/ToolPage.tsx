// ============================================================================
// ToolPage (Phase 8, plan 08-06)
//
// The page frame for a tool that starts from a picked shipment: the page's one h1 and its width,
// drawn here so they stay up while the shipment picker, an empty state or a choice step is showing.
// The tool screen inside keeps its own header code but draws no second frame (NoPageFrame).
// On a shipment page (embedded scope) the frame is already the page's, so this draws nothing extra.
// ============================================================================

import type { ReactNode } from 'react'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { NoPageFrame } from '@/components/ds/embedded'

export function ToolPage({ title, subtitle, badge, children }: {
  title: string
  subtitle?: string
  badge?: ReactNode
  children: ReactNode
}) {
  return (
    <PageShell>
      <PageHeader title={title} subtitle={subtitle} badge={badge} />
      <NoPageFrame>{children}</NoPageFrame>
    </PageShell>
  )
}
