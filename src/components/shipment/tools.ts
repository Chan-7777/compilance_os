// ============================================================================
// ShipmentTools (Phase 4, plan 04-07, D-05)
//
// The per-shipment state and actions of the tools that live inside the stages.
// Shipments.tsx owns the state and the handlers and builds this object with
// toolsFor(shipment); the stages only read it and call it. Types only, no logic.
// ============================================================================

import type { GateCheckResult, LandedCostResult } from '@/types'
import type { HSMismatchResult } from '@/lib/api'
import type { LCTemplateForm } from '@/lib/lc-template'
import type { ShipmentFacts } from '@/lib/shipment-facts'

/** The ICEGATE draft as the filing handler stores it (the legacy panel still reads it). */
export type FilingResult = Record<string, unknown> & { status?: string; reference_number?: string | null }

export interface ShipmentTools {
  gate: {
    /** The result of a run in this visit; absent after a reload (the reasons are not stored). */
    result: GateCheckResult | undefined
    loading: boolean
    /** False once the shipment is past Customs: the stored result stands and is not run again. */
    canRun: boolean
    run: () => void
  }
  landedCost: {
    result: LandedCostResult | undefined
    loading: boolean
    failed: boolean
    calculate: () => void
  }
  hsMismatch: {
    result: HSMismatchResult | undefined
    loading: boolean
    failed: boolean
    check: () => void
  }
  filing: {
    result: FilingResult | undefined
    loading: boolean
    failed: boolean
    generate: () => void
  }
  treds: {
    result: Record<string, unknown> | undefined
    loading: boolean
    submit: () => void
  }
  dealPack: { generate: () => void }
  coo: { download: () => void }
  lcTemplate: {
    downloading: boolean
    download: (form: LCTemplateForm) => void
  }
  /** The issued invoice's facts: undefined while not read, null when it has none. */
  facts: ShipmentFacts | null | undefined
}
