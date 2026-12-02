// ============================================================================
// Pipeline strip (Phase 4, plan 04-03, SHIP-01)
//
// Seven stages, each a glyph and a word taken from the recorded facts. While a
// source loads every word is the en dash and the buttons are disabled, so no
// tick shows before the facts do. Zero-token: no teal, no amber for stage state.
// ============================================================================

import { CircleAlert, CircleCheck, CircleDashed, CircleDot, Circle, type LucideIcon } from 'lucide-react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { DsIcon } from '@/components/ds/icons'
import { useMobile } from '@/hooks/useMobile'
import { PENDING } from '@/lib/glyphs'
import { STAGE_ORDER, STAGE_STRIP_LABEL, STAGE_WORD, type StageKey, type StageResult, type StageState } from './stage-status'

export const PIPELINE_LABEL = 'Shipment pipeline'
export const INCOMPLETE_TEXT = 'Some records did not load, so stage status may be incomplete.'

const GLYPH: Record<StageState, LucideIcon> = {
  done: CircleCheck, in_progress: CircleDot, blocked: CircleAlert,
  not_started: Circle, no_data: CircleDashed, unknown: CircleDashed,
}

function toneFor(state: StageState): string {
  if (state === 'done') return ds.colors.status.done.text
  if (state === 'blocked') return ds.colors.status.breach.text
  if (state === 'in_progress') return ds.colors.text
  return ds.colors.textMuted
}

export interface PipelineStripProps {
  result: StageResult
  onSelect: (key: StageKey) => void
  onRetry: () => void
}

export function PipelineStrip({ result, onSelect, onRetry }: PipelineStripProps) {
  const phone = useMobile(641)
  return (
    <div style={{ marginBottom: ds.spacing.md }}>
      {result.incomplete && !result.loading && (
        <div style={{ marginBottom: ds.spacing.sm }}>
          <Banner kind="warn" text={INCOMPLETE_TEXT} onRetry={onRetry} retryLabel="Retry loading" />
        </div>
      )}
      <nav aria-label={PIPELINE_LABEL}>
        <ol
          style={{
            listStyle: 'none', margin: 0, padding: 0,
            display: 'grid',
            gridTemplateColumns: phone ? 'repeat(4, minmax(0, 1fr))' : 'repeat(7, minmax(112px, 1fr))',
            background: ds.colors.surface,
            border: `1px solid ${ds.colors.divider}`,
            borderRadius: ds.radius.base,
            overflow: 'hidden',
          }}
        >
          {STAGE_ORDER.map((key, i) => {
            const state = result.stages[key]
            const shown = result.loading || state === 'unknown'
            const word = shown ? PENDING : STAGE_WORD[state]
            const current = !result.loading && result.current === key
            return (
              <li
                key={key}
                style={{
                  borderLeft: i === 0 || (phone && i === 4) ? 'none' : `1px solid ${ds.colors.divider}`,
                  borderTop: phone && i >= 4 ? `1px solid ${ds.colors.divider}` : 'none',
                }}
              >
                <button
                  type="button"
                  disabled={result.loading}
                  aria-current={current ? 'step' : undefined}
                  onClick={() => onSelect(key)}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: ds.spacing.xs,
                    width: '100%', minHeight: ds.layout.tap,
                    padding: `${ds.spacing.sm} ${ds.spacing.md}`,
                    background: 'transparent', border: 'none',
                    borderTop: `2px solid ${current ? ds.colors.selected : 'transparent'}`,
                    color: toneFor(shown ? 'unknown' : state),
                    fontFamily: ds.fontFamily.ui, textAlign: 'left',
                    cursor: result.loading ? 'default' : 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.xs }}>
                    <DsIcon icon={GLYPH[shown ? 'unknown' : state]} />
                    <span style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>
                      {STAGE_STRIP_LABEL[key]}
                    </span>
                  </span>
                  <span style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.regular }}>{word}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>
    </div>
  )
}
