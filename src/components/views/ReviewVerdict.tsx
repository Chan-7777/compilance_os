import { useId } from 'react'
import { ds } from '@theme/ds'
import { ScreenHeading } from '@/components/ds/embedded'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/ds/Badge'
import { Num } from '@/components/ds/Num'
import type { Tone } from '@/components/ds/status-tone'

// Shared verdict section for Contract review and Document review (02.6-06, 02.6-07).
// A section, never a role alert: the verdict is a result, not a failure. Every
// colour carries its word (D-01), the tone comes from the review tone maps.

export type ReviewCount = { text: string; tone: Tone }

interface ReviewVerdictProps {
  verdictLabel: string
  verdictTone: Tone
  counts: ReviewCount[]
  score: number
  detected?: string | null
  summary: string
}

export function ReviewVerdict({ verdictLabel, verdictTone, counts, score, detected, summary }: ReviewVerdictProps) {
  const headingId = useId()
  const phone = useMobile(ds.layout.phoneMax)
  return (
    <section
      aria-labelledby={headingId}
      style={{
        marginBottom: ds.spacing.lg,
        padding: phone ? ds.spacing.md : ds.spacing.lg,
        background: ds.colors.surface,
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
        minWidth: 0,
      }}
    >
      <ScreenHeading level={2}
        id={headingId}
        style={{
          margin: `0 0 ${ds.spacing.sm}`,
          fontSize: ds.fontSize.heading,
          fontWeight: ds.fontWeight.strong,
          lineHeight: ds.lineHeight.tight,
          color: ds.colors.text,
        }}
      >
        Review result
      </ScreenHeading>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm, marginBottom: ds.spacing.sm }}>
        <Badge variant={verdictTone}>{verdictLabel}</Badge>
        {counts.map(c => (
          <Badge key={c.text} variant={c.tone}>{c.text}</Badge>
        ))}
        <span style={{ marginLeft: 'auto', fontSize: ds.fontSize.body, color: ds.colors.textMuted }}>
          Risk score: <Num>{score}/100</Num>
        </span>
      </div>
      {detected && (
        <p style={{ margin: `0 0 ${ds.spacing.sm}`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
          Detected: <strong style={{ color: ds.colors.text, fontWeight: ds.fontWeight.strong }}>{detected}</strong>
        </p>
      )}
      <p style={{ margin: 0, fontSize: ds.fontSize.body, lineHeight: ds.lineHeight.body, color: ds.colors.text, overflowWrap: 'anywhere' }}>
        {summary}
      </p>
    </section>
  )
}
