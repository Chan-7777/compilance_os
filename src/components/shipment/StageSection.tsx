// ============================================================================
// StageSection (Phase 4, plan 04-07, SHIP-02, D-04)
//
// One stage of the shipment page: a section labelled by its h2, which holds one
// real button (title, state Badge with glyph and word, chevron). Controlled by
// its parent (open, onToggle). The body is mounted the first time the section
// opens and kept (hidden) after that, so a half-run tool, a typed field or a
// running request is not lost by collapsing. No height animation; only a 150ms
// colour change. Zero-token.
// ============================================================================

import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, CircleAlert, CircleCheck, CircleDashed, CircleDot, Circle, type LucideIcon } from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { DsIcon } from '@/components/ds/icons'
import type { Tone } from '@/components/ds/status-tone'
import { useMobile } from '@/hooks/useMobile'
import { PENDING } from '@/lib/glyphs'
import { STAGE_WORD, type StageKey, type StageState } from './stage-status'

const GLYPH: Record<StageState, LucideIcon> = {
  done: CircleCheck, in_progress: CircleDot, blocked: CircleAlert,
  not_started: Circle, no_data: CircleDashed, unknown: CircleDashed,
}

function toneFor(state: StageState): Tone {
  if (state === 'done') return 'success'
  if (state === 'blocked') return 'danger'
  return 'neutral'
}

export interface StageSectionProps {
  stageKey: StageKey
  title: string
  /** The state word comes from the recorded facts; 'loading' (or unknown) shows the en dash. */
  state: StageState | 'loading'
  /** One line shown under the header while collapsed; the full text is its title. */
  summary: string
  open: boolean
  onToggle: () => void
  children?: ReactNode
}

export function StageSection({ stageKey, title, state, summary, open, onToggle, children }: StageSectionProps) {
  // Mounted on first open, then kept: the flag only ever goes from false to true.
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)

  const phone = useMobile(641)
  const sectionId = `stage-${stageKey}`
  const headingId = `${sectionId}-heading`
  const bodyId = `${sectionId}-body`
  const unknown = state === 'loading' || state === 'unknown'

  return (
    <section
      id={sectionId}
      aria-labelledby={headingId}
      style={{
        background: ds.colors.surface,
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
        overflow: 'hidden',
      }}
    >
      <h2
        id={headingId}
        tabIndex={-1}
        style={{ margin: 0, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, color: ds.colors.text, outline: 'none' }}
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          style={{
            display: 'flex', alignItems: 'center', gap: ds.spacing.sm, width: '100%', minHeight: ds.layout.tap,
            padding: `${ds.spacing.sm} ${ds.spacing.md}`, background: 'transparent', border: 'none',
            color: 'inherit', font: 'inherit', fontFamily: ds.fontFamily.ui, textAlign: 'left', cursor: 'pointer',
            transition: 'color 150ms, background-color 150ms',
          }}
        >
          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{title}</span>
          <Badge variant={unknown ? 'neutral' : toneFor(state)}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.xs }}>
              <DsIcon icon={GLYPH[unknown ? 'unknown' : state]} />
              {unknown ? PENDING : STAGE_WORD[state as keyof typeof STAGE_WORD]}
            </span>
          </Badge>
          <DsIcon icon={open ? ChevronUp : ChevronDown} />
        </button>
      </h2>
      {!open && (
        <div
          title={summary}
          style={{
            padding: `${ds.spacing.sm} ${ds.spacing.md}`, background: ds.colors.surfaceMuted, color: ds.colors.textMuted,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}
        >
          {summary}
        </div>
      )}
      {opened && (
        <div id={bodyId} hidden={!open} style={{ padding: phone ? ds.spacing.md : ds.spacing.lg }}>
          {children}
        </div>
      )}
    </section>
  )
}
