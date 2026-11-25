// ============================================================================
// RiskGauge Component - Visual risk score indicator
// ============================================================================

import { ds } from '@theme/ds'
import type { RiskLevel } from '@theme/index'
import { Num } from '@/components/ds/Num'

export type GaugeSize = 'sm' | 'md' | 'lg'

export interface RiskGaugeProps {
  score: number
  level: RiskLevel
  size?: GaugeSize
  label?: string
}

// Status colours mean one thing each: breach for high, needs for medium, done for low.
const levelColors: Record<RiskLevel, string> = {
  high: ds.colors.status.breach.mark,
  medium: ds.colors.status.needs.mark,
  low: ds.colors.status.done.text,
}

const sizeConfig: Record<GaugeSize, { width: number; strokeWidth: number; fontSize: string }> = {
  sm: { width: 80, strokeWidth: 6, fontSize: ds.fontSize.body },
  md: { width: 120, strokeWidth: 8, fontSize: ds.fontSize.heading },
  lg: { width: 160, strokeWidth: 10, fontSize: ds.fontSize.display },
}

export function RiskGauge({ score, level, size = 'md', label }: RiskGaugeProps) {
  // Clamp score to 0-100
  const clampedScore = Math.max(0, Math.min(100, score))

  const config = sizeConfig[size]
  const radius = (config.width - config.strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const progress = (clampedScore / 100) * circumference
  const offset = circumference - progress

  const levelWord = level.charAt(0).toUpperCase() + level.slice(1)

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: ds.spacing.sm,
  }

  const gaugeContainerStyle: React.CSSProperties = {
    position: 'relative',
    width: config.width,
    height: config.width,
  }

  const svgStyle: React.CSSProperties = {
    transform: 'rotate(-90deg)',
  }

  const centerContentStyle: React.CSSProperties = {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
  }

  const scoreStyle: React.CSSProperties = {
    fontSize: config.fontSize,
    fontWeight: ds.fontWeight.strong,
    color: ds.colors.text,
    lineHeight: 1,
  }

  const levelStyle: React.CSSProperties = {
    fontSize: ds.fontSize.caption,
    fontWeight: ds.fontWeight.regular,
    color: ds.colors.text,
    marginTop: ds.spacing.xs,
  }

  const labelStyle: React.CSSProperties = {
    fontSize: ds.fontSize.caption,
    fontWeight: ds.fontWeight.regular,
    color: ds.colors.textMuted,
  }

  return (
    <div
      data-testid="risk-gauge"
      data-level={level}
      data-size={size}
      style={containerStyle}
    >
      <div
        role="meter"
        aria-valuenow={clampedScore}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Risk score: ${clampedScore} out of 100, ${level} risk`}
        style={gaugeContainerStyle}
      >
        <svg width={config.width} height={config.width} style={svgStyle}>
          {/* Background circle */}
          <circle
            cx={config.width / 2}
            cy={config.width / 2}
            r={radius}
            fill="none"
            stroke={ds.colors.meter.track}
            strokeWidth={config.strokeWidth}
          />
          {/* Progress circle */}
          <circle
            cx={config.width / 2}
            cy={config.width / 2}
            r={radius}
            fill="none"
            stroke={levelColors[level]}
            strokeWidth={config.strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <div style={centerContentStyle}>
          <span style={scoreStyle}><Num>{clampedScore}</Num></span>
          <span style={levelStyle}>{levelWord}</span>
        </div>
      </div>
      <span style={labelStyle}>{label || 'Risk score'}</span>
    </div>
  )
}
