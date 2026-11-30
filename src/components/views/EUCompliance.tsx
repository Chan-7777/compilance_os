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
import { EUDocumentDrafting } from './EUDocumentDrafting'
import { EUSupplyChain } from './EUSupplyChain'
import type { CompanyProfile, CountryCode, Shipment } from '@/types'

export interface EUComplianceProps {
  companyProfile: CompanyProfile
  selectedProduct: string
  selectedCountries: CountryCode[]
  shipments: Shipment[]
}

const SUBTITLE = 'EU supply chain compliance tools and commercial document drafting for Indian exporters'

export function EUCompliance({
  companyProfile,
  selectedProduct,
  selectedCountries,
  shipments,
}: EUComplianceProps) {
  const isEUSelected = selectedCountries.includes('EU')

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES['eu-compliance']} subtitle={SUBTITLE} badge={<CountryChip code="EU" />} />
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
