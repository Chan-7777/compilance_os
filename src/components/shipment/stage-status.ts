// ============================================================================
// Stage status from recorded facts (Phase 4, plan 04-03, SHIP-01, D-09)
//
// Pure: no React, no database. A stage is Done only from a recorded fact.
// Customs ticks on the LEO date and Shipped on the EGM date (Phase 9, D-01, D-03).
// Closure ticks on a recorded EDPMS closure (D-05): marked off, never "buyer paid".
// ============================================================================

import type { InvoiceStatus } from '@/lib/invoice-documents'
import type { BRCStatus } from '@/components/ds/brc-view-model'
import type { Shipment } from '@/types'
import { isBeforeCustoms } from '@/lib/shipment-stage'
import type { Loadable } from './loadable'

export type StageKey = 'order' | 'checks' | 'docs' | 'customs' | 'shipped' | 'realisation' | 'closure'
export type StageState = 'done' | 'in_progress' | 'blocked' | 'not_started' | 'no_data' | 'unknown'

export const STAGE_ORDER: readonly StageKey[] = ['order', 'checks', 'docs', 'customs', 'shipped', 'realisation', 'closure']

export const STAGE_STRIP_LABEL: Record<StageKey, string> = {
  order: 'Order', checks: 'Checks', docs: 'Docs', customs: 'Customs',
  shipped: 'Shipped', realisation: 'Realisation', closure: 'Closure',
}

export const STAGE_TITLE: Record<StageKey, string> = {
  order: 'Order', checks: 'Checks', docs: 'Documents', customs: 'Customs',
  shipped: 'Shipped', realisation: 'Realisation', closure: 'Closure',
}

export const STAGE_WORD: Record<'done' | 'in_progress' | 'blocked' | 'not_started' | 'no_data', string> = {
  done: 'Done', in_progress: 'In progress', blocked: 'Blocked', not_started: 'Not started', no_data: 'No data yet',
}

export interface StageFacts {
  shipment: Pick<Shipment, 'gateStatus' | 'shippingBillNo' | 'status' | 'leoDate' | 'egmDate' | 'edpmsClosedOn'>
  invoices: Loadable<ReadonlyArray<{ status: InvoiceStatus }>>
  brc: Loadable<ReadonlyArray<{ status: BRCStatus }>>
}

export interface StageResult {
  stages: Record<StageKey, StageState>
  current: StageKey | null
  loading: boolean
  incomplete: boolean
  checksSkippedAtCustoms: boolean
}

export function stageStatusFor(facts: StageFacts): StageResult {
  const { shipment, invoices, brc } = facts
  const loading = invoices.state === 'loading' || brc.state === 'loading'
  const incomplete = invoices.state === 'failed' || brc.state === 'failed'
  const pastCustoms = !isBeforeCustoms(shipment)
  const gate = shipment.gateStatus
  const billed = !!shipment.shippingBillNo && shipment.shippingBillNo.trim() !== ''

  // Facts per stage. 'unknown' = the source is loading or failed: never a tick.
  const stages: Record<StageKey, StageState> = {
    order: 'done',
    checks: gate === 'approved' ? 'done' : gate === 'blocked' ? 'blocked' : 'not_started',
    docs:
      invoices.state !== 'ready' ? 'unknown'
        : invoices.data.some((i) => i.status === 'draft' || i.status === 'issued') ? 'done' : 'not_started',
    customs: shipment.leoDate ? 'done' : billed ? 'in_progress' : 'not_started',
    shipped: shipment.egmDate ? 'done' : 'not_started',
    realisation:
      brc.state !== 'ready' ? 'unknown'
        : brc.data.some((r) => r.status === 'realized') ? 'done' : 'not_started',
    closure: shipment.edpmsClosedOn ? 'done' : 'not_started',
  }

  const checksSkippedAtCustoms = pastCustoms && gate !== 'approved' && gate !== 'blocked'

  // Current: first stage that is not done, no data, unknown, or the past-Customs Checks.
  let current: StageKey | null = null
  if (!loading) {
    for (const key of STAGE_ORDER) {
      const s = stages[key]
      if (s === 'done' || s === 'no_data' || s === 'unknown') continue
      if (key === 'checks' && pastCustoms) continue
      current = key
      break
    }
  }
  if (current) stages[current] = current === 'checks' && gate === 'blocked' ? 'blocked' : 'in_progress'

  return { stages, current, loading, incomplete, checksSkippedAtCustoms }
}
