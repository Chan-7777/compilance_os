// ============================================================================
// CSDDD readiness checklist on the design system: eight native checkboxes and
// one ProgressBar. Owns its own state.
// ============================================================================

import { useState } from 'react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/ds/Badge'
import { Num } from '@/components/ds/Num'
import { ProgressBar } from '@/components/ds/ProgressBar'
import { CSDDD_ITEMS, csdddPercent } from './EUCompliance.helpers'
import { EUSection } from './EUSection'

export function CSDDDSection() {
  const phone = useMobile(641)
  const [checked, setChecked] = useState<Record<number, boolean>>({})
  const count = Object.values(checked).filter(Boolean).length
  const percent = csdddPercent(count)

  return (
    <EUSection
      title="CSDDD readiness"
      badge={<Badge variant="warning">Mandatory from 2027</Badge>}
      description="EU buyers (large companies) will require their Indian suppliers to demonstrate CSDDD readiness. Start preparing now."
    >
      <ProgressBar label="Readiness" percent={percent} />
      <p style={{ margin: `${ds.spacing.xs} 0 ${ds.spacing.md}`, fontSize: ds.fontSize.body, color: ds.colors.textMuted }}>
        <Num>{count}/{CSDDD_ITEMS.length}</Num>
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {CSDDD_ITEMS.map((item, i) => (
          <li key={item} style={{ borderTop: i === 0 ? undefined : `1px solid ${ds.colors.divider}` }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: ds.spacing.sm,
                padding: `${ds.spacing.sm} 0`,
                cursor: 'pointer',
                minHeight: phone ? 44 : undefined,
                fontSize: ds.fontSize.body,
                lineHeight: ds.lineHeight.body,
                color: ds.colors.text,
              }}
            >
              <input
                type="checkbox"
                checked={!!checked[i]}
                onChange={() => setChecked(prev => ({ ...prev, [i]: !prev[i] }))}
                style={{ accentColor: ds.colors.accent, width: 16, height: 16, margin: `${ds.spacing.xs} 0 0`, flexShrink: 0 }}
              />
              <span style={{ overflowWrap: 'anywhere' }}>{item}</span>
            </label>
          </li>
        ))}
      </ul>
    </EUSection>
  )
}
