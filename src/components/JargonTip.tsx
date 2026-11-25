// ============================================================================
// JargonTip — Inline acronym/jargon tooltip
// Usage: <JargonTip term="CBAM" definition="A fee the EU charges on imports based on carbon emissions" />
// ============================================================================

import { useId, useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { ds } from '@theme/ds'
import { DsIcon } from '@/components/ds/icons'

interface JargonTipProps {
  term: string
  definition: string
  children?: React.ReactNode
}

export function JargonTip({ term, definition, children }: JargonTipProps) {
  const [visible, setVisible] = useState(false)
  const tipId = useId()

  return (
    <span
      className="jargon-tip"
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: ds.spacing.xs }}
    >
      <span
        className="jargon-tip__trigger"
        onMouseEnter={() => setVisible(true)}
        onMouseLeave={() => setVisible(false)}
        onFocus={() => setVisible(true)}
        onBlur={() => setVisible(false)}
        onClick={() => setVisible(open => !open)}
        onKeyDown={e => {
          if (e.key === 'Escape') setVisible(false)
        }}
        tabIndex={0}
        role="definition"
        aria-label={`${term}: ${definition}`}
        aria-describedby={visible ? tipId : undefined}
        style={{
          borderBottom: `1px dashed ${ds.colors.placeholder}`,
          cursor: 'help',
          fontWeight: ds.fontWeight.strong,
        }}
      >
        {children ?? term}
      </span>
      <span
        style={{ display: 'inline-flex', color: ds.colors.textMuted, cursor: 'help', flexShrink: 0 }}
        onMouseEnter={() => setVisible(true)}
        onMouseLeave={() => setVisible(false)}
      >
        <DsIcon icon={CircleHelp} size={16} />
      </span>
      {visible && (
        <span
          id={tipId}
          className="jargon-tip__popup"
          role="tooltip"
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 8px)',
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: ds.colors.text,
            color: ds.colors.surface,
            fontSize: ds.fontSize.caption,
            fontWeight: ds.fontWeight.regular,
            lineHeight: ds.lineHeight.body,
            padding: `${ds.spacing.sm} ${ds.spacing.md}`,
            borderRadius: ds.radius.overlay,
            maxWidth: 240,
            whiteSpace: 'normal',
            textAlign: 'left',
            zIndex: 1000,
            pointerEvents: 'none',
            boxShadow: ds.shadow.overlay,
          }}
        >
          {definition}
          <span
            style={{
              position: 'absolute',
              top: '100%',
              left: '50%',
              transform: 'translateX(-50%)',
              border: '5px solid transparent',
              borderTopColor: ds.colors.text,
              display: 'block',
            }}
          />
        </span>
      )}
    </span>
  )
}

// ============================================================================
// Pre-defined jargon dictionary for ComplianceOS
// ============================================================================

export const JARGON: Record<string, string> = {
  CBAM: 'Carbon Border Adjustment Mechanism — a fee the EU charges on carbon-heavy imports',
  FTA: 'Free Trade Agreement — a deal between countries to reduce import taxes',
  'HS Code': 'Harmonized System Code — a global product classification number used by customs',
  'HS code': 'Harmonized System Code — a global product classification number used by customs',
  RoO: 'Rules of Origin — rules that determine which country a product is considered "from"',
  MFN: 'Most Favoured Nation — the standard import tax rate before any trade deal discounts',
  REACH: 'EU regulation ensuring chemicals used in products are safe for people and environment',
  RoHS: 'Restriction of Hazardous Substances — EU rules limiting dangerous chemicals in electronics',
  WEEE: 'Waste Electrical and Electronic Equipment — EU recycling rules for electronics',
  UFLPA: 'US law that bans imports made with forced labour from certain regions',
  EUDR: 'EU Deforestation Regulation — bans imports linked to deforestation',
  CSDDD: 'EU law requiring companies to check their supply chain for human rights violations',
  EPR: 'Extended Producer Responsibility — requires companies to fund recycling of their packaging',
  FSSAI: 'Food Safety and Standards Authority of India — the food safety regulator in India',
  HACCP: 'Food safety system that identifies and controls biological, chemical, and physical hazards',
  MSME: 'Micro, Small and Medium Enterprises — classification for small businesses in India',
  IEC: 'Importer Exporter Code — mandatory registration number for trading internationally from India',
  DGFT: 'Directorate General of Foreign Trade — India\'s trade policy authority',
  WCO: 'World Customs Organization — the international body that sets customs standards',
  'tCO2e': 'Tonnes of CO₂ equivalent — the standard unit for measuring carbon emissions',
  'CO2e': 'CO₂ equivalent — a measure combining all greenhouse gases into one carbon number',
  'Scope 3': 'Indirect emissions from your supply chain and product use — required for EU reporting',
  CSRD: 'EU Corporate Sustainability Reporting Directive — requires large companies to report on sustainability',
  IATF: 'International Automotive Task Force — quality standard for automotive suppliers',
  GMP: 'Good Manufacturing Practice — quality standards for pharmaceutical and food production',
}

export function J({ term, children }: { term: string; children?: React.ReactNode }) {
  const definition = JARGON[term]
  if (!definition) return <>{children ?? term}</>
  return <JargonTip term={term} definition={definition}>{children ?? term}</JargonTip>
}
