// ============================================================================
// Embedded emissions estimate: the panel Risk passes to CBAMReadiness as its child.
// ============================================================================

import { useId, useState } from 'react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { TextField } from '@/components/ds/Field'
import { Num } from '@/components/ds/Num'
import { estimateEmissions } from '@/lib/api'

interface EmissionsResult {
  error?: string
  formatted?: string
  source?: string
  year?: number | null
  region?: string | null
  activity_id?: string
  factor_kind?: 'cbam_default' | 'generic'
  factor_name?: string | null
  cn_code?: string | null
}

// Map product category to a representative HS code for emissions estimation
const PRODUCT_HS_MAP: Record<string, string> = {
  steel: '7208.51',
  textiles: '5208.11',
  chemicals: '2901.10',
  electronics: '8471.30',
  pharma: '3004.90',
  automotive: '8703.23',
  machinery: '8428.90',
  food: '1001.99',
  general: '9999.99',
}

interface RiskEmissionsPanelProps {
  productId: string
  /** The company HS code on file. Falls back to the product default. */
  hsCode?: string | null
}

const muted: React.CSSProperties = {
  fontSize: ds.fontSize.caption,
  fontWeight: ds.fontWeight.regular,
  color: ds.colors.textMuted,
}

export function RiskEmissionsPanel({ productId, hsCode = null }: RiskEmissionsPanelProps) {
  const phone = useMobile(641)
  const weightId = useId()
  const [emissions, setEmissions] = useState<EmissionsResult | null>(null)
  const [isEstimating, setIsEstimating] = useState(false)
  const [emissionsWeight, setEmissionsWeight] = useState('1000')

  const handleEstimateEmissions = async () => {
    const weight = parseFloat(emissionsWeight)
    if (!weight || weight <= 0) return
    setIsEstimating(true)
    try {
      const effectiveHs = hsCode ?? PRODUCT_HS_MAP[productId] ?? '9999.99'
      setEmissions(await estimateEmissions(weight, effectiveHs, 'IN', productId, 'EU'))
    } catch (err) {
      console.error('Failed to estimate emissions:', err)
      setEmissions({ error: err instanceof Error ? err.message : 'Estimation failed' })
    } finally {
      setIsEstimating(false)
    }
  }

  const factorLine = emissions?.factor_kind === 'cbam_default'
    ? `EU CBAM default - ${emissions.region ?? 'IN'} - ${emissions.year ?? ''}`
    : `Generic factor - ${emissions?.source ?? 'Climatiq'}${emissions?.year ? ` - ${emissions.year}` : ''}`

  return (
    <section
      aria-labelledby={`${weightId}-title`}
      style={{
        marginTop: ds.spacing.xl,
        padding: phone ? ds.spacing.md : ds.spacing.lg,
        backgroundColor: ds.colors.surface,
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      <h3
        id={`${weightId}-title`}
        style={{ margin: 0, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, lineHeight: ds.lineHeight.tight, color: ds.colors.text }}
      >
        Embedded emissions estimate
      </h3>
      <p style={{ ...muted, fontSize: ds.fontSize.body, lineHeight: ds.lineHeight.body, margin: `${ds.spacing.xs} 0 ${ds.spacing.md}` }}>
        Estimated carbon embedded in one shipment, from generic Climatiq emission factors — not measured at your facility or your suppliers'. Declarations fall back to EU default values when no estimate is available. Replace both with actual supplier data before filing.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm, alignItems: 'flex-end' }}>
        <div style={{ width: 120 }}>
          <TextField
            id={weightId}
            label="Shipment weight (kg)"
            type="number"
            min="1"
            inputMode="decimal"
            className="ds-num"
            value={emissionsWeight}
            onChange={e => setEmissionsWeight(e.target.value)}
          />
        </div>
        <Button
          variant="primary"
          size="sm"
          className="tap-44"
          fullWidth={phone}
          loading={isEstimating}
          onClick={handleEstimateEmissions}
        >
          {isEstimating ? 'Calculating…' : 'Estimate emissions'}
        </Button>
      </div>

      {emissions?.error && (
        <div style={{ marginTop: ds.spacing.md }}>
          <Banner
            kind="error"
            text={`Estimate unavailable: ${emissions.error}. CBAM declarations will use EU default values instead.`}
          />
        </div>
      )}

      {emissions && !emissions.error && (
        <dl style={{ margin: `${ds.spacing.md} 0 0` }}>
          <div style={{ padding: `${ds.spacing.sm} 0`, borderTop: `1px solid ${ds.colors.divider}` }}>
            <dt style={muted}>Estimated emissions</dt>
            <dd style={{ margin: 0, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>
              <Num>{emissions.formatted}</Num>
            </dd>
          </div>
          <div style={{ padding: `${ds.spacing.sm} 0`, borderTop: `1px solid ${ds.colors.divider}` }}>
            <dt style={muted}>Emission factor</dt>
            <dd style={{ margin: 0, color: ds.colors.text }}>
              <div>{factorLine}</div>
              <div style={muted}>
                {emissions.factor_name ?? emissions.activity_id}{emissions.cn_code ? ` (CN ${emissions.cn_code})` : ''}
              </div>
            </dd>
          </div>
        </dl>
      )}
    </section>
  )
}
