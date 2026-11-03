import './ds.css'
import { ds, dsCssVars } from '@theme/ds'
import { BadgesSection, ButtonsSection, NumbersSection, TokensSection } from './preview/FoundationSections'
import { PilotSection } from './preview/PilotSection'
import { PreviewSection } from './preview/parts'

// React 19 hoists <meta> into document.head and removes it on unmount. The font
// link has no `precedence` on purpose: with it React suspends the tree until the
// stylesheet's load event, which jsdom never fires, so tests would hang.
export function PreviewHead() {
  return (
    <>
      <meta name="robots" content="noindex, nofollow" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;600&family=Space+Grotesk:wght@400;600&display=swap"
      />
    </>
  )
}

// The index and the sections share one list, so a link can never point at a
// missing anchor and the order cannot drift (D-14).
const INDEX: { id: string; name: string }[] = [
  { id: 'tokens', name: 'Tokens' },
  { id: 'buttons', name: 'Buttons' },
  { id: 'badges', name: 'Badges and chips' },
  { id: 'numbers', name: 'Numbers, money and dates' },
  { id: 'page-header', name: 'Page header' },
  { id: 'stat-strip', name: 'Stat strip' },
  { id: 'table', name: 'Table and phone cards' },
  { id: 'states', name: 'States' },
  { id: 'plan-role', name: 'Plan and role' },
  { id: 'forms', name: 'Form controls' },
  { id: 'sidebar', name: 'Sidebar' },
  { id: 'pilot', name: 'BRC / FIRC pilot' },
]

function PlaceholderSection({ id }: { id: string }) {
  const entry = INDEX.find(item => item.id === id)
  return <PreviewSection id={id} title={entry ? entry.name : id} />
}

export function Preview() {
  return (
    <>
      <PreviewHead />
      <div
        className="ds-root"
        style={{ ...dsCssVars, background: ds.colors.page, minHeight: '100vh', padding: ds.spacing.xl }}
      >
        <h1 style={{ fontSize: ds.fontSize.display, fontWeight: ds.fontWeight.strong, lineHeight: ds.lineHeight.tight }}>
          Design system preview
        </h1>
        <nav aria-label="Preview sections" style={{ marginTop: ds.spacing.md }}>
          <ol
            style={{
              margin: 0,
              paddingLeft: ds.spacing.lg,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              columnGap: ds.spacing.lg,
              rowGap: ds.spacing.xs,
            }}
          >
            {INDEX.map(item => (
              <li key={item.id}>
                <a href={`#${item.id}`} style={{ color: ds.colors.accent, textDecoration: 'underline' }}>
                  {item.name}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <TokensSection />
        <ButtonsSection />
        <BadgesSection />
        <NumbersSection />
        <PlaceholderSection id="page-header" />
        <PlaceholderSection id="stat-strip" />
        <PlaceholderSection id="table" />
        <PlaceholderSection id="states" />
        <PlaceholderSection id="plan-role" />
        <PlaceholderSection id="forms" />
        <PlaceholderSection id="sidebar" />
        <PilotSection />
      </div>
    </>
  )
}
