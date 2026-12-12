// ============================================================================
// Shipment page context (Phase 4, plan 04-10, SHIP-02, D-05)
//
// What the page needs from App to draw the embedded tools: which screens the
// plan locks (presentation only, Phase 3 D-10), where Upgrade plan goes, and
// App's FTA source line so the FTA panel reads like Trade Deals. The default is
// "nothing locked, no source override", so a tool panel outside the page (tests,
// stories) draws as before. Zero-token: no colour, size or spacing here.
// ============================================================================

import { createContext, useContext } from 'react'
import type { FTASourceMeta } from '@/data/fta'
import type { ViewType } from '@/types'

export interface ShipmentPageContextValue {
  lockedViews: ReadonlySet<ViewType>
  onUpgrade: () => void
  ftaMeta?: FTASourceMeta
  /** The company the page's shipment belongs to: the embedded tools read the open shipment under it. */
  companyId?: string | null
}

const DEFAULT_CONTEXT: ShipmentPageContextValue = {
  lockedViews: new Set<ViewType>(),
  onUpgrade: () => {},
}

export const ShipmentPageContext = createContext<ShipmentPageContextValue>(DEFAULT_CONTEXT)

export function useShipmentPageContext(): ShipmentPageContextValue {
  return useContext(ShipmentPageContext)
}
