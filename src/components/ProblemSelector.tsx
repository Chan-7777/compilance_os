// ============================================================================
// ProblemSelector — Phase 5 "What's your problem?" first-visit screen
// Shown once per user session after onboarding completes.
// 4 problem tiles that deep-link directly to the right tool.
// Built on the ds Dialog (focus trap, role dialog) and ds Button; flat tiles,
// no status tints (a tile is a link to a tool, not a status).
// ============================================================================

import { TriangleAlert, ClipboardList, TrendingUp, Truck, type LucideIcon } from 'lucide-react'
import { ds } from '@theme/ds'
import { DsIcon } from '@/components/ds/icons'
import { Button } from '@/components/ds/Button'
import { Dialog } from '@/components/ds/Dialog'
import { useMobile } from '@/hooks/useMobile'
import type { ViewType } from '@/types'

interface Problem {
  id: ViewType
  Icon: LucideIcon
  headline: string
  subline: string
}

const PROBLEMS: Problem[] = [
  {
    id: 'risk',
    Icon: TriangleAlert,
    headline: 'My shipment is stuck',
    subline: 'Check compliance risk, missing docs, and port holds for your product & market',
  },
  {
    id: 'checklist',
    Icon: ClipboardList,
    headline: 'My buyer wants documents',
    subline: 'Get a complete document checklist and generate your full doc pack in one click',
  },
  {
    id: 'fta',
    Icon: TrendingUp,
    headline: "I'm losing margin",
    subline: 'Find duty savings via trade deals, calculate landed cost, and claim RoDTEP rebates',
  },
  {
    id: 'shipments',
    Icon: Truck,
    headline: 'I need finance',
    subline: 'Check TReDS eligibility, get ECGC export insurance, and download LC templates',
  },
]

export function ProblemSelector({ onSelect, onSkip }: { onSelect: (view: ViewType) => void; onSkip: () => void }) {
  const isMobile = useMobile()

  return (
    <Dialog
      open
      title="What's your problem today?"
      onClose={onSkip}
      footer={<Button variant="secondary" onClick={onSkip}>Skip — take me to the dashboard</Button>}
    >
      <p style={{ margin: `0 0 ${ds.spacing.md}`, color: ds.colors.textMuted, lineHeight: ds.lineHeight.body }}>
        Jump straight to the right tool — no digging around.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: ds.spacing.md }}>
        {PROBLEMS.map(p => (
          <button
            key={p.id}
            type="button"
            className="ds-tap"
            onClick={() => onSelect(p.id)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: ds.spacing.sm,
              padding: ds.spacing.md,
              border: `1px solid ${ds.colors.divider}`,
              borderRadius: ds.radius.base,
              background: ds.colors.surface,
              color: ds.colors.text,
              cursor: 'pointer',
              textAlign: 'left',
              fontFamily: ds.fontFamily.ui,
              fontSize: ds.fontSize.body,
            }}
          >
            <DsIcon icon={p.Icon} size={20} />
            <span style={{ fontWeight: ds.fontWeight.strong }}>{p.headline}</span>
            <span style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted, lineHeight: ds.lineHeight.body }}>{p.subline}</span>
            <span style={{ fontWeight: ds.fontWeight.strong, color: ds.colors.accent }}>Go →</span>
          </button>
        ))}
      </div>
    </Dialog>
  )
}
