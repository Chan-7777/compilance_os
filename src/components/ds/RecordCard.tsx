import type { CSSProperties, ReactNode } from 'react'
import { ds } from '@theme/ds'
import { orNoValue } from './empty-value'

// ds RecordCard (Release B-1, D-10): one record on a phone. A flat 1px bordered
// box, no shadow. Top line: identifier left (never wraps), status right. Then
// label/value lines, then the actions row.

export interface RecordLine {
  label: string
  value: ReactNode
}

interface RecordCardProps {
  title: ReactNode
  /** Full text of the identifier, shown on hover when it is cut. */
  titleText?: string
  status?: ReactNode
  lines: RecordLine[]
  actions?: ReactNode
}

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  border: `1px solid ${ds.colors.divider}`,
  borderRadius: ds.radius.base,
  backgroundColor: ds.colors.surface,
  padding: ds.spacing.md,
  color: ds.colors.text,
  fontSize: ds.fontSize.body,
}

const topRowStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: ds.spacing.sm,
}

const titleStyle: CSSProperties = {
  minWidth: 0,
  fontSize: ds.fontSize.body,
  fontWeight: ds.fontWeight.strong,
}

const linesStyle: CSSProperties = { margin: 0, marginTop: ds.spacing.sm }

const lineStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'baseline',
  gap: ds.spacing.sm,
  marginTop: ds.spacing.xs,
}

// The label never wraps or shrinks ("Realise by" stays on one line); the value
// side is the one that gives way (limitation c).
const labelStyle: CSSProperties = {
  fontSize: ds.fontSize.caption,
  color: ds.colors.textMuted,
  whiteSpace: 'nowrap',
  flexShrink: 0,
}

const valueStyle: CSSProperties = {
  margin: 0,
  fontSize: ds.fontSize.body,
  textAlign: 'right',
  minWidth: 0,
  overflowWrap: 'anywhere',
}

const actionsStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: ds.spacing.sm,
  marginTop: ds.spacing.md,
}

export function RecordCard({ title, titleText, status, lines, actions }: RecordCardProps) {
  return (
    <article className="ds-record-card" style={cardStyle}>
      <div style={topRowStyle}>
        <span className="ds-id" title={titleText} style={titleStyle}>
          {title}
        </span>
        {status}
      </div>
      <dl style={linesStyle}>
        {lines.map((line) => (
          <div key={line.label} style={lineStyle}>
            <dt style={labelStyle}>{line.label}</dt>
            <dd style={valueStyle}>{orNoValue(line.value)}</dd>
          </div>
        ))}
      </dl>
      {actions ? <div style={actionsStyle}>{actions}</div> : null}
    </article>
  )
}
