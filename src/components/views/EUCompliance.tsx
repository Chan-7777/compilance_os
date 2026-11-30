// ============================================================================
// EU Compliance View — Document Drafting & Supply Chain Due Diligence
// Only relevant when EU is a selected target market.
// ============================================================================

import { useState } from 'react'
import { Card, CardContent } from '@/components/Card'
import { Badge } from '@/components/Badge'
import { CountryChip } from '@/components/ds/Chip'
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/Tabs'
import { colors, spacing, borderRadius } from '@theme/index'
import { EUDocumentDrafting } from './EUDocumentDrafting'
import { EUDRSection } from './EUDRSection'
import {
  CSDDD_ITEMS, FORCED_LABOUR_QUESTIONS, csdddPercent, forcedLabourRisk, type ForcedLabourRisk,
} from './EUCompliance.helpers'
import type { CompanyProfile, CountryCode, Shipment } from '@/types'

// ─── Props ───────────────────────────────────────────────────────────────────

export interface EUComplianceProps {
  companyProfile: CompanyProfile
  selectedProduct: string
  selectedCountries: CountryCode[]
  shipments: Shipment[]
}

// ─── Shared Styles ───────────────────────────────────────────────────────────

const sectionTitleStyle: React.CSSProperties = {
  fontSize: '1.125rem',
  fontWeight: 700,
  margin: 0,
  color: colors.text,
}

const sectionDescStyle: React.CSSProperties = {
  fontSize: '0.875rem',
  color: colors.textMuted,
  margin: `${spacing.xs} 0 ${spacing.lg}`,
  lineHeight: 1.6,
}

function SupplyChainTab({ selectedProduct }: { selectedProduct: string }) {
  // ── Section B: CSDDD ──
  const [csdddChecked, setCsdddChecked] = useState<Record<number, boolean>>({})
  const csdddCount = Object.values(csdddChecked).filter(Boolean).length
  const csdddPct = csdddPercent(csdddCount)

  const csdddBarColor =
    csdddPct >= 80 ? colors.risk.low : csdddPct >= 50 ? colors.risk.medium : colors.risk.high

  // ── Section C: Forced Labour ──
  const [flAnswers, setFlAnswers] = useState<Record<number, 'yes' | 'no' | null>>(
    Object.fromEntries(FORCED_LABOUR_QUESTIONS.map((_, i) => [i, null]))
  )

  const flRisk = forcedLabourRisk(flAnswers)

  const flRiskConfig: Record<
    NonNullable<ForcedLabourRisk>,
    { label: string; color: string; bg: string; border: string }
  > = {
    low: {
      label: 'Low Risk',
      color: colors.risk.low,
      bg: `${colors.risk.low}10`,
      border: `${colors.risk.low}40`,
    },
    medium: {
      label: 'Medium Risk — address gaps before 2027',
      color: colors.risk.medium,
      bg: `${colors.risk.medium}10`,
      border: `${colors.risk.medium}40`,
    },
    high: {
      label: 'High Risk — immediate action required',
      color: colors.risk.high,
      bg: `${colors.risk.high}10`,
      border: `${colors.risk.high}40`,
    },
  }

  return (
    <div>
      <EUDRSection selectedProduct={selectedProduct} />

      {/* Section B: CSDDD */}
      <div style={{ marginBottom: spacing.xl }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: spacing.sm,
            marginBottom: spacing.xs,
            flexWrap: 'wrap',
          }}
        >
          <h3 style={sectionTitleStyle}>Corporate Sustainability Due Diligence (CSDDD)</h3>
          <Badge variant="warning" size="sm">
            Mandatory from 2027
          </Badge>
        </div>
        <p style={sectionDescStyle}>
          EU buyers (large companies) will require their Indian suppliers to demonstrate CSDDD
          readiness. Start preparing now.
        </p>

        <Card>
          <CardContent>
            {/* Progress bar */}
            <div style={{ marginBottom: spacing.lg }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.8rem',
                  color: colors.textMuted,
                  marginBottom: spacing.xs,
                  fontWeight: 600,
                }}
              >
                <span>Readiness</span>
                <span style={{ color: csdddBarColor, fontWeight: 700 }}>
                  {csdddCount}/{CSDDD_ITEMS.length} ({csdddPct}%)
                </span>
              </div>
              <div
                style={{
                  height: 8,
                  backgroundColor: colors.border,
                  borderRadius: borderRadius.full,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${csdddPct}%`,
                    backgroundColor: csdddBarColor,
                    borderRadius: borderRadius.full,
                    transition: 'width 0.3s ease, background-color 0.3s ease',
                  }}
                />
              </div>
            </div>

            {/* Checklist items */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.sm }}>
              {CSDDD_ITEMS.map((item, i) => {
                const checked = !!csdddChecked[i]
                return (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: spacing.sm,
                      padding: `${spacing.sm} ${spacing.md}`,
                      backgroundColor: checked ? `${colors.risk.low}08` : colors.surface,
                      border: `1px solid ${checked ? colors.risk.low + '40' : colors.border}`,
                      borderRadius: borderRadius.md,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                    onClick={() =>
                      setCsdddChecked(prev => ({ ...prev, [i]: !prev[i] }))
                    }
                  >
                    {/* Checkbox */}
                    <div
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: borderRadius.sm,
                        border: `2px solid ${checked ? colors.risk.low : colors.border}`,
                        backgroundColor: checked ? colors.risk.low : colors.white,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: 1,
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {checked && (
                        <svg
                          width="10"
                          height="8"
                          viewBox="0 0 10 8"
                          fill="none"
                          style={{ display: 'block' }}
                        >
                          <path
                            d="M1 4L3.5 6.5L9 1"
                            stroke="white"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </div>
                    <span
                      style={{
                        fontSize: '0.875rem',
                        color: checked ? colors.text : colors.textMuted,
                        lineHeight: 1.5,
                        userSelect: 'none',
                        textDecoration: checked ? 'none' : 'none',
                        fontWeight: checked ? 500 : 400,
                      }}
                    >
                      {item}
                    </span>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Section C: Forced Labour */}
      <div style={{ marginBottom: spacing.xl }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: spacing.sm,
            marginBottom: spacing.xs,
            flexWrap: 'wrap',
          }}
        >
          <h3 style={sectionTitleStyle}>EU Forced Labour Regulation</h3>
          <Badge variant="warning" size="sm">
            In Force 2027
          </Badge>
        </div>
        <p style={sectionDescStyle}>
          Products made with forced labour will be banned from EU market. Complete this
          self-assessment.
        </p>

        <Card>
          <CardContent>
            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
              {FORCED_LABOUR_QUESTIONS.map((q, i) => {
                const answer = flAnswers[i]
                return (
                  <div
                    key={i}
                    style={{
                      padding: spacing.md,
                      border: `1px solid ${
                        answer === 'yes'
                          ? colors.risk.low + '40'
                          : answer === 'no'
                          ? colors.risk.high + '40'
                          : colors.border
                      }`,
                      borderRadius: borderRadius.md,
                      backgroundColor:
                        answer === 'yes'
                          ? `${colors.risk.low}08`
                          : answer === 'no'
                          ? `${colors.risk.high}08`
                          : colors.white,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.875rem',
                        color: colors.text,
                        marginBottom: spacing.sm,
                        fontWeight: 500,
                        lineHeight: 1.5,
                      }}
                    >
                      {i + 1}. {q}
                    </div>
                    <div style={{ display: 'flex', gap: spacing.md }}>
                      {(['yes', 'no'] as const).map(val => (
                        <label
                          key={val}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: spacing.xs,
                            cursor: 'pointer',
                            fontSize: '0.875rem',
                            fontWeight: answer === val ? 600 : 400,
                            color:
                              answer === val
                                ? val === 'yes'
                                  ? colors.risk.low
                                  : colors.risk.high
                                : colors.textMuted,
                          }}
                        >
                          <input
                            type="radio"
                            name={`fl-q-${i}`}
                            value={val}
                            checked={answer === val}
                            onChange={() =>
                              setFlAnswers(prev => ({ ...prev, [i]: val }))
                            }
                            style={{ accentColor: val === 'yes' ? colors.risk.low : colors.risk.high }}
                          />
                          {val.charAt(0).toUpperCase() + val.slice(1)}
                        </label>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Risk result */}
            {flRisk !== null && (
              <div
                style={{
                  marginTop: spacing.lg,
                  padding: spacing.md,
                  backgroundColor: flRiskConfig[flRisk].bg,
                  border: `1px solid ${flRiskConfig[flRisk].border}`,
                  borderRadius: borderRadius.md,
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  color: flRiskConfig[flRisk].color,
                }}
              >
                {flRisk === 'low' && 'Low Risk — self-assessment passed'}
                {flRisk === 'medium' && 'Medium Risk — address gaps before 2027'}
                {flRisk === 'high' && 'High Risk — immediate action required'}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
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
            <SupplyChainTab selectedProduct={selectedProduct} />
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  )
}
