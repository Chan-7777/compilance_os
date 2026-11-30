// ============================================================================
// EU Forced Labour Regulation self-assessment on the design system: five
// fieldsets of native Yes/No radios and one result Banner. Owns its own state.
// ============================================================================

import { useState } from 'react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/ds/Badge'
import { Banner, type BannerMessage } from '@/components/ds/Banner'
import { FORCED_LABOUR_QUESTIONS, forcedLabourRisk } from './EUCompliance.helpers'
import { EUSection } from './EUSection'

const RESULT: Record<'low' | 'medium' | 'high', BannerMessage> = {
  low: { kind: 'ok', text: 'Low risk - self-assessment passed' },
  medium: { kind: 'warn', text: 'Medium risk - address gaps before 2027' },
  high: { kind: 'error', text: 'High risk - immediate action required' },
}

export function ForcedLabourSection() {
  const phone = useMobile(641)
  const [answers, setAnswers] = useState<Record<number, 'yes' | 'no' | null>>(
    Object.fromEntries(FORCED_LABOUR_QUESTIONS.map((_, i) => [i, null])),
  )
  const risk = forcedLabourRisk(answers)

  return (
    <EUSection
      title="Forced labour risk check"
      badge={<Badge variant="warning">In force 2027</Badge>}
      description="Products made with forced labour will be banned from EU market. Complete this self-assessment."
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
        {FORCED_LABOUR_QUESTIONS.map((q, i) => (
          <fieldset key={q} style={{ margin: 0, padding: 0, border: 0, minWidth: 0 }}>
            <legend style={{ padding: 0, marginBottom: ds.spacing.xs, fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.strong, lineHeight: ds.lineHeight.body, color: ds.colors.text }}>
              {i + 1}. {q}
            </legend>
            <div style={{ display: 'flex', gap: ds.spacing.lg }}>
              {(['yes', 'no'] as const).map(val => (
                <label
                  key={val}
                  style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.xs, cursor: 'pointer', minHeight: phone ? 44 : undefined, fontSize: ds.fontSize.body, color: ds.colors.text }}
                >
                  <input
                    type="radio"
                    name={`fl-q-${i}`}
                    value={val}
                    checked={answers[i] === val}
                    onChange={() => setAnswers(prev => ({ ...prev, [i]: val }))}
                    style={{ accentColor: ds.colors.accent }}
                  />
                  {val === 'yes' ? 'Yes' : 'No'}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {risk !== null ? (
        <div style={{ marginTop: ds.spacing.lg }}>
          <Banner kind={RESULT[risk].kind} text={RESULT[risk].text} />
        </div>
      ) : null}
    </EUSection>
  )
}
