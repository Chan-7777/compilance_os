import { useState } from 'react'
import { ds } from '@theme/ds'
import { DateInput } from '../DateInput'
import { SelectField, TextAreaField, TextField } from '../Field'
import { NAV_ICONS, type NavIconKey } from '../icon-map'
import { OptionCard } from '../OptionCard'
import { SideNavItem } from '../SideNavItem'
import { Caption, PreviewSection, Sub } from './parts'
import { LOGOUT_ITEM, NAV_ITEMS, SETTINGS_ITEM } from './nav-items'
import { BARE_LIST } from './styles'

// Sections 10 and 11 of the preview: form controls and the light sidebar.

const FIELD_GRID = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
  gap: ds.spacing.md,
  maxWidth: '760px',
} as const

export function FormsSection() {
  const [issued, setIssued] = useState('')
  const [kind, setKind] = useState<'brc' | 'firc'>('brc')
  return (
    <PreviewSection id="forms" title="Form controls">
      <Sub>Text field, select, text area, checkbox and date field</Sub>
      <div style={FIELD_GRID}>
        <TextField id="preview-form-bill" label="Shipping bill no" defaultValue="" hint="As printed on the shipping bill." />
        <SelectField id="preview-form-currency" label="Currency" defaultValue="USD">
          <option value="INR">INR</option>
          <option value="USD">USD</option>
          <option value="EUR">EUR</option>
          <option value="GBP">GBP</option>
        </SelectField>
        <DateInput id="preview-form-date" label="Invoice date" value={issued} onChange={setIssued} />
        <div style={{ gridColumn: '1 / -1' }}>
          <TextAreaField id="preview-form-remarks" label="Remarks" rows={3} defaultValue="" />
        </div>
        <label className="ds-tap" style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.sm, fontSize: ds.fontSize.body }}>
          <input type="checkbox" />
          The AD code matches my bank letter
        </label>
      </div>

      <Sub>Error state</Sub>
      <div style={{ maxWidth: '320px' }}>
        <TextField id="preview-form-amount" label="Realised amount" defaultValue="abc" error="Enter the amount as a number." />
      </div>

      <Sub>Option cards: the selected one has a dark 2px border and a check mark</Sub>
      <div style={{ ...FIELD_GRID, gap: ds.spacing.sm }}>
        <OptionCard
          selected={kind === 'brc'}
          onSelect={() => setKind('brc')}
          title="BRC"
          description="Bank Realisation Certificate"
        />
        <OptionCard
          selected={kind === 'firc'}
          onSelect={() => setKind('firc')}
          title="FIRC"
          description="Foreign Inward Remittance Certificate"
        />
      </div>
      <Caption>Controls are 36px high, and 44px under 640px. Text in a field is 16px on a phone so iOS does not zoom.</Caption>
    </PreviewSection>
  )
}

const NAV_SURFACE = {
  background: ds.nav.surface,
  borderRight: `1px solid ${ds.nav.border}`,
} as const

export function SidebarSection() {
  const [active, setActive] = useState<NavIconKey>('brc-firc')
  const [note, setNote] = useState('')
  const settings = SETTINGS_ITEM
  const logout = LOGOUT_ITEM
  return (
    <PreviewSection id="sidebar" title="Sidebar">
      <Sub>All 18 items in today's order, each with its own icon. Press an item to move the active bar.</Sub>
      <div style={{ overflow: 'auto', maxWidth: '100%' }}>
        <nav aria-label="Sidebar preview" style={{ ...NAV_SURFACE, width: '228px', padding: `${ds.spacing.sm} 0` }}>
          <ul style={BARE_LIST}>
            {NAV_ITEMS.map(item => (
              <li key={item.key}>
                <SideNavItem
                  icon={NAV_ICONS[item.key]}
                  label={item.label}
                  active={active === item.key}
                  locked={item.key === 'contract-review'}
                  onClick={() => setActive(item.key)}
                />
              </li>
            ))}
          </ul>
          <hr style={{ margin: `${ds.spacing.sm} 0`, border: 0, borderTop: `1px solid ${ds.nav.border}` }} />
          <ul style={BARE_LIST}>
            <li>
              <SideNavItem
                icon={NAV_ICONS[settings.key]}
                label={settings.label}
                active={active === settings.key}
                badge={2}
                onClick={() => setActive(settings.key)}
              />
            </li>
            <li>
              <SideNavItem
                icon={NAV_ICONS[logout.key]}
                label={logout.label}
                onClick={() => setNote('Logout pressed (the preview does not sign out).')}
              />
            </li>
          </ul>
        </nav>
      </div>
      <Caption>Contract Review shows the lock mark, as a locked feature would. Settings shows a count in a neutral badge.</Caption>

      <Sub>A narrow strip, to check a long label is cut with an ellipsis and never wraps the 44px row</Sub>
      <nav aria-label="Narrow sidebar preview" style={{ ...NAV_SURFACE, width: '160px', maxWidth: '100%' }}>
        <SideNavItem icon={NAV_ICONS.alerts} label="Regulatory Updates" onClick={() => setNote('')} />
      </nav>

      {note && (
        <p
          role="status"
          style={{
            margin: `${ds.spacing.md} 0 0`,
            padding: `${ds.spacing.sm} 12px`,
            background: ds.colors.status.info.bg,
            color: ds.colors.status.info.text,
            borderRadius: ds.radius.base,
          }}
        >
          {note}
        </p>
      )}
    </PreviewSection>
  )
}
