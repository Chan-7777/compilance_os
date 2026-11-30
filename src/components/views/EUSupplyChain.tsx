// ============================================================================
// The supply chain due diligence tab: EUDR, CSDDD and forced labour, stacked.
// Each section owns its own state.
// ============================================================================

import { CSDDDSection } from './CSDDDSection'
import { EUDRSection } from './EUDRSection'
import { ForcedLabourSection } from './ForcedLabourSection'

export function EUSupplyChain({ selectedProduct }: { selectedProduct: string }) {
  return (
    <div>
      <EUDRSection selectedProduct={selectedProduct} />
      <CSDDDSection />
      <ForcedLabourSection />
    </div>
  )
}
