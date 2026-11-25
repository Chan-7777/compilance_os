// ============================================================================
// RiskScoreLegend - Explains how risk scores are calculated.
// A disclosure: a real button controls the content below it.
// ============================================================================

import { useId, useState } from 'react'
import { ChevronDown, ChevronUp, Info } from 'lucide-react'
import { ds } from '@theme/ds'
import { DsIcon } from '@/components/ds/icons'
import { Num } from '@/components/ds/Num'

const BANDS: Array<{ range: string; word: string; colour: string }> = [
  { range: '0-30', word: 'Low risk', colour: ds.colors.status.done.text },
  { range: '31-60', word: 'Medium risk', colour: ds.colors.status.needs.mark },
  { range: '61-100', word: 'High risk', colour: ds.colors.status.breach.mark },
]

const FACTORS: Array<{ name: string; detail: string }> = [
  { name: 'CBAM compliance', detail: 'Carbon reporting requirements (+15-25 points)' },
  { name: 'ESG regulations', detail: 'Environmental and social standards (+10-20 points)' },
  { name: 'Product standards', detail: 'CE marking, certifications (+10-15 points)' },
  { name: 'Packaging rules', detail: 'EPR, labeling requirements (+5-10 points)' },
  { name: 'Documentation', detail: 'Complexity of required paperwork (+5-15 points)' },
  { name: 'FTA benefits', detail: 'Active trade agreements (-10 to -20 points)' },
]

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

export function RiskScoreLegend() {
  const [isExpanded, setIsExpanded] = useState(false)
  const contentId = useId()

  return (
    <section
      style={{
        padding: ds.spacing.md,
        backgroundColor: ds.colors.surface,
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
      }}
    >
      <button
        type="button"
        className="tap-44"
        aria-expanded={isExpanded}
        aria-controls={contentId}
        onClick={() => setIsExpanded(open => !open)}
        style={{
          ...bodyText,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: ds.spacing.sm,
          width: '100%',
          padding: 0,
          border: 'none',
          background: 'none',
          textAlign: 'left',
          fontWeight: ds.fontWeight.strong,
          cursor: 'pointer',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.sm }}>
          <DsIcon icon={Info} size={16} />
          How is the risk score calculated?
        </span>
        <span style={{ display: 'inline-flex', color: ds.colors.textMuted }}>
          <DsIcon icon={isExpanded ? ChevronUp : ChevronDown} size={16} />
        </span>
      </button>

      {isExpanded && (
        <div id={contentId} style={{ ...bodyText, marginTop: ds.spacing.md }}>
          <p style={{ margin: `${ds.spacing.sm} 0` }}>
            Risk scores (0-100) are calculated based on multiple compliance factors for each market:
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.md, margin: `${ds.spacing.sm} 0` }}>
            {BANDS.map(band => (
              <div key={band.range} style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.xs }}>
                <span
                  aria-hidden="true"
                  style={{ width: 12, height: 12, borderRadius: ds.radius.round, backgroundColor: band.colour }}
                />
                <span>
                  <Num>{band.range}</Num> {band.word}
                </span>
              </div>
            ))}
          </div>

          <p style={{ margin: `${ds.spacing.sm} 0`, fontWeight: ds.fontWeight.strong }}>Factors considered:</p>
          <ul style={{ margin: `${ds.spacing.xs} 0`, paddingLeft: ds.spacing.lg }}>
            {FACTORS.map(factor => (
              <li key={factor.name}>
                <strong style={{ fontWeight: ds.fontWeight.strong }}>{factor.name}</strong> - {factor.detail}
              </li>
            ))}
          </ul>

          <p style={{ ...mutedLabel, margin: `${ds.spacing.sm} 0 0 0` }}>
            Higher scores indicate more complex compliance requirements. Use this as a guide to prioritize resources and plan ahead for high-risk markets.
          </p>
        </div>
      )}
    </section>
  )
}
