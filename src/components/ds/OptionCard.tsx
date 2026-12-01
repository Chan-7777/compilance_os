import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { ds } from '@theme/ds'
import { DsIcon } from './icons'

// ds OptionCard (D-23): a selectable card whose selected state is a 2px dark
// border (the ds selected colour) plus a Check icon. Teal stays for actions and navy is not used, so a
// selection never looks like a button or a link. Flat: no shadow.

interface OptionCardProps {
  selected: boolean
  onSelect: () => void
  title: string
  description?: string
  disabled?: boolean
  testId?: string
  /** Optional leading mark (an icon or a country chip) before the title. */
  leading?: ReactNode
}

export function OptionCard({ selected, onSelect, title, description, disabled, testId, leading }: OptionCardProps) {
  return (
    <button
      type="button"
      className="ds-tap"
      aria-pressed={selected}
      disabled={disabled}
      data-testid={testId}
      onClick={onSelect}
      style={{
        display: 'flex',
        gap: ds.spacing.sm,
        textAlign: 'left',
        // 11px when selected so the 2px border does not shift the layout.
        padding: selected ? '11px' : '12px',
        borderRadius: ds.radius.base,
        background: ds.colors.surface,
        color: ds.colors.text,
        fontFamily: ds.fontFamily.ui,
        cursor: disabled ? 'not-allowed' : 'pointer',
        border: selected ? `2px solid ${ds.colors.selected}` : `1px solid ${ds.colors.divider}`,
      }}
    >
      {leading && <span style={{ display: 'inline-flex', alignItems: 'center' }}>{leading}</span>}
      <span style={{ flex: 1, display: 'block' }}>
        <span style={{ display: 'block', fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.strong }}>{title}</span>
        {description && (
          <span style={{ display: 'block', fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{description}</span>
        )}
      </span>
      {selected && <DsIcon icon={Check} size={16} />}
    </button>
  )
}
