// ============================================================================
// GateStamp — the signature visual element
// Appears ONLY on gate check results. Mimics a physical customs clearance stamp.
// Disclaimer: ComplianceOS analysis only — not an official customs clearance.
// ============================================================================

import { ds } from '@theme/ds'
import { formatDate, localToday } from '@/lib/date'

export type GateStatus = 'approved' | 'blocked' | 'conditional'

export interface GateStampProps {
  status: GateStatus
  date?: string
  companyName?: string
}

const CONFIG: Record<GateStatus, { ring: string; text: string; lines: [string, string]; label: string; crossStroke: boolean }> = {
  approved: {
    ring: ds.colors.status.done.text,
    text: ds.colors.status.done.text,
    lines: ['Gate', 'cleared'],
    label: 'Gate cleared',
    crossStroke: false,
  },
  blocked: {
    ring: ds.colors.status.breach.mark,
    text: ds.colors.status.breach.text,
    lines: ['Gate', 'blocked'],
    label: 'Gate blocked',
    crossStroke: true,
  },
  conditional: {
    ring: ds.colors.status.needs.mark,
    text: ds.colors.status.needs.text,
    lines: ['Review', 'required'],
    label: 'Review required',
    crossStroke: false,
  },
}

const size = 120

export function GateStamp({ status, date, companyName }: GateStampProps) {
  const cfg = CONFIG[status]
  const cx = size / 2
  const cy = size / 2
  const r = 52
  const innerR = 40

  // The one display format; a timestamp prints its local calendar day.
  const stampDate = formatDate(date ?? localToday())

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: ds.spacing.xs }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-label={`Gate status: ${cfg.label}`}
        role="img"
      >
        {/* Outer ring */}
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={cfg.ring} strokeWidth="2.5" />

        {/* Inner ring */}
        <circle cx={cx} cy={cy} r={innerR} fill="none" stroke={cfg.ring} strokeWidth="1" strokeDasharray="3 2" />

        {/* Status label on two lines */}
        {cfg.lines.map((line, i) => (
          <text
            key={line}
            x={cx}
            y={cy - 18 + i * 14}
            textAnchor="middle"
            fontFamily={ds.fontFamily.ui}
            fontSize={ds.fontSize.caption}
            fontWeight={ds.fontWeight.strong}
            fill={cfg.text}
          >
            {line}
          </text>
        ))}

        {/* Date */}
        <text
          x={cx}
          y={cy + 10}
          textAnchor="middle"
          fontFamily={ds.fontFamily.num}
          fontSize={ds.fontSize.caption}
          fontWeight={ds.fontWeight.strong}
          fill={cfg.text}
        >
          {stampDate}
        </text>

        {/* Cross-stroke for blocked */}
        {cfg.crossStroke && (
          <>
            <line
              x1={cx - r * 0.6}
              y1={cy - r * 0.6}
              x2={cx + r * 0.6}
              y2={cy + r * 0.6}
              stroke={cfg.ring}
              strokeWidth="2"
            />
            <line
              x1={cx + r * 0.6}
              y1={cy - r * 0.6}
              x2={cx - r * 0.6}
              y2={cy + r * 0.6}
              stroke={cfg.ring}
              strokeWidth="2"
            />
          </>
        )}

        {/* Tick for approved */}
        {status === 'approved' && (
          <path
            d={`M ${cx - 10} ${cy + 28} L ${cx - 3} ${cy + 35} L ${cx + 12} ${cy + 20}`}
            fill="none"
            stroke={cfg.ring}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>

      {/* Company line */}
      <p style={{
        margin: 0,
        fontSize: ds.fontSize.caption,
        fontWeight: ds.fontWeight.strong,
        color: ds.colors.text,
        textAlign: 'center',
        lineHeight: ds.lineHeight.body,
      }}>
        {companyName ? companyName.slice(0, 12) : 'ComplianceOS'}
      </p>

      {/* Disclaimer */}
      <p style={{
        margin: 0,
        fontSize: ds.fontSize.caption,
        fontWeight: ds.fontWeight.regular,
        color: ds.colors.textMuted,
        textAlign: 'center',
        maxWidth: 140,
        lineHeight: ds.lineHeight.body,
      }}>
        ComplianceOS analysis - Not an official customs clearance
      </p>
    </div>
  )
}
