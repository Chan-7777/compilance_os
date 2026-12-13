// ============================================================================
// Risk Analysis View - Per-country risk breakdown
// ============================================================================

import { BookOpen } from 'lucide-react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { PageShell } from '@/components/ds/PageShell'
import { PageHeader } from '@/components/ds/PageHeader'
import { Banner } from '@/components/ds/Banner'
import { Badge } from '@/components/ds/Badge'
import { EmptyState } from '@/components/ds/EmptyState'
import { StateLoading } from '@/components/ds/Skeleton'
import { CountryChip } from '@/components/ds/Chip'
import { DsIcon } from '@/components/ds/icons'
import { RiskGauge } from '@/components/RiskGauge'
import { RiskScoreLegend } from '@/components/RiskScoreLegend'
import { PAGE_TITLES } from '@/components/page-titles'
import { CBAMReadiness } from './CBAMReadiness'
import { RiskEmissionsPanel } from './RiskEmissionsPanel'
import type { LoadStatus } from './Dashboard'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { plural } from '@/lib/plural'
import { groupTitle, type ShipmentGroup } from '@/lib/shipment-groups'
import type { RiskResult, RiskFactor, CountryCode, CompanyProfile } from '@/types'

export type RiskGroup = ShipmentGroup & { result: (RiskResult & { country: CountryCode }) | null }

export interface RiskAnalysisProps {
  /** The exporter's shipments, scored per group. When given, riskResults is ignored (D-09, D-10). */
  groups?: RiskGroup[]
  onGoShipments?: () => void
  selectedProduct?: string
  /** The company HS code on file. Falls back to the product default. */
  hsCode?: string | null
  riskResults: Array<RiskResult & { country: CountryCode }>
  companyProfile?: CompanyProfile
  /** From App's profile; passed straight to CBAMReadiness. */
  companyId?: string | null
  /** App's load status for the risk request; 'ready' keeps every existing caller unchanged. */
  riskStatus?: LoadStatus
  onRetryLoad?: () => void
  /** How many markets are selected, so "nothing came back" differs from "nothing chosen". */
  selectedMarketCount?: number
}

const RETRY = 'Retry loading'

function levelWord(level: string): string {
  return level.charAt(0).toUpperCase() + level.slice(1)
}

function levelTone(level: RiskResult['level']): 'danger' | 'warning' | 'success' {
  if (level === 'high') return 'danger'
  if (level === 'medium') return 'warning'
  return 'success'
}

function severityTone(severity: RiskFactor['severity']): 'danger' | 'warning' | 'success' | 'neutral' {
  switch (severity) {
    case 'high':
      return 'danger'
    case 'medium':
      return 'warning'
    case 'low':
    case 'positive':
      return 'success'
    default:
      return 'neutral'
  }
}

// Map factor categories to regulatory source references
function getSourceReference(category: string): string | null {
  const cat = category.toLowerCase()
  if (cat.includes('cbam')) return 'EU Regulation 2023/956 (CBAM)'
  if (cat.includes('esg') || cat.includes('scope')) return 'EU CSRD 2022/2464 & SEC Climate Rules'
  if (cat.includes('uflpa') || cat.includes('forced labor')) return 'UFLPA § 307, 19 U.S.C. § 1307'
  if (cat.includes('eudr') || cat.includes('deforestation')) return 'EU Regulation 2023/1115 (EUDR)'
  if (cat.includes('fta') || cat.includes('trade agreement')) return 'DGFT Foreign Trade Policy 2023'
  if (cat.includes('certification')) return 'WCO HS Convention & DGFT'
  if (cat.includes('msme') || cat.includes('capacity')) return 'MSME Development Act 2006'
  return null
}

const bodyText: React.CSSProperties = {
  fontSize: ds.fontSize.body,
  fontWeight: ds.fontWeight.regular,
  lineHeight: ds.lineHeight.body,
  color: ds.colors.text,
}

const mutedLabel: React.CSSProperties = {
  fontSize: ds.fontSize.caption,
  fontWeight: ds.fontWeight.regular,
  color: ds.colors.textMuted,
}

export function RiskAnalysis({
  selectedProduct = '',
  riskResults,
  companyProfile,
  hsCode = null,
  companyId = null,
  riskStatus = 'ready',
  onRetryLoad,
  selectedMarketCount = 0,
  groups,
  onGoShipments,
}: RiskAnalysisProps) {
  const twoColumns = !useMobile(1024)
  const phone = useMobile(641)

  const productLabel =
    PRODUCT_CATEGORIES.find(p => p.id === selectedProduct)?.label || selectedProduct
  // Views are handed the product label, not its id, so map back before any
  // lookup keyed by id.
  const productId =
    PRODUCT_CATEGORIES.find(p => p.label === selectedProduct)?.id ?? selectedProduct

  // Sort by risk score descending
  const sortedResults = [...riskResults].sort((a, b) => b.score - a.score)
  const showCbamSection = sortedResults.some(r => REGULATORY_DB[r.country]?.cbam?.active)

  const showRows = riskStatus === 'ready' && riskResults.length > 0
  let subtitle = showRows ? `${productLabel} - ${plural(riskResults.length, 'market')}` : productLabel
  if (groups) subtitle = 'Your open shipments'

  const renderCard = (result: RiskResult & { country: CountryCode }, headingId: string) => {
      const country = REGULATORY_DB[result.country]
                  return (
        <section
          key={headingId}
          aria-labelledby={headingId}
          style={{
            backgroundColor: ds.colors.surface,
            border: `1px solid ${ds.colors.divider}`,
            borderRadius: ds.radius.base,
            padding: phone ? ds.spacing.md : ds.spacing.lg,
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              flexDirection: phone ? 'column' : 'row',
              alignItems: phone ? 'flex-start' : 'center',
              justifyContent: 'space-between',
              gap: ds.spacing.sm,
              marginBottom: ds.spacing.md,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm }}>
              <CountryChip code={result.country} name={country?.name} />
              <div>
                <h2
                  id={headingId}
                  style={{ margin: 0, fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}
                >
                  {country?.name}
                </h2>
                <Badge variant={levelTone(result.level)}>{levelWord(result.level)} risk</Badge>
              </div>
            </div>
            <div data-testid="risk-score">
              <RiskGauge score={result.score} level={result.level} size="sm" />
            </div>
          </div>

          {/* Risk Factors */}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {result.factors.map((factor, idx) => {
              const source = getSourceReference(factor.category)
              return (
                <li
                  key={idx}
                  style={{
                    ...bodyText,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: ds.spacing.sm,
                    padding: `${ds.spacing.sm} 0`,
                    borderTop: idx === 0 ? 'none' : `1px solid ${ds.colors.divider}`,
                  }}
                >
                  <Badge variant={severityTone(factor.severity)}>{factor.severity}</Badge>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{ fontWeight: ds.fontWeight.strong }}>{factor.category}:</strong> {factor.detail}
                    {source && (
                      <div style={{ ...mutedLabel, display: 'flex', alignItems: 'center', gap: ds.spacing.xs, marginTop: ds.spacing.xs }}>
                        <DsIcon icon={BookOpen} size={16} />
                        <span>{source}</span>
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>

          {/* CBAM is shown once, below the market cards; each card only notes it. */}
          {country?.cbam?.active && (
            <div style={{ marginTop: ds.spacing.md }}>
              <Banner
                kind="info"
                text={`CBAM: ${country.cbam.phase}${result.country === 'EU' ? ' See the CBAM section below for declarations and emissions.' : ''}`}
              />
            </div>
          )}

          {/* Recommendations */}
          {result.recommendations.length > 0 && (
            <div style={{ marginTop: ds.spacing.md, paddingTop: ds.spacing.md, borderTop: `1px solid ${ds.colors.divider}` }}>
              <h3 style={{ ...bodyText, margin: `0 0 ${ds.spacing.sm}`, fontWeight: ds.fontWeight.strong }}>Recommendations</h3>
              <ul style={{ ...bodyText, margin: 0, paddingLeft: ds.spacing.lg, listStyle: 'disc' }}>
                {result.recommendations.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )
  }

  const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: twoColumns ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
    gap: ds.spacing.lg,
  }
  const labelOf = (id: string) => PRODUCT_CATEGORIES.find(p => p.id === id)?.label ?? id

  const renderGroups = (list: RiskGroup[]) => {
    const scored = list.flatMap(g => (g.result ? [{ group: g, result: g.result }] : []))
    const top = [...scored].sort((a, b) => b.result.score - a.result.score)[0]
    const counts = (['high', 'medium', 'low'] as const)
      .map(level => ({ level, n: scored.filter(s => s.result.level === level).length }))
      .filter(c => c.n > 0)
    // CBAM readiness is per product, so one section per product with a CBAM destination.
    const cbam = new Map<string, RiskGroup>()
    for (const g of list) {
      if (g.result && REGULATORY_DB[g.result.country]?.cbam?.active && !cbam.has(g.product)) cbam.set(g.product, g)
    }
    return (
      <>
        <section aria-label="All shipments" style={{ marginBottom: ds.spacing.lg }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm, marginBottom: ds.spacing.xs }}>
            {counts.map(c => (
              <Badge key={c.level} variant={levelTone(c.level)}>{`${c.n} ${c.level} risk`}</Badge>
            ))}
          </div>
          {top && <p style={{ ...bodyText, margin: 0 }}>Highest score: {groupTitle(top.group)} ({top.result.score})</p>}
        </section>

        <RiskScoreLegend />

        {list.map(g => (
          <section key={g.key} data-testid="risk-group" style={{ marginTop: ds.spacing.xl, minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>
              {groupTitle(g)}
            </h2>
            <p style={{ ...mutedLabel, margin: `${ds.spacing.xs} 0 ${ds.spacing.sm}` }}>{g.shipmentNames.join(', ')}</p>
            <div style={gridStyle}>
              {g.result
                ? renderCard(g.result, `risk-${g.key}`)
                : <p style={{ ...bodyText, margin: 0 }}>No risk score for this destination.</p>}
            </div>
          </section>
        ))}

        {[...cbam.values()].map(g => (
          <section key={g.product} style={{ marginTop: ds.spacing.xl, minWidth: 0 }} aria-label={`CBAM for ${labelOf(g.product)}`}>
            <h2 style={{ margin: 0, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>CBAM</h2>
            <p style={{ ...bodyText, margin: `${ds.spacing.xs} 0 0`, color: ds.colors.textMuted }}>
              Carbon border rules for your {labelOf(g.product).toLowerCase()} exports. The EU charges from 2026, and the UK from January 2027.
            </p>
            <CBAMReadiness product={labelOf(g.product)} companyProfile={companyProfile} companyId={companyId}>
              <RiskEmissionsPanel productId={g.product} hsCode={g.hsCode} />
            </CBAMReadiness>
          </section>
        ))}
      </>
    )
  }

  let body: React.ReactNode
  if (riskStatus === 'loading') {
    body = <StateLoading />
  } else if (riskStatus === 'failed') {
    body = <Banner kind="error" text="Couldn't load your risk scores." onRetry={onRetryLoad} retryLabel={RETRY} />
  } else if (groups && groups.length === 0) {
    body = (
      <EmptyState
        title="Add a shipment to see its risk" description="Risk is scored from each shipment's product and destination."
        actionLabel={onGoShipments ? 'Go to Shipments' : undefined}
        onAction={onGoShipments}
      />
    )
  } else if (groups) {
    body = renderGroups(groups)
  } else if (riskResults.length === 0 && selectedMarketCount === 0) {
    body = (
      <EmptyState
        title="No markets selected"
        description="Select destination markets to see their risk scores."
      />
    )
  } else if (riskResults.length === 0) {
    body = (
      <EmptyState
        title="No risk scores returned"
        description={`Nothing came back for your ${plural(selectedMarketCount, 'selected market')}. Retry loading to ask again.`}
        actionLabel={onRetryLoad ? RETRY : undefined}
        actionVariant="secondary"
        onAction={onRetryLoad}
      />
    )
  } else {
    body = (
      <>
        <RiskScoreLegend />

        <div style={{ margin: `${ds.spacing.md} 0` }}>
          <Banner
            kind="info"
            text="Scores come from a multi-factor model covering CBAM exposure, ESG Scope 3 requirements, certification complexity, FTA preferential access and MSME capacity limits. Regulatory data comes from the World Customs Organization (WCO), DGFT India and EU Commission databases."
          />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: twoColumns ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
            gap: ds.spacing.lg,
          }}
        >
          {sortedResults.map(result => renderCard(result, `risk-market-${result.country}`))}
        </div>

        {showCbamSection && (
          <section style={{ marginTop: ds.spacing.xl, minWidth: 0 }} aria-labelledby="cbam-heading">
            <h2
              id="cbam-heading"
              style={{ margin: 0, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, lineHeight: ds.lineHeight.tight, color: ds.colors.text }}
            >
              CBAM
            </h2>
            <p style={{ ...bodyText, margin: `${ds.spacing.xs} 0 0`, color: ds.colors.textMuted }}>
              Carbon border rules for your {productLabel.toLowerCase()} exports. The EU charges from 2026, and the UK from January 2027.
            </p>

            <CBAMReadiness product={productLabel} companyProfile={companyProfile} companyId={companyId}>
              <RiskEmissionsPanel productId={productId} hsCode={hsCode} />
            </CBAMReadiness>
          </section>
        )}
      </>
    )
  }

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES.risk} subtitle={subtitle} />
      {body}
    </PageShell>
  )
}
