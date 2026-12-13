// ============================================================================
// ShipmentStages (Phase 4, plan 04-07, SHIP-02, D-04)
//
// The seven stages stacked in strip order. The current stage is open and every
// other one is collapsed to a one-line summary. The user's own toggles last for
// the visit (they live in the parent and always win). When the current stage
// moves, the new one opens by itself only if the user toggled neither it nor
// the old current stage. Zero-token.
// ============================================================================

import { useState, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { ChecksStage } from './ChecksStage'
import { CustomsStage } from './CustomsStage'
import { DocumentsStage } from './DocumentsStage'
import { OrderStage } from './OrderStage'
import { RealisationStage } from './RealisationStage'
import { ShippedStage } from './ShippedStage'
import type { StageEntry } from './stage-fields'
import { StageSection } from './StageSection'
import type { RecordKind } from './records'
import { STAGE_ORDER, STAGE_TITLE, type StageKey, type StageResult } from './stage-status'
import { stageSummary } from './stage-summary'
import type { ShipmentTools } from './tools'
import type { ShipmentRecords } from './useShipmentRecords'
import { Button } from '@/components/ds/Button'
import type { CompanyProfile, Shipment, ViewType } from '@/types'

/** What the user opened or closed by hand this visit. A missing key means "not touched". */
export interface StageDisclosure {
  stages: Partial<Record<StageKey, boolean>>
  tools: Partial<Record<string, boolean>>
}

export interface ShipmentStagesProps {
  /** Typing LEO and EGM: absent where the page is shown without it. */
  entry?: StageEntry
  result: StageResult
  shipment: Shipment
  companyProfile: CompanyProfile
  records: ShipmentRecords
  /** The tool state and actions; undefined where the page is shown without them. */
  tools?: ShipmentTools
  disclosure: StageDisclosure
  onToggleStage: (key: StageKey, open: boolean) => void
  onToggleTool: (id: string, open: boolean) => void
  /** Reloads one record source after a failed read. */
  onRetry?: (kind: RecordKind) => void
  /** Scrolls to a row of Records for this shipment (its Link action). */
  onJumpToRecord?: (kind: 'invoices') => void
  /** Opens another screen: the next-step actions of Documents, Customs and Realisation (Q8). */
  onNavigate?: (view: ViewType, shipmentId?: string) => void
}

export interface StageActionSpec {
  label: string
  view: ViewType
}

/**
 * The next action of a stage (Q8). Checks has none here: its Run compliance check lives in the
 * gate tool, which marks itself primary while Checks is current. Order, Shipped and Closure have none.
 * The record is then linked from the shipment page; opening these screens with this shipment
 * already picked is Phase 8.
 */
// A small pure lookup the stage tests read; kept with the page that renders it.
// eslint-disable-next-line react-refresh/only-export-components
export function stageAction(key: StageKey): StageActionSpec | null {
  switch (key) {
    case 'docs': return { label: 'Create invoice', view: 'invoices' }
    case 'customs': return { label: 'Import shipping bill', view: 'rodtep' }
    case 'realisation': return { label: 'Add BRC record', view: 'brc-firc' }
    default: return null
  }
}

const NO_DATA_CAPTION: Partial<Record<StageKey, string>> = {
  closure: 'ComplianceOS does not record EDPMS closure for this shipment yet.',
}

function Note({ children }: { children: ReactNode }) {
  return <p style={{ margin: 0, color: ds.colors.text }}>{children}</p>
}

function NoDataBody({ caption }: { caption: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
      <Note>No data yet.</Note>
      <span style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{caption}</span>
    </div>
  )
}

export function ShipmentStages({
  result, shipment, companyProfile, records, tools, disclosure, onToggleStage, onToggleTool, onRetry, onJumpToRecord, onNavigate, entry,
}: ShipmentStagesProps) {
  // The stage that was current before the present one, so a toggle on it is remembered.
  const [track, setTrack] = useState<{ current: StageKey | null; previous: StageKey | null }>({
    current: result.current, previous: null,
  })
  if (result.current !== null && result.current !== track.current) {
    setTrack({ current: result.current, previous: track.current })
  }

  const stageOpen = (key: StageKey): boolean => {
    const touched = disclosure.stages[key]
    if (touched !== undefined) return touched
    if (key !== result.current) return false
    return !(track.previous && disclosure.stages[track.previous] !== undefined)
  }
  // The gate is the page's main tool: open while Checks is the current stage.
  const toolOpen = (id: string): boolean => disclosure.tools[id] ?? (id === 'gate' && result.current === 'checks')

  const summaryOf = (key: StageKey) =>
    stageSummary(key, { result, shipment, companyProfile, records, gateResult: tools?.gate.result })

  const retry = (kind: RecordKind) => (onRetry ?? records.reload)(kind)

  const stageBody = (key: StageKey): ReactNode => {
    const caption = NO_DATA_CAPTION[key]
    if (caption) return <NoDataBody caption={caption} />
    if (key === 'checks') {
      return (
        <ChecksStage
          shipment={shipment} companyProfile={companyProfile} tools={tools} current={result.current === 'checks'}
          toolOpen={toolOpen} onToggleTool={onToggleTool}
        />
      )
    }
    if (key === 'order') {
      return (
        <OrderStage
          shipment={shipment} companyProfile={companyProfile} tools={tools}
          toolOpen={toolOpen} onToggleTool={onToggleTool}
        />
      )
    }
    if (key === 'docs') {
      return (
        <DocumentsStage
          shipment={shipment} companyProfile={companyProfile} records={records} tools={tools}
          toolOpen={toolOpen} onToggleTool={onToggleTool}
          onRetry={retry} onJumpToRecord={(kind) => onJumpToRecord?.(kind)}
        />
      )
    }
    if (key === 'customs') {
      return (
        <CustomsStage
          shipment={shipment} records={records} tools={tools}
          toolOpen={toolOpen} onToggleTool={onToggleTool} onRetry={retry} {...entry}
        />
      )
    }
    if (key === 'shipped') return <ShippedStage shipment={shipment} {...entry} />
    return (
      <RealisationStage
        shipment={shipment} records={records} tools={tools}
        toolOpen={toolOpen} onToggleTool={onToggleTool} onRetry={retry}
      />
    )
  }

  // The stage's next action sits at the top of its body: the page's one primary while the stage is
  // current, a secondary button otherwise.
  const bodyOf = (key: StageKey): ReactNode => {
    const action = stageAction(key)
    const body = stageBody(key)
    if (!action) return body
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
        <div>
          <Button variant={result.current === key ? 'primary' : 'secondary'} onClick={() => (action.view === 'invoices' ? onNavigate?.(action.view, shipment.id) : onNavigate?.(action.view))}>
            {action.label}
          </Button>
        </div>
        {body}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      {STAGE_ORDER.map((key) => {
        const open = stageOpen(key)
        return (
          <StageSection
            key={key}
            stageKey={key}
            title={STAGE_TITLE[key]}
            state={result.loading ? 'loading' : result.stages[key]}
            summary={summaryOf(key)}
            open={open}
            onToggle={() => onToggleStage(key, !open)}
          >
            {bodyOf(key)}
          </StageSection>
        )
      })}
    </div>
  )
}
