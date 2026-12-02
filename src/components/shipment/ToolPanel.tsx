// ============================================================================
// ToolPanel (Phase 4, plan 04-07, SHIP-02, D-05)
//
// One tool inside a stage: a bordered block with an h3 title, a one-line result
// for this shipment, an optional status Badge and a secondary Open/Close button.
// Controlled (open, onToggle). The body is mounted on first open and kept
// (hidden) after that. A locked tool shows the ds LockedCard in its place.
// Zero-token.
// ============================================================================

import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { ds } from '@theme/ds'
import { Button } from '@/components/ds/Button'
import { DsIcon } from '@/components/ds/icons'
import { LockedCard } from '@/components/ds/plan'

export interface ToolPanelProps {
  /** Machine id, e.g. "landed-cost": the DOM ids derive from it. */
  id: string
  /** Lower-case name used by the buttons: "Open landed cost". */
  name: string
  /** The h3 title, e.g. "Landed cost". */
  title: string
  /** One line: this shipment's result, or what the tool has not done yet. */
  result: ReactNode
  badge?: ReactNode
  open: boolean
  onToggle: () => void
  /** A tool the plan locks shows its LockedCard instead of the body and the Open button. */
  locked?: { description: string; onUpgrade: () => void }
  children?: ReactNode
}

export function ToolPanel({ id, name, title, result, badge, open, onToggle, locked, children }: ToolPanelProps) {
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)

  if (locked) {
    return (
      <div id={`tool-${id}`}>
        <LockedCard title={title} description={locked.description} onUpgrade={locked.onUpgrade} headingLevel={3} />
      </div>
    )
  }

  const bodyId = `tool-${id}-body`
  return (
    <div
      id={`tool-${id}`}
      style={{ border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, background: ds.colors.surface }}
    >
      <div
        style={{
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm, minHeight: ds.layout.tap,
          padding: `${ds.spacing.sm} ${ds.spacing.md}`, background: ds.colors.surfaceMuted,
        }}
      >
        <h3
          id={`tool-${id}-heading`}
          tabIndex={-1}
          style={{
            margin: 0, fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.strong, color: ds.colors.text,
            overflowWrap: 'anywhere', outline: 'none',
          }}
        >
          {title}
        </h3>
        <span style={{ flex: 1, minWidth: 0, color: ds.colors.textMuted, overflowWrap: 'anywhere' }}>{result}</span>
        {badge}
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={open}
          aria-controls={bodyId}
          rightIcon={<DsIcon icon={open ? ChevronUp : ChevronDown} />}
          onClick={onToggle}
        >
          {`${open ? 'Close' : 'Open'} ${name}`}
        </Button>
      </div>
      {opened && (
        <div id={bodyId} hidden={!open} style={{ padding: ds.spacing.md }}>
          {children}
        </div>
      )}
    </div>
  )
}
