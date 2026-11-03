import { useState, type CSSProperties } from 'react'
import {
  Calendar,
  Check,
  CircleAlert,
  CircleCheck,
  Eye,
  Info,
  Lock,
  Menu,
  Plus,
  RotateCw,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react'
import { ds } from '@theme/ds'
import { formatMoney, formatMoneyCompact } from '@/lib/money'
import { NO_VALUE } from '@/lib/glyphs'
import { contrastRatio } from '../contrast'
import { MERIDIAN } from '../demo-data'
import { Badge } from '../Badge'
import { Button } from '../Button'
import { CountryChip, DataChip } from '../Chip'
import { DateInput } from '../DateInput'
import { DsIcon } from '../icons'
import { NAV_ICONS } from '../icon-map'
import { Money, DateText } from '../Num'
import { Caption, PreviewSection, Sub } from './parts'
import { BARE_LIST, ROW } from './styles'
import { LOGOUT_ITEM, NAV_ITEMS, SETTINGS_ITEM } from './nav-items'

// Sections 1 to 4 of the preview (D-14). Every colour printed or drawn here comes
// from the ds tokens, and every contrast figure is computed from them.

const ratioText = (a: string, b: string) => `${contrastRatio(a, b).toFixed(2)}:1`

function Ratio({ fg, bg }: { fg: string; bg: string }) {
  return <span style={{ fontWeight: ds.fontWeight.strong }}>{ratioText(fg, bg)}</span>
}

const SWATCH: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: '96px',
  height: ds.layout.control.md,
  padding: `0 ${ds.spacing.sm}`,
  borderRadius: ds.radius.base,
  fontWeight: ds.fontWeight.strong,
}

const GRID: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
  gap: ds.spacing.md,
}

function Meaning({
  name,
  used,
  text,
  bg,
  border,
  banner,
}: {
  name: string
  used: string
  text: string
  bg: string
  border: string
  banner?: string
}) {
  return (
    <li
      style={{
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
        background: ds.colors.surface,
        padding: ds.spacing.md,
      }}
    >
      <div style={{ fontWeight: ds.fontWeight.strong }}>{name}</div>
      <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{used}</div>
      <div style={{ ...ROW, marginTop: ds.spacing.sm }}>
        <span style={{ ...SWATCH, color: text, background: bg, border: `1px solid ${border}` }}>Sample</span>
        <Ratio fg={text} bg={bg} />
        {banner && (
          <>
            <span style={{ ...SWATCH, color: text, background: banner, border: `1px solid ${border}` }}>Banner</span>
            <Ratio fg={text} bg={banner} />
          </>
        )}
      </div>
    </li>
  )
}

const UI_ICONS: { name: string; icon: LucideIcon }[] = [
  { name: 'CircleAlert', icon: CircleAlert },
  { name: 'CircleCheck', icon: CircleCheck },
  { name: 'TriangleAlert', icon: TriangleAlert },
  { name: 'Info', icon: Info },
  { name: 'Lock', icon: Lock },
  { name: 'Eye', icon: Eye },
  { name: 'RotateCw', icon: RotateCw },
  { name: 'Calendar', icon: Calendar },
  { name: 'X', icon: X },
  { name: 'Menu', icon: Menu },
  { name: 'Plus', icon: Plus },
  { name: 'Check', icon: Check },
]

const SPACING_STEPS = Object.entries(ds.spacing)

export function TokensSection() {
  const c = ds.colors
  const s = c.status
  return (
    <PreviewSection id="tokens" title="Tokens">
      <Sub>Colour: four meanings, each with a word or icon beside it</Sub>
      <ul style={{ ...BARE_LIST, ...GRID }}>
        <Meaning name="Done / received" used="Realised, received, compliant, saved" text={s.done.text} bg={s.done.bg} border={s.done.border} banner={s.done.banner} />
        <Meaning name="Needs you" used="Pending, partial, due soon, usage at 80%" text={s.needs.text} bg={s.needs.bg} border={s.needs.border} banner={s.needs.banner} />
        <Meaning name="Breach / blocked" used="Overdue, expired, failed, usage at the limit" text={s.breach.text} bg={s.breach.bg} border={s.breach.border} banner={s.breach.banner} />
        <Meaning name="Information" used="Notes, hints, draft, closed, read-only reasons" text={s.info.text} bg={s.info.bg} border={s.info.border} />
      </ul>

      <Sub>Colour: the action colour (teal), for actions only</Sub>
      <ul style={{ ...BARE_LIST, ...GRID }}>
        <li style={{ ...ROW, gap: ds.spacing.md }}>
          <span style={{ ...SWATCH, color: c.onAccent, background: c.accent }}>Action</span>
          <span>White on teal</span>
          <Ratio fg={c.onAccent} bg={c.accent} />
        </li>
        <li style={{ ...ROW, gap: ds.spacing.md }}>
          <span style={{ ...SWATCH, color: c.accent, background: c.surfaceMuted }}>Action text</span>
          <span>Teal on the sidebar grey</span>
          <Ratio fg={c.accent} bg={c.surfaceMuted} />
        </li>
        <li style={{ ...ROW, gap: ds.spacing.md }}>
          <span style={{ ...SWATCH, color: c.accent, background: c.page }}>Action link</span>
          <span>Teal on the page</span>
          <Ratio fg={c.accent} bg={c.page} />
        </li>
        <li style={{ ...ROW, gap: ds.spacing.md }}>
          <span style={{ ...SWATCH, color: c.onAccent, background: c.destructive }}>Delete</span>
          <span>White on the delete red</span>
          <Ratio fg={c.onAccent} bg={c.destructive} />
        </li>
      </ul>

      <Sub>Colour: neutrals (text on the page and on white)</Sub>
      <ul style={{ ...BARE_LIST, ...GRID }}>
        {[
          { name: 'Text', fg: c.text },
          { name: 'Muted text', fg: c.textMuted },
          { name: 'Placeholder', fg: c.placeholder },
        ].map(n => (
          <li key={n.name} style={{ ...ROW, gap: ds.spacing.md }}>
            <span style={{ ...SWATCH, color: n.fg, background: c.page, border: `1px solid ${c.divider}` }}>{n.name}</span>
            <span>on the page</span>
            <Ratio fg={n.fg} bg={c.page} />
            <span>on white</span>
            <Ratio fg={n.fg} bg={c.surface} />
          </li>
        ))}
        <li style={{ ...ROW, gap: ds.spacing.md }}>
          <span style={{ ...SWATCH, background: c.disabled }} />
          <span>Disabled controls only, never text</span>
          <Ratio fg={c.disabled} bg={c.surface} />
        </li>
        <li style={{ ...ROW, gap: ds.spacing.md }}>
          <span style={{ ...SWATCH, background: c.surface, border: `1px solid ${c.inputBorder}` }}>Input border</span>
          <span>against white</span>
          <Ratio fg={c.inputBorder} bg={c.surface} />
        </li>
        <li style={{ ...ROW, gap: ds.spacing.md }}>
          <span style={{ ...SWATCH, background: c.surface, border: `1px solid ${c.divider}` }}>Divider</span>
          <span style={{ ...SWATCH, background: c.surface, border: `1px solid ${c.dividerStrong}` }}>Strong divider</span>
        </li>
      </ul>

      <Sub>Type: four sizes, two weights (IBM Plex Sans)</Sub>
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
        <div>
          <span style={{ fontSize: ds.fontSize.display, fontWeight: ds.fontWeight.strong, lineHeight: ds.lineHeight.tight }}>Display</span>{' '}
          <span style={{ color: ds.colors.textMuted }}>{`${ds.fontSize.display}, page title and stat value`}</span>
        </div>
        <div>
          <span style={{ fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, lineHeight: ds.lineHeight.tight }}>Heading</span>{' '}
          <span style={{ color: ds.colors.textMuted }}>{`${ds.fontSize.heading}, section and dialog titles`}</span>
        </div>
        <div>
          <span style={{ fontSize: ds.fontSize.body }}>Body</span>{' '}
          <span style={{ color: ds.colors.textMuted }}>14px, 16px at 640px and under</span>
        </div>
        <div>
          <span style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong }}>Label</span>{' '}
          <span style={{ color: ds.colors.textMuted }}>{`${ds.fontSize.caption}, labels, captions, badges`}</span>
        </div>
        <div style={ROW}>
          <span style={{ fontWeight: ds.fontWeight.regular }}>{`Weight ${ds.fontWeight.regular}`}</span>
          <span style={{ fontWeight: ds.fontWeight.strong }}>{`Weight ${ds.fontWeight.strong}`}</span>
        </div>
      </div>

      <Sub>Type: do the figures line up? 1111 above 8888 should be exactly as wide</Sub>
      <div style={{ fontSize: ds.fontSize.display, lineHeight: ds.lineHeight.tight }}>
        <div>
          <span className="ds-num">1111</span>
        </div>
        <div>
          <span className="ds-num">8888</span>
        </div>
      </div>

      <Sub>Type: the rupee sign, in IBM Plex Sans and in Space Grotesk, 24px</Sub>
      <div style={{ ...ROW, gap: ds.spacing.lg, fontSize: ds.fontSize.display }}>
        <span style={{ fontFamily: ds.fontFamily.ui }}>₹</span>
        <span className="ds-num">₹</span>
        <span style={{ fontFamily: ds.fontFamily.ui, fontSize: ds.fontSize.body }}>IBM Plex Sans, then Space Grotesk</span>
      </div>
      <Caption>If the rupee sign looks different from the text beside it, the font is missing it.</Caption>

      <Sub>Spacing</Sub>
      <ul style={{ ...BARE_LIST, display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
        {SPACING_STEPS.map(([name, value]) => (
          <li key={name} style={{ ...ROW, gap: ds.spacing.md }}>
            <span style={{ width: '32px' }}>{name}</span>
            <span style={{ width: value, height: ds.spacing.sm, background: ds.colors.dividerStrong }} />
            <span style={{ color: ds.colors.textMuted }}>{value}</span>
          </li>
        ))}
      </ul>

      <Sub>Radius and the one shadow</Sub>
      <div style={{ ...ROW, gap: ds.spacing.lg }}>
        <div>
          <div style={{ width: '96px', height: ds.layout.control.lg, border: `1px solid ${c.dividerStrong}`, borderRadius: ds.radius.base, background: c.surface }} />
          <div>{`Radius ${ds.radius.base}`}</div>
          <Caption>Buttons, inputs, badges, cards</Caption>
        </div>
        <div>
          <div style={{ width: '96px', height: ds.layout.control.lg, border: `1px solid ${c.dividerStrong}`, borderRadius: ds.radius.overlay, background: c.surface }} />
          <div>{`Radius ${ds.radius.overlay}`}</div>
          <Caption>Overlays only</Caption>
        </div>
        <div>
          <div style={{ width: '160px', height: ds.layout.control.lg, border: `1px solid ${c.divider}`, borderRadius: ds.radius.base, background: c.surface, boxShadow: ds.shadow.overlay }} />
          <div>Overlay shadow</div>
          <Caption>Modal, menu, tooltip, toast. Nothing else has a shadow.</Caption>
        </div>
      </div>

      <Sub>Icons: the navigation set at 20px</Sub>
      <ul style={{ ...BARE_LIST, ...GRID }}>
        {[...NAV_ITEMS, SETTINGS_ITEM, LOGOUT_ITEM].map(item => (
          <li key={item.key} style={{ ...ROW, gap: ds.spacing.sm }}>
            <DsIcon icon={NAV_ICONS[item.key]} size={20} />
            <span>{item.label}</span>
          </li>
        ))}
      </ul>

      <Sub>Icons: banner and control icons at 16px</Sub>
      <ul style={{ ...BARE_LIST, ...GRID }}>
        {UI_ICONS.map(item => (
          <li key={item.name} style={{ ...ROW, gap: ds.spacing.sm }}>
            <DsIcon icon={item.icon} size={16} />
            <span>{item.name}</span>
          </li>
        ))}
      </ul>
    </PreviewSection>
  )
}

export function ButtonsSection() {
  return (
    <PreviewSection id="buttons" title="Buttons">
      <Sub>Variants</Sub>
      <div style={ROW}>
        <Button variant="primary">Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
      </div>

      <Sub>States</Sub>
      <div style={ROW}>
        <Button loading>Loading</Button>
        <Button disabled>Disabled</Button>
      </div>

      <Sub>Sizes: 32px, 36px, 44px (44px on every size under 640px)</Sub>
      <div style={ROW}>
        <Button variant="secondary" size="sm">Small</Button>
        <Button variant="secondary" size="md">Medium</Button>
        <Button variant="secondary" size="lg">Large</Button>
      </div>

      <Sub>With an icon</Sub>
      <div style={ROW}>
        <Button variant="secondary" leftIcon={<DsIcon icon={Plus} size={16} />}>With icon</Button>
      </div>

      <Sub>One primary button per area</Sub>
      <div role="group" aria-label="One primary per area" style={ROW}>
        <Button variant="primary">Save record</Button>
        <Button variant="secondary">Discard changes</Button>
        <Button variant="secondary">Export CSV</Button>
      </div>
      <Caption>Every other action in the area is secondary or ghost.</Caption>
    </PreviewSection>
  )
}

const CHIP_COUNTRIES = ['DE', 'NL', 'US', 'EU', 'AE', 'GB'] as const
const STORED_AS = ['UK', 'UAE', 'Japan', 'Australia'] as const

export function BadgesSection() {
  return (
    <PreviewSection id="badges" title="Badges and chips">
      <Sub>Status badges: a colour always comes with a word</Sub>
      <div style={ROW}>
        <Badge variant="success">Realised</Badge>
        <Badge variant="warning">Pending</Badge>
        <Badge variant="danger">Overdue</Badge>
        <Badge variant="neutral">Draft</Badge>
      </div>

      <Sub>Data chips: grey, for document types</Sub>
      <div style={ROW}>
        <DataChip>BRC</DataChip>
        <DataChip>FIRC</DataChip>
      </div>

      <Sub>Country chips: two letters, never a flag</Sub>
      <ul style={{ ...BARE_LIST, ...ROW }}>
        {CHIP_COUNTRIES.map(code => (
          <li key={code}>
            <CountryChip code={code} />
          </li>
        ))}
      </ul>

      <Sub>Country values the app stores today</Sub>
      <ul style={{ ...BARE_LIST, display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
        {STORED_AS.map(stored => (
          <li key={stored} style={ROW}>
            <span style={{ minWidth: '160px' }}>{`Stored as ${stored}`}</span>
            <CountryChip code={stored} />
          </li>
        ))}
      </ul>
    </PreviewSection>
  )
}

const TWO_CURRENCIES = [
  { amount: 27650, currency: 'EUR' },
  { amount: 12000, currency: 'USD' },
] as const

export function NumbersSection() {
  const [iso, setIso] = useState('')
  return (
    <PreviewSection id="numbers" title="Numbers, money and dates">
      <Sub>Money: full in a table, short in a stat</Sub>
      <ul style={{ ...BARE_LIST, display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
        {MERIDIAN.money.map(m => {
          const compact = formatMoneyCompact(m.amount, m.currency)
          const differs = compact !== formatMoney(m.amount, m.currency)
          return (
            <li key={`${m.amount}-${m.currency}`} style={{ ...ROW, gap: ds.spacing.lg }}>
              <span style={{ minWidth: '160px' }}>
                <Money amount={m.amount} currency={m.currency} />
              </span>
              {differs ? (
                <span>
                  <Money amount={m.amount} currency={m.currency} compact />
                </span>
              ) : (
                <span style={{ color: ds.colors.textMuted }}>Same as full</span>
              )}
            </li>
          )
        })}
      </ul>
      <Caption>A currency is never converted, and two currencies are never added together.</Caption>

      <Sub>Several currencies: one line each</Sub>
      <ul aria-label="Two currencies" style={{ ...BARE_LIST, fontSize: ds.fontSize.display, lineHeight: ds.lineHeight.tight }}>
        {TWO_CURRENCIES.map(m => (
          <li key={m.currency}>
            <Money amount={m.amount} currency={m.currency} />
          </li>
        ))}
      </ul>

      <Sub>A long id in a 160px cell: cut with an ellipsis, the full value on hover</Sub>
      <div style={{ width: '160px', border: `1px solid ${ds.colors.divider}`, padding: ds.spacing.sm, boxSizing: 'content-box' }}>
        <span className="ds-num ds-id" title={MERIDIAN.longInvoiceId}>
          {MERIDIAN.longInvoiceId}
        </span>
      </div>

      <Sub>Dates: the 15th of every month of 2026</Sub>
      <ul style={{ ...BARE_LIST, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: ds.spacing.sm }}>
        {MERIDIAN.dates.map(d => (
          <li key={d}>
            <DateText value={d} />
          </li>
        ))}
      </ul>

      <Sub>A date field: type 15072026 to accept, 31022026 to reject</Sub>
      <div style={{ ...ROW, alignItems: 'flex-start', gap: ds.spacing.lg }}>
        <DateInput id="preview-try-date" label="Try a date" value={iso} onChange={setIso} />
        <p style={{ margin: `${ds.spacing.lg} 0 0` }}>{`Emitted: ${iso || NO_VALUE}`}</p>
      </div>
    </PreviewSection>
  )
}
