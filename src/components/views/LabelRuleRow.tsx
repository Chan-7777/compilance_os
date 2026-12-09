// ============================================================================
// One label rule: a native checkbox for the answer, badges for severity and
// state, and a real button that opens the regulation and guidance.
// ============================================================================

import { ChevronDown, ChevronUp } from 'lucide-react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { DsIcon } from '@/components/ds/icons'
import type { LabelingRule } from '@/types'
import { useWriteLock } from '@/components/ds/read-only-context'

interface LabelRuleRowProps {
  rule: LabelingRule
  isAnswered: boolean
  isCompliant: boolean
  isExpanded: boolean
  onToggle: (ruleId: string) => void
  onExpand: (ruleId: string) => void
}

export function LabelRuleRow({ rule, isAnswered, isCompliant, isExpanded, onToggle, onExpand }: LabelRuleRowProps) {
  const writeLocked = useWriteLock()
  const phone = useMobile(641)
  const detailId = `label-rule-${rule.id}-detail`
  const mandatory = rule.severity === 'mandatory'
  const severityWord = rule.severity.charAt(0).toUpperCase() + rule.severity.slice(1)

  const border = isCompliant
    ? ds.colors.status.done.border
    : isAnswered
      ? ds.colors.status.breach.border
      : ds.colors.divider

  const body: React.CSSProperties = {
    fontSize: ds.fontSize.body,
    fontWeight: ds.fontWeight.regular,
    lineHeight: ds.lineHeight.body,
    color: ds.colors.text,
  }

  return (
    <li
      style={{
        listStyle: 'none',
        border: `1px solid ${border}`,
        borderRadius: ds.radius.base,
        backgroundColor: ds.colors.surface,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: ds.spacing.sm, padding: ds.spacing.md }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <label
            style={{ ...body, display: 'flex', alignItems: 'flex-start', gap: ds.spacing.sm, cursor: 'pointer', minHeight: phone ? 44 : undefined }}
          >
            <input disabled={writeLocked}
              type="checkbox"
              checked={isCompliant}
              onChange={() => onToggle(rule.id)}
              style={{ accentColor: ds.colors.accent, width: 16, height: 16, margin: `${ds.spacing.xs} 0 0`, flexShrink: 0 }}
            />
            <span style={{ overflowWrap: 'anywhere' }}>{rule.rule}</span>
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.xs, marginTop: phone ? ds.spacing.xs : 0, marginLeft: phone ? 0 : 'auto' }}>
            <Badge variant={mandatory ? 'danger' : 'neutral'}>{severityWord}</Badge>
            {isAnswered && <Badge variant={isCompliant ? 'success' : 'danger'}>{isCompliant ? 'Met' : 'Not met'}</Badge>}
          </div>
        </div>
        <button
          type="button"
          className="ds-tap"
          aria-expanded={isExpanded}
          aria-controls={detailId}
          aria-label="Show details"
          onClick={() => onExpand(rule.id)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'none',
            border: 'none',
            color: ds.colors.textMuted,
            cursor: 'pointer',
            padding: ds.spacing.xs,
            borderRadius: ds.radius.base,
          }}
        >
          <DsIcon icon={isExpanded ? ChevronUp : ChevronDown} size={16} />
        </button>
      </div>

      {isExpanded && (
        <div
          id={detailId}
          style={{ ...body, padding: `${ds.spacing.sm} ${ds.spacing.md} ${ds.spacing.md}`, borderTop: `1px solid ${ds.colors.divider}`, overflowWrap: 'anywhere' }}
        >
          <dl style={{ margin: 0 }}>
            <dt style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted }}>Regulation</dt>
            <dd style={{ margin: `0 0 ${ds.spacing.sm}` }}>{rule.reference}</dd>
            <dt style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted }}>Guidance</dt>
            <dd style={{ margin: 0 }}>{rule.guidance}</dd>
          </dl>
          {isAnswered && !isCompliant && (
            <div style={{ marginTop: ds.spacing.sm }}>
              <Banner
                kind={mandatory ? 'error' : 'warn'}
                text={`Action required: This is a ${rule.severity} requirement. Please review and address before shipping.`}
              />
            </div>
          )}
        </div>
      )}
    </li>
  )
}
