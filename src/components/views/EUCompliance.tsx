// ============================================================================
// EU Compliance: commercial document drafting and supply chain due diligence.
// Only relevant when EU is a selected target market.
// ============================================================================

import { CountryChip } from '@/components/ds/Chip'
import { EmptyState } from '@/components/ds/EmptyState'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { PAGE_TITLES } from '@/components/page-titles'
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/Tabs'
import { ShipmentToolShell } from '@/components/tools/ShipmentToolShell'
import { ToolPage } from '@/components/tools/ToolPage'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { isOpenShipment } from '@/lib/shipment-tool-input'
import type { EuDraftPrefill } from './EUCompliance.helpers'
import { EUDocumentDrafting } from './EUDocumentDrafting'
import { EUSupplyChain } from './EUSupplyChain'
import type { CompanyProfile, CountryCode, Shipment } from '@/types'

export interface EUComplianceProps {
  companyProfile: CompanyProfile
  selectedProduct: string
  selectedCountries: CountryCode[]
  shipments: Shipment[]
  /** Standalone page: the picked shipment's facts and chosen invoice, filling both forms. */
  prefill?: EuDraftPrefill
}

export const EU_SUBTITLE = 'EU supply chain compliance tools and commercial document drafting for Indian exporters'

export function EUCompliance({
  companyProfile,
  selectedProduct,
  selectedCountries,
  shipments,
  prefill,
}: EUComplianceProps) {
  const isEUSelected = selectedCountries.includes('EU')

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES['eu-compliance']} subtitle={EU_SUBTITLE} badge={<CountryChip code="EU" />} />
      {!isEUSelected ? (
        <EmptyState
          title="EU is not one of your markets"
          description="Add the European Union as a target market in Settings to unlock EU-specific compliance tools and document drafting."
        />
      ) : (
        <Tabs variant="underline">
          <TabList>
            <Tab>Document drafting</Tab>
            <Tab>Supply chain due diligence</Tab>
          </TabList>
          <TabPanels>
            <TabPanel>
              <EUDocumentDrafting
                companyProfile={companyProfile}
                selectedProduct={selectedProduct}
                shipments={shipments}
                prefill={prefill}
              />
            </TabPanel>
            <TabPanel>
              <EUSupplyChain selectedProduct={selectedProduct} />
            </TabPanel>
          </TabPanels>
        </Tabs>
      )}
    </PageShell>
  )
}

export interface EUComplianceForShipmentProps {
  companyId: string | null
  companyProfile: CompanyProfile
  onGoShipments?: () => void
}

/**
 * The EU page from the sidebar: it lists only open shipments to the EU (with none it says so; it does not
 * read the global markets setting) and fills both forms from the picked shipment and its chosen invoice.
 */
export function EUComplianceForShipment({ companyId, companyProfile, onGoShipments }: EUComplianceForShipmentProps) {
  return (
    <ToolPage title={PAGE_TITLES['eu-compliance']} subtitle={EU_SUBTITLE} badge={<CountryChip code="EU" />}>
    <ShipmentToolShell
      companyId={companyId}
      needs={['amount', 'hs']}
      needsFacts
      filter={(s) => s.country === 'EU' && isOpenShipment(s)}
      noMatchText="No shipment to the EU yet"
      onGoShipments={onGoShipments}
    >
      {(input, ctx) => {
        const amount = input.amount?.state === 'ready' ? input.amount.value : null
        const hs = input.hs?.state === 'ready' ? input.hs.value : null
        if (!amount || !hs) return null
        const doc = ctx.invoices.find((d) => d.invoice.id === amount.invoiceId)
        const productLabel = PRODUCT_CATEGORIES.find((p) => p.id === input.product)?.label ?? input.product
        return (
          <EUCompliance
            key={`${ctx.shipment.id}:${amount.invoiceId}:${hs}`}
            companyProfile={companyProfile}
            selectedProduct={productLabel}
            selectedCountries={[input.destination as CountryCode]}
            shipments={[]}
            prefill={{
              hsCode: hs,
              buyerName: input.buyerName ?? '',
              buyerCountry: input.destination,
              productDescription: productLabel,
              invoiceNumber: amount.invoiceNumber ?? '',
              invoiceDate: doc?.invoice.invoiceDate ?? '',
              shipmentValue: amount.amount,
              currency: amount.currency,
            }}
          />
        )
      }}
    </ShipmentToolShell>
    </ToolPage>
  )
}
