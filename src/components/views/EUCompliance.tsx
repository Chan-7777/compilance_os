// ============================================================================
// EU Compliance View — Document Drafting & Supply Chain Due Diligence
// Only relevant when EU is a selected target market.
// ============================================================================

import { useState } from 'react'
import { CountryChip } from '@/components/ds/Chip'
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/Tabs'
import { colors, spacing, borderRadius } from '@theme/index'
import { EUDocumentDrafting } from './EUDocumentDrafting'
import { EUSupplyChain } from './EUSupplyChain'
import type { CompanyProfile, CountryCode, Shipment } from '@/types'

// ─── Props ───────────────────────────────────────────────────────────────────

export interface EUComplianceProps {
  companyProfile: CompanyProfile
  selectedProduct: string
  selectedCountries: CountryCode[]
  shipments: Shipment[]
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function EUCompliance({
  companyProfile,
  selectedProduct,
  selectedCountries,
  shipments,
}: EUComplianceProps) {
  const [activeTab, setActiveTab] = useState(0)

  // Guard: only relevant for EU market
  const isEUSelected = selectedCountries.includes('EU')

  if (!isEUSelected) {
    return (
      <div style={{ padding: spacing.lg }}>
        <div
          style={{
            padding: spacing.xl,
            backgroundColor: colors.surface,
            border: `1px solid ${colors.border}`,
            borderRadius: borderRadius.lg,
            textAlign: 'center',
            color: colors.textMuted,
          }}
        >
          <div style={{ marginBottom: spacing.sm }}><CountryChip code="EU" /></div>
          <h3 style={{ margin: 0, marginBottom: spacing.xs, color: colors.text, fontSize: '1.125rem', fontWeight: 600 }}>
            EU Compliance
          </h3>
          <p style={{ margin: 0, fontSize: '0.875rem' }}>
            Add the European Union as a target market in Settings to unlock EU-specific compliance
            tools and document drafting.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div style={{ padding: spacing.lg }}>
      {/* Page Header */}
      <div style={{ marginBottom: spacing.xl }}>
        <h2
          style={{
            fontSize: '1.5rem',
            fontWeight: 700,
            margin: 0,
            color: colors.text,
          }}
        >
          <CountryChip code="EU" /> EU Compliance
        </h2>
        <p
          style={{
            color: colors.textMuted,
            margin: `${spacing.xs} 0 0`,
            fontSize: '0.875rem',
          }}
        >
          EU supply chain compliance tools and commercial document drafting for Indian exporters
        </p>
      </div>

      <Tabs index={activeTab} onChange={setActiveTab}>
        <TabList>
          <Tab>Document Drafting</Tab>
          <Tab>Supply Chain Due Diligence</Tab>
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
    </div>
  )
}
